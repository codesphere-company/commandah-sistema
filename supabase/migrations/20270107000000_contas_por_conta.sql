-- =====================================================================
-- 20270107000000_contas_por_conta.sql — t-esc-editar (14/12/2026), tarefa 1
-- =====================================================================
-- O PROBLEMA
-- ----------
-- As contas a pagar e a receber (cantina2:contas) são um blob regravado inteiro
-- pelo site. Com o escritório de contabilidade passando a editar contas (forma de
-- pagamento, categoria...), um aparelho com a lista velha regravaria tudo por cima
-- e desfaria a edição do escritório (e vice-versa).
--
-- A SOLUCAO (no molde de insumos_apply, 20261010020000)
-- ---------
-- _contas_mesclar(p_tenant, p_upserts, p_delete_ids, p_quem, p_bloquear_nota):
-- interna (sem grant). Trava a linha, aplica em cada conta só os campos mandados
-- (dois lugares editando campos diferentes da mesma conta não se desfazem),
-- acrescenta as contas novas no fim, tira as apagadas, carimba atualizadoEm
-- (hora do servidor) e atualizadoPor nas contas que mudaram e devolve a lista.
-- Com p_bloquear_nota (escritório, tarefas seguintes), não deixa excluir conta
-- lançada por nota de compra (notaChave).
-- contas_apply(p_upserts, p_delete_ids): o que o site chama. Estabelecimento do
-- login, mesma regra de escrita do blob hoje (dono/admin, is_admin_like).
--
-- RETESTE: abrir Contas a Pagar em dois aparelhos; num, mudar a forma de pagamento
-- de uma conta; no outro (sem recarregar), mudar a descrição da mesma conta e
-- salvar -> a conta fica com as duas mudanças.
-- =====================================================================

create or replace function public._contas_mesclar(p_tenant text, p_upserts jsonb, p_delete_ids jsonb, p_quem text, p_bloquear_nota boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_list jsonb;
  v_up jsonb := coalesce(p_upserts, '[]'::jsonb);
  v_del jsonb := coalesce(p_delete_ids, '[]'::jsonb);
  v_del_ids text[];
  v_carimbo jsonb := jsonb_build_object(
    'atualizadoEm', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'atualizadoPor', left(coalesce(nullif(trim(p_quem), ''), 'dono'), 120));
begin
  if coalesce(p_tenant, '') = '' then
    raise exception 'estabelecimento invalido';
  end if;
  if jsonb_typeof(v_up) <> 'array' or jsonb_typeof(v_del) <> 'array'
     or jsonb_array_length(v_up) > 500 or jsonb_array_length(v_del) > 500 then
    raise exception 'contas invalidas';
  end if;
  if exists (select 1 from jsonb_array_elements(v_up) e
              where jsonb_typeof(e) <> 'object' or coalesce(e->>'id', '') = '') then
    raise exception 'conta sem id';
  end if;
  if exists (select 1 from jsonb_array_elements(v_up) e
              where e ? 'tipo' and coalesce(e->>'tipo', '') not in ('pagar', 'receber')) then
    raise exception 'tipo de conta invalido';
  end if;
  v_del_ids := array(select jsonb_array_elements_text(v_del));

  insert into public.app_data (tenant_id, key, value)
  values (p_tenant, 'cantina2:contas', '[]'::jsonb)
  on conflict (tenant_id, key) do nothing;

  select value into v_list from public.app_data
   where tenant_id = p_tenant and key = 'cantina2:contas'
   for update;
  if jsonb_typeof(v_list) <> 'array' then
    v_list := '[]'::jsonb;
  end if;

  if p_bloquear_nota and exists (select 1 from jsonb_array_elements(v_list) e
                                  where e->>'id' = any(v_del_ids) and coalesce(e->>'notaChave', '') <> '') then
    raise exception 'conta de compra';
  end if;

  -- Existentes: apagada sai; editada recebe só os campos mandados e, se mudou, o carimbo.
  select coalesce(jsonb_agg(
           case when u.x is null or m.elem || u.x = m.elem then m.elem
                else m.elem || u.x || v_carimbo
           end order by m.ord), '[]'::jsonb)
    into v_list
    from jsonb_array_elements(v_list) with ordinality as m(elem, ord)
    left join lateral (select x from jsonb_array_elements(v_up) x where x->>'id' = m.elem->>'id' limit 1) u on true
   where not coalesce(m.elem->>'id' = any(v_del_ids), false);

  -- Novas (inteiras, com tipo) entram no fim, como o push do site. Patch de conta que já
  -- não existe no servidor (apagada em outro lugar) é ignorado.
  v_list := v_list || coalesce((select jsonb_agg(n.x || v_carimbo order by n.ord)
                                  from jsonb_array_elements(v_up) with ordinality as n(x, ord)
                                 where n.x ? 'tipo'
                                   and not (n.x->>'id' = any(v_del_ids))
                                   and not exists (select 1 from jsonb_array_elements(v_list) e where e->>'id' = n.x->>'id')), '[]'::jsonb);

  update public.app_data set value = v_list, updated_at = now()
   where tenant_id = p_tenant and key = 'cantina2:contas';

  return v_list;
end;
$function$;
revoke all on function public._contas_mesclar(text, jsonb, jsonb, text, boolean) from public, anon, authenticated;

create or replace function public.contas_apply(p_upserts jsonb, p_delete_ids jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_quem text;
begin
  if v_tenant is null or not coalesce(public.is_admin_like(), false) then
    raise exception 'sem permissao para gravar contas';
  end if;
  -- Nome do colaborador no login (staff_name, posto pelo staff-auth); o dono entra sem ele.
  v_quem := coalesce(nullif(trim(nullif(current_setting('request.jwt.claims', true), '')::jsonb #>> '{user_metadata,staff_name}'), ''), 'dono');
  return public._contas_mesclar(v_tenant, p_upserts, p_delete_ids, v_quem, false);
end;
$function$;
revoke all on function public.contas_apply(jsonb, jsonb) from public, anon;
grant execute on function public.contas_apply(jsonb, jsonb) to authenticated;

-- =====================================================================
-- ROLLBACK
-- =====================================================================
-- drop function if exists public.contas_apply(jsonb, jsonb);
-- drop function if exists public._contas_mesclar(text, jsonb, jsonb, text, boolean);
