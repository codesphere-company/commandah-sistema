-- =====================================================================
-- 08/12/2026 — Venda sem internet, passo 3 (decisão D1 do dono: faixa reservada de números).
-- Spec: docs/superpowers/specs/2026-12-08-venda-sem-internet-design.md.
--
-- reservar_numeros_pedido(p_qtd, p_start): mesmo contador de next_order_number (cantina2:orderCounter, mesma
-- trava de linha pelo INSERT ... ON CONFLICT DO UPDATE), mas soma p_qtd de uma vez e devolve o PRIMEIRO número
-- da faixa. O computador do caixa guarda a faixa (20 números) e só a usa quando está sem internet; com
-- internet o número continua vindo de next_order_number. Os números da faixa ficam pulados para os outros
-- aparelhos, então nunca repetem.
-- Quem pode: os mesmos de next_order_number (pode_vender: dono/admin, caixa, garçom). Teste grátis vencido:
-- o gatilho trava_teste_vencido em app_data recusa, como no next_order_number.
--
-- Desfazer: drop function if exists public.reservar_numeros_pedido(integer, integer);
-- =====================================================================
begin;

set local lock_timeout = '5s';

create or replace function public.reservar_numeros_pedido(p_qtd integer, p_start integer default 1)
 returns integer
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_tenant text;
  v_ultimo integer;
begin
  if not public.pode_vender() then
    raise exception 'sem permissao para gerar numero de pedido';
  end if;
  if p_qtd is null or p_qtd < 1 or p_qtd > 100 then
    raise exception 'quantidade de numeros invalida';
  end if;

  v_tenant := public.current_tenant_id();
  if v_tenant is null then
    raise exception 'sem tenant resolvido para o usuario atual';
  end if;

  insert into public.app_data (tenant_id, key, value)
  values (v_tenant, 'cantina2:orderCounter', to_jsonb(greatest(0, coalesce(p_start, 1) - 1) + p_qtd))
  on conflict (tenant_id, key) do update
    set value = to_jsonb(
          greatest(
            coalesce((public.app_data.value)::text::integer, 0),
            coalesce(p_start, 1) - 1
          ) + p_qtd
        ),
        updated_at = now()
  returning (value)::text::integer into v_ultimo;

  return v_ultimo - p_qtd + 1;
end;
$function$;

revoke all on function public.reservar_numeros_pedido(integer, integer) from public, anon;
grant execute on function public.reservar_numeros_pedido(integer, integer) to authenticated, service_role;

commit;
