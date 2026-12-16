-- =====================================================================
-- 16/12/2026 (pedido do dono): garçom marcado recebe o fiado do sócio bloqueado.
-- No app do garçom, titular bloqueado por fiado mostra "Pagar para desbloquear" só para o
-- garçom marcado em Colaboradores ("Pode receber fiado para desbloquear"). Ele cobra a
-- pendência na maquininha (TEF normal, como o resto do app) e a cota destrava porque a
-- dívida é baixada (não é liberação com a dívida aberta).
--
-- O garçom comum não grava em member_debt_entries nem lança no caixa (RLS + cash_can_write).
-- Em vez de abrir essas portas, esta função (security definer) faz só isto, conferindo tudo:
--   * quem chama é garçom ativo com tenant_staff.recebe_fiado;
--   * o sócio é do mesmo estabelecimento e o valor não passa da pendência;
--   * grava o pagamento (id vindo do aparelho: nova tentativa não duplica) e o suprimento
--     "Recebimento de fiado" no caixa aberto, com o mesmo formato de recordFiadoPaymentInCash.
-- A marcação mora em tenant_staff (só a Edge Function staff-auth grava). Todos começam
-- desmarcados (decisão do dono, 16/12). Trocar o perfil desmarca (staff-auth).
-- ROLLBACK: drop function public.garcom_paga_fiado(text,text,text,numeric,text,numeric,smallint,text,text);
--           alter table public.tenant_staff drop column recebe_fiado;
-- =====================================================================
set lock_timeout = '5s';

alter table public.tenant_staff add column if not exists recebe_fiado boolean not null default false;
comment on column public.tenant_staff.recebe_fiado is
  'Garçom que recebe o fiado do sócio bloqueado pelo app (garcom_paga_fiado). Só o administrador marca.';

create or replace function public.garcom_paga_fiado(
  p_member_id text, p_entry_id text, p_mov_id text, p_valor numeric, p_metodo text,
  p_taxa_pct numeric, p_prazo_dias smallint, p_cash_session_id text, p_por text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_staff record;
  v_member record;
  v_valor numeric := round(coalesce(p_valor, 0), 2);
  v_nome text := left(coalesce(nullif(trim(p_por), ''), 'Garçom'), 120);
  v_list jsonb;
  v_desc text;
begin
  select id, tenant_id, role, active, recebe_fiado into v_staff
    from public.tenant_staff where auth_user_id = auth.uid();
  if v_tenant is null or not found or v_staff.tenant_id is distinct from v_tenant
     or v_staff.role <> 'garcom' or not v_staff.active or not v_staff.recebe_fiado then
    raise exception 'sem permissao para receber fiado' using errcode = '42501';
  end if;
  if coalesce(p_entry_id, '') = '' or coalesce(p_mov_id, '') = '' or coalesce(p_cash_session_id, '') = ''
     or length(p_entry_id) > 64 or length(p_mov_id) > 64 or length(p_cash_session_id) > 64
     or coalesce(p_metodo, '') = '' or length(p_metodo) > 40 or lower(p_metodo) = 'fiado' then
    raise exception 'dados invalidos';
  end if;
  if p_taxa_pct is not null and (p_taxa_pct < 0 or p_taxa_pct > 20) then raise exception 'taxa invalida'; end if;

  -- Nova tentativa com o mesmo id (resposta perdida): devolve ok sem gravar de novo.
  if exists (select 1 from public.member_debt_entries where id = p_entry_id) then
    if exists (select 1 from public.member_debt_entries where id = p_entry_id and tenant_id = v_tenant
                 and member_id = p_member_id and type = 'payment') then
      return jsonb_build_object('ok', true, 'repetido', true);
    end if;
    raise exception 'dados invalidos';
  end if;

  select id, name, debt into v_member from public.members
   where id = p_member_id and tenant_id = v_tenant for update;
  if not found then raise exception 'socio nao encontrado'; end if;
  if v_valor <= 0 or v_valor > round(coalesce(v_member.debt, 0), 2) + 0.01 then
    raise exception 'valor diferente da pendencia';
  end if;

  insert into public.member_debt_entries (id, tenant_id, member_id, type, value, reason, method, created_by, at, taxa_pct, prazo_dias)
  values (p_entry_id, v_tenant, p_member_id, 'payment', v_valor, 'Recebido pelo garçom no app (desbloqueio)', p_metodo, v_nome, now(),
          p_taxa_pct, case when p_taxa_pct is null then null else coalesce(p_prazo_dias, 0) end);

  v_desc := 'Recebimento de fiado — ' || coalesce(v_member.name, '');
  insert into public.app_data (tenant_id, key, value) values (v_tenant, 'cantina2:cashMovements', '[]'::jsonb)
  on conflict (tenant_id, key) do nothing;
  select value into v_list from public.app_data where tenant_id = v_tenant and key = 'cantina2:cashMovements' for update;
  if jsonb_typeof(v_list) <> 'array' then v_list := '[]'::jsonb; end if;
  if not exists (select 1 from jsonb_array_elements(v_list) m where m->>'id' = p_mov_id) then
    v_list := jsonb_build_array(jsonb_build_object(
      'id', p_mov_id, 'cashSessionId', p_cash_session_id, 'type', 'suprimento', 'amount', v_valor,
      'reason', v_desc, 'description', v_desc, 'method', p_metodo, 'note', '', 'origin', 'fiado',
      'debtEntryId', p_entry_id, 'operatorId', v_staff.id, 'operatorName', v_nome,
      'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))) || v_list;
    update public.app_data set value = v_list, updated_at = now()
     where tenant_id = v_tenant and key = 'cantina2:cashMovements';
  end if;

  insert into public.audit_log (tenant_id, actor_name, entity, entity_id, action, meta)
  values (v_tenant, v_nome, 'member', p_member_id,
          'Garçom recebeu fiado para desbloquear: ' || coalesce(v_member.name, '') || ' R$ ' || replace(to_char(v_valor, 'FM999999990.00'), '.', ','),
          jsonb_build_object('entry_id', p_entry_id, 'metodo', p_metodo, 'valor', v_valor));

  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.garcom_paga_fiado(text,text,text,numeric,text,numeric,smallint,text,text) from public, anon;
grant execute on function public.garcom_paga_fiado(text,text,text,numeric,text,numeric,smallint,text,text) to authenticated;
