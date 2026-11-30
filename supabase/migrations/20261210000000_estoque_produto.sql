-- Estoque por produto (30/11/2026, t-estoque). Desenho: docs/superpowers/specs/2026-11-30-estoque-produto-design.md.
-- 1. consume_insumos (recriada a partir de 20261108000000_perfil_garcom.sql): insumo com vendeSemEstoque = true (o
--    insumo automático de um produto controlado) não entra na conferência de falta; a baixa desconta mesmo ficando
--    negativo. Insumo sem a marca continua tudo ou nada.
-- 2. ajustar_insumos: grava o estoque contado (valor absoluto) de vários insumos de uma vez, com a linha travada,
--    e devolve antes/depois. Mesma permissão de insumos_apply (cash_can_write).
--
-- ROLLBACK: rodar de novo o bloco de consume_insumos de 20261108000000_perfil_garcom.sql e
-- "drop function if exists public.ajustar_insumos(jsonb);". Insumos já negativos ficam como estão.

create or replace function public.consume_insumos(p_consumptions jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant text;
  v_insumos jsonb;
  v_key text;
  v_qty numeric;
  v_idx int;
  v_stock numeric;
  v_missing text[] := '{}';
  v_movements jsonb := '[]'::jsonb;
begin
  if not public.pode_vender() then
    raise exception 'sem permissao para baixar estoque';
  end if;

  v_tenant := public.current_tenant_id();
  if v_tenant is null then
    raise exception 'sem tenant resolvido para o usuario atual';
  end if;

  if p_consumptions is null or jsonb_typeof(p_consumptions) <> 'object' or p_consumptions = '{}'::jsonb then
    return '[]'::jsonb;
  end if;

  -- Quantidade tem que ser numero > 0. Negativo aqui somaria ao estoque.
  if exists (
    select 1 from jsonb_each(p_consumptions) as e(key, value)
     where jsonb_typeof(e.value) <> 'number' or (e.value)::text::numeric < 0
  ) then
    raise exception 'quantidade invalida em p_consumptions';
  end if;

  perform 1 from public.app_data
   where tenant_id = v_tenant and key = 'cantina2:insumos'
   for update;

  select coalesce(value, '[]'::jsonb) into v_insumos
    from public.app_data
   where tenant_id = v_tenant and key = 'cantina2:insumos';

  -- 1a passada: confere se da pra atender TUDO antes de mexer em qualquer coisa.
  for v_key, v_qty in
    select e.key, e.value::numeric from jsonb_each_text(p_consumptions) as e(key, value)
     where e.value::numeric > 0
  loop
    select (t.ord - 1) into v_idx
      from jsonb_array_elements(v_insumos) with ordinality as t(elem, ord)
     where t.elem->>'id' = v_key;

    -- t-estoque (30/11): insumo de produto com vendeSemEstoque nunca falta (o estoque fica negativo).
    if v_idx is null or (coalesce((v_insumos -> v_idx ->> 'vendeSemEstoque')::boolean, false) is not true
                         and coalesce((v_insumos -> v_idx ->> 'stock')::numeric, 0) < v_qty - 1e-9) then
      v_missing := array_append(v_missing, v_key);
    end if;
  end loop;

  if array_length(v_missing, 1) > 0 then
    raise exception 'estoque insuficiente para: %', array_to_string(v_missing, ', ');
  end if;

  -- 2a passada: desconta de verdade, ja sabendo que da pra atender tudo.
  for v_key, v_qty in
    select e.key, e.value::numeric from jsonb_each_text(p_consumptions) as e(key, value)
     where e.value::numeric > 0
  loop
    select (t.ord - 1) into v_idx
      from jsonb_array_elements(v_insumos) with ordinality as t(elem, ord)
     where t.elem->>'id' = v_key;

    v_stock := coalesce((v_insumos -> v_idx ->> 'stock')::numeric, 0);
    v_movements := v_movements || jsonb_build_object(
      'insumoId', v_key, 'before', v_stock, 'qty', v_qty, 'after', v_stock - v_qty
    );
    v_insumos := jsonb_set(v_insumos, array[v_idx::text, 'stock'], to_jsonb(v_stock - v_qty));
  end loop;

  if jsonb_array_length(v_movements) = 0 then
    return v_movements; -- so tinha qty 0: nada a gravar
  end if;

  insert into public.app_data (tenant_id, key, value)
  values (v_tenant, 'cantina2:insumos', v_insumos)
  on conflict (tenant_id, key) do update
    set value = excluded.value, updated_at = now();

  return v_movements;
end;
$function$;
revoke execute on function public.consume_insumos(jsonb) from public, anon;
grant execute on function public.consume_insumos(jsonb) to authenticated, service_role;

create or replace function public.ajustar_insumos(p_ajustes jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_insumos jsonb;
  v_key text;
  v_val numeric;
  v_idx int;
  v_stock numeric;
  v_out jsonb := '[]'::jsonb;
begin
  if v_tenant is null or not public.cash_can_write() then
    raise exception 'sem permissao para ajustar insumos';
  end if;
  if p_ajustes is null or jsonb_typeof(p_ajustes) <> 'object' or exists (
       select 1 from jsonb_each(p_ajustes) e
        where jsonb_typeof(e.value) <> 'number' or (e.value)::text::numeric < -100000 or (e.value)::text::numeric > 1000000) then
    raise exception 'ajuste invalido';
  end if;
  if p_ajustes = '{}'::jsonb then return v_out; end if;

  perform 1 from public.app_data where tenant_id = v_tenant and key = 'cantina2:insumos' for update;
  select coalesce(value, '[]'::jsonb) into v_insumos from public.app_data where tenant_id = v_tenant and key = 'cantina2:insumos';
  if v_insumos is null or jsonb_typeof(v_insumos) <> 'array' then v_insumos := '[]'::jsonb; end if;

  for v_key, v_val in select e.key, e.value::numeric from jsonb_each_text(p_ajustes) as e(key, value) loop
    v_idx := null;
    select (t.ord - 1) into v_idx from jsonb_array_elements(v_insumos) with ordinality as t(elem, ord) where t.elem->>'id' = v_key;
    if v_idx is null then raise exception 'insumo inexistente: %', v_key; end if;
    v_stock := coalesce((v_insumos -> v_idx ->> 'stock')::numeric, 0);
    v_out := v_out || jsonb_build_object('insumoId', v_key, 'before', v_stock, 'after', v_val);
    v_insumos := jsonb_set(v_insumos, array[v_idx::text, 'stock'], to_jsonb(v_val));
  end loop;

  update public.app_data set value = v_insumos, updated_at = now() where tenant_id = v_tenant and key = 'cantina2:insumos';
  return v_out;
end;
$function$;
revoke all on function public.ajustar_insumos(jsonb) from public, anon;
grant execute on function public.ajustar_insumos(jsonb) to authenticated;
