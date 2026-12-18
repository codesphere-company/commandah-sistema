-- Delivery fase 1, etapa 3 (15/12/2026): o aparelho "processador" transforma o pedido aceito do app em venda.
-- Plano: docs/superpowers/plans/2026-12-15-delivery-fase1-etapa3.md (Task 1). Molde: cardapio_pedido_pegar.

-- Marca de "um aparelho está lançando este pedido". Vence em 2 min: aparelho que caiu no meio não prende o pedido.
alter table public.delivery_pedidos add column if not exists processando_em timestamptz;

-- Pega o pedido para lançar (atômico: só um aparelho por vez). Só dono, administrador e caixa do próprio estabelecimento;
-- só pedido já aceito e ainda sem venda.
create or replace function public.delivery_pedido_pegar(p_id uuid)
returns setof public.delivery_pedidos
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin', 'caixa') then
    return;
  end if;
  return query
    update public.delivery_pedidos
       set processando_em = now()
     where id = p_id
       and tenant_id = v_tenant
       and sale_id is null
       and status in ('aceito', 'preparo', 'pronto', 'saiu', 'concluido')
       and (processando_em is null or processando_em < now() - interval '2 minutes')
    returning *;
end;
$function$;
revoke all on function public.delivery_pedido_pegar(uuid) from public, anon;
grant execute on function public.delivery_pedido_pegar(uuid) to authenticated;

-- Liga a venda criada ao pedido. Só uma vez (sale_id nulo) e só no próprio estabelecimento.
create or replace function public.delivery_pedido_ligar_venda(p_id uuid, p_sale_id text, p_order_number int)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id(); n int;
begin
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin', 'caixa')
     or p_sale_id is null or length(p_sale_id) > 80 then
    return false;
  end if;
  update public.delivery_pedidos
     set sale_id = p_sale_id, order_number = p_order_number, processando_em = null, atualizado_em = now()
   where id = p_id and tenant_id = v_tenant and sale_id is null;
  get diagnostics n = row_count;
  return n > 0;
end;
$function$;
revoke all on function public.delivery_pedido_ligar_venda(uuid, text, int) from public, anon;
grant execute on function public.delivery_pedido_ligar_venda(uuid, text, int) to authenticated;
