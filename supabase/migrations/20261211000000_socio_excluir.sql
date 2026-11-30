-- Excluir sócio (pedido do dono, 30/11/2026).
-- Só apaga de vez o cadastro que NÃO tem histórico: nenhuma venda/comanda (tabela sales ou o blob antigo
-- cantina2:sales), nenhum lançamento de fiado/crédito, nenhum ponto, nenhum pedido do cardápio digital.
-- Com histórico, devolve {erro:'tem historico'} e a tela oferece anonimizar (member_anonymize), que apaga
-- nome, documento e contatos e mantém os valores nos relatórios.
-- Só dono ou administrador. Dependentes e envios de WhatsApp saem junto (on delete cascade).

create or replace function public.member_excluir(p_member_id text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
  v_m public.members%rowtype;
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin') then
    return jsonb_build_object('erro', 'sem permissao para excluir');
  end if;

  select * into v_m from public.members
   where tenant_id = v_tenant and id = p_member_id
   for update;
  if not found then
    return jsonb_build_object('erro', 'socio nao encontrado');
  end if;
  if abs(v_m.debt) > 0.005 then
    return jsonb_build_object('erro', 'saldo diferente de zero');
  end if;

  if abs(coalesce(v_m.points, 0)) > 0.005
     or jsonb_array_length(case when jsonb_typeof(v_m.points_history) = 'array' then v_m.points_history else '[]'::jsonb end) > 0
     or exists (select 1 from public.member_debt_entries d where d.tenant_id = v_tenant and d.member_id = p_member_id)
     or exists (select 1 from public.sales s where s.tenant_id = v_tenant and s.data->>'memberId' = p_member_id)
     or exists (select 1 from public.cardapio_pedidos c where c.tenant_id = v_tenant and c.member_id = p_member_id)
     or exists (select 1 from public.app_data a
                 where a.tenant_id = v_tenant and a.key = 'cantina2:sales'
                   and jsonb_typeof(a.value) = 'array'
                   and a.value @> jsonb_build_array(jsonb_build_object('memberId', p_member_id))) then
    return jsonb_build_object('erro', 'tem historico');
  end if;

  delete from public.members where tenant_id = v_tenant and id = p_member_id;

  insert into public.audit_log(tenant_id, action, entity, entity_id, meta)
  values (v_tenant, 'Sócio excluído (sem histórico)', 'member', p_member_id,
          jsonb_build_object('cota', v_m.code));

  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.member_excluir(text) from public, anon;
grant execute on function public.member_excluir(text) to authenticated;
