-- =====================================================================
-- 03/12/2026 (t-rec3): recebimentos etapa 3 — o caixa manda o valor para a maquininha.
-- 1. cobrancas.vinculo / vinculada_em: id da venda que usou a cobrança (o site chama "vincular" ao confirmar a venda).
-- 2. Conferir 'paga_sem_venda': cobrança de venda paga e sem vínculo depois de 30 min (tela fechada, aparelho caiu)
--    ou tirada da venda pelo caixa depois de paga. O administrador recebe o aviso no WhatsApp (gatilho de sempre).
-- 3. Uma cobrança aberta por maquininha: índice único parcial em terminal_id (dois caixas na mesma maquininha).
-- Só o servidor chama as RPCs novas (service_role).
--
-- ROLLBACK:
--   drop function if exists public.cobranca_vincular(text,uuid[],text,text), public.cobranca_pagas_sem_venda(integer),
--     public.cobranca_marcar_sem_venda(uuid);
--   drop index if exists public.cobrancas_terminal_aberta;
--   (recriar cobrancas_conferir_check e cobrancas_aviso_admin como em 20261218000000)
--   alter table public.cobrancas drop column if exists vinculo, drop column if exists vinculada_em;
-- =====================================================================

alter table public.cobrancas add column if not exists vinculo text check (vinculo is null or length(vinculo) between 1 and 120);
alter table public.cobrancas add column if not exists vinculada_em timestamptz;

alter table public.cobrancas drop constraint if exists cobrancas_conferir_check;
alter table public.cobrancas add constraint cobrancas_conferir_check
  check (conferir in ('valor_diferente','pago_apos_encerrar','encerrada_a_mao','devolvida','pago_por_fora','sem_cliente','paga_sem_venda'));

create unique index if not exists cobrancas_terminal_aberta on public.cobrancas (terminal_id)
  where terminal_id is not null and situacao in ('criada','aguardando','desconhecida');

create or replace function public.cobranca_vincular(p_tenant text, p_ids uuid[], p_vinculo text, p_por text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare v_n integer := 0; v_id uuid;
begin
  if p_vinculo is null or length(btrim(p_vinculo)) = 0 then raise exception 'vinculo vazio'; end if;
  for v_id in
    update public.cobrancas set vinculo = left(btrim(p_vinculo), 120), vinculada_em = now(), atualizada_em = now()
     where id = any(coalesce(p_ids, '{}')) and tenant_id = p_tenant and origem = 'venda' and vinculo is null
    returning id
  loop
    v_n := v_n + 1;
    insert into public.cobranca_eventos (tenant_id, cobranca_id, tipo, detalhe)
    values (p_tenant, v_id, 'mudanca', jsonb_build_object('vinculo', left(btrim(p_vinculo), 120), 'por', p_por));
  end loop;
  return v_n;
end;
$$;

create or replace function public.cobranca_pagas_sem_venda(p_limite integer default 50)
returns setof public.cobrancas
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.cobrancas
   where origem = 'venda' and situacao = 'paga' and vinculo is null and conferir is null
     and pago_em < now() - interval '30 minutes'
   order by pago_em
   limit greatest(1, least(coalesce(p_limite, 50), 200));
$$;

-- Revisão final I3: se o "vincular" do navegador se perdeu (rede caiu logo depois de gravar a venda), a cobrança
-- já está num pagamento de venda (payments[].cobrancaId). Achou: liga a essa venda em vez de marcar (sem alarme falso).
create or replace function public.cobranca_marcar_sem_venda(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tenant text;
  v_venda text;
begin
  select tenant_id into v_tenant from public.cobrancas
   where id = p_id and origem = 'venda' and situacao = 'paga' and vinculo is null and conferir is null;
  if v_tenant is null then return; end if;
  select s.id into v_venda from public.sales s
   where s.tenant_id = v_tenant and s.deleted_at is null and s.updated_at > now() - interval '3 days'
     and s.data->'payments' @> jsonb_build_array(jsonb_build_object('cobrancaId', p_id::text))
   limit 1;
  if v_venda is not null then
    perform public.cobranca_vincular(v_tenant, array[p_id], v_venda, 'conferencia');
    return;
  end if;
  update public.cobrancas set conferir = 'paga_sem_venda', conferido_em = null, conferido_por = null, atualizada_em = now()
   where id = p_id and vinculo is null and conferir is null;
end;
$$;

create or replace function public.cobrancas_aviso_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fone text;
  v_clube text;
  v_origem text;
  v_motivo text;
begin
  if new.conferir is not distinct from old.conferir or new.conferir not in ('valor_diferente','pago_apos_encerrar','devolvida','pago_por_fora','sem_cliente','paga_sem_venda') then
    return null;
  end if;
  select aviso_fone into v_fone from public.pagamento_config where tenant_id = new.tenant_id;
  if v_fone is null then return null; end if;
  select business_name into v_clube from public.tenant_owners where tenant_id = new.tenant_id;
  v_origem := case new.origem
    when 'fiado' then 'Fiado de ' || coalesce((select split_part(m.name, ' ', 1) from public.members m where m.id = new.origem_id and m.tenant_id = new.tenant_id), 'cliente')
    when 'venda' then 'Venda'
    else 'Cardápio' end;
  v_motivo := case new.conferir
    when 'valor_diferente' then 'paga com valor diferente (' || public.cobranca_reais(new.valor_pago_centavos) || ' de ' || public.cobranca_reais(new.valor_centavos) || ')'
    when 'pago_apos_encerrar' then 'paga depois de cancelada ou vencida (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || ')'
    when 'pago_por_fora' then 'paga também por fora (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || '): o cliente pagou duas vezes'
    when 'paga_sem_venda' then 'paga na maquininha e sem venda no sistema (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || ')'
    when 'sem_cliente' then 'paga, mas o cliente não foi encontrado (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || ')'
    else 'devolvida (' || public.cobranca_reais(new.valor_centavos) || ')' end;
  insert into public.cobranca_mensagens (tenant_id, cobranca_id, tipo, destino, texto)
  values (new.tenant_id, new.id, 'admin', v_fone,
          'Commandah · ' || coalesce(v_clube, '') || ': cobrança ' || v_motivo || ' — ' || v_origem || '. Confira em Financeiro › Cobranças.');
  return null;
end;
$$;
revoke all on function public.cobrancas_aviso_admin() from public, anon, authenticated;

revoke all on function public.cobranca_vincular(text,uuid[],text,text) from public, anon, authenticated;
revoke all on function public.cobranca_pagas_sem_venda(integer) from public, anon, authenticated;
revoke all on function public.cobranca_marcar_sem_venda(uuid) from public, anon, authenticated;
grant execute on function public.cobranca_vincular(text,uuid[],text,text) to service_role;
grant execute on function public.cobranca_pagas_sem_venda(integer) to service_role;
grant execute on function public.cobranca_marcar_sem_venda(uuid) to service_role;
