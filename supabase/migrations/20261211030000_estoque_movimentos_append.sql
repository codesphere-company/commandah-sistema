-- Histórico de movimentação de estoque sem sobrescrever (01/12/2026, pedido do dono).
-- Antes cada aparelho regravava o blob cantina2:stockMovements inteiro (142 KB e crescendo) a cada venda: pesado em
-- Wi-Fi fraco e, com dois aparelhos vendendo, o último apagava as linhas que o outro tinha acabado de gravar.
-- Agora o aparelho manda só as linhas novas e o servidor junta (na frente, como o app guarda: mais nova primeiro),
-- com a linha travada e sem repetir id. Qualquer colaborador ativo ou o dono (a mesma regra "operacional" do blob).

create or replace function public.stock_movements_append(p_novos jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
  v_atual jsonb;
  v_ids text[];
  v_novos jsonb;
  v_n int;
begin
  if v_tenant is null or v_papel is null then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  if p_novos is null or jsonb_typeof(p_novos) <> 'array' then
    raise exception 'lista invalida';
  end if;
  if jsonb_array_length(p_novos) = 0 then
    return jsonb_build_object('ok', true, 'added', 0);
  end if;
  if jsonb_array_length(p_novos) > 1000 then
    raise exception 'muitas linhas de uma vez';
  end if;

  select a.value into v_atual from public.app_data a
   where a.tenant_id = v_tenant and a.key = 'cantina2:stockMovements'
   for update;
  if not found then
    insert into public.app_data(tenant_id, key, value) values (v_tenant, 'cantina2:stockMovements', '[]'::jsonb)
    on conflict (tenant_id, key) do nothing;
    select a.value into v_atual from public.app_data a
     where a.tenant_id = v_tenant and a.key = 'cantina2:stockMovements'
     for update;
  end if;
  if v_atual is null or jsonb_typeof(v_atual) <> 'array' then v_atual := '[]'::jsonb; end if;

  select coalesce(array_agg(e ->> 'id'), '{}') into v_ids
    from jsonb_array_elements(v_atual) e where e ->> 'id' is not null;

  -- só objetos com id que o servidor ainda não tem (reenvio depois de falha de rede não duplica)
  select coalesce(jsonb_agg(n order by o), '[]'::jsonb), count(*) into v_novos, v_n
    from (select distinct on (n ->> 'id') n, o
            from jsonb_array_elements(p_novos) with ordinality x(n, o)
           where jsonb_typeof(n) = 'object' and coalesce(n ->> 'id', '') <> '' and not ((n ->> 'id') = any(v_ids))
           order by n ->> 'id', o) d;

  if v_n > 0 then
    update public.app_data set value = v_novos || v_atual, updated_at = now()
     where tenant_id = v_tenant and key = 'cantina2:stockMovements';
  end if;
  return jsonb_build_object('ok', true, 'added', v_n);
end;
$function$;

revoke all on function public.stock_movements_append(jsonb) from public, anon;
grant execute on function public.stock_movements_append(jsonb) to authenticated;
