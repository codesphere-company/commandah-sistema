-- Delivery fase 1, etapa 4 (15/12/2026): tela Configurar (visual A) e ligar item do app a produto.
-- Plano: docs/superpowers/plans/2026-12-15-delivery-fase1-etapa4.md. O front só lê as tabelas delivery_*;
-- toda gravação passa por estas RPCs (security definer, estabelecimento e papel conferidos aqui).

-- Ajustes da loja. Só dono e administrador.
create or replace function public.delivery_config_salvar(
  p_aceite text, p_rede_seg int, p_impressora text, p_vias int, p_som boolean, p_sem_vinculo text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin') then
    return false;
  end if;
  insert into public.delivery_config as c (tenant_id, aceite, rede_seg, impressora, vias, som, sem_vinculo, atualizado_em)
  values (v_tenant, p_aceite, p_rede_seg, nullif(btrim(coalesce(p_impressora, '')), ''), p_vias, coalesce(p_som, true), p_sem_vinculo, now())
  on conflict (tenant_id) do update
     set aceite = excluded.aceite, rede_seg = excluded.rede_seg, impressora = excluded.impressora,
         vias = excluded.vias, som = excluded.som, sem_vinculo = excluded.sem_vinculo, atualizado_em = now();
  return true; -- valor fora da regra cai no check da tabela (erro volta para a tela)
end;
$function$;
revoke all on function public.delivery_config_salvar(text, int, text, int, boolean, text) from public, anon;
grant execute on function public.delivery_config_salvar(text, int, text, int, boolean, text) to authenticated;

-- Desliga ou religa uma loja já conectada (conectar a primeira vez é pela Edge Function, que confere no app).
create or replace function public.delivery_loja_ligar(p_id uuid, p_ligado boolean)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin') then
    return false;
  end if;
  update public.delivery_lojas set ligado = coalesce(p_ligado, false)
   where id = p_id and tenant_id = v_tenant;
  return found;
end;
$function$;
revoke all on function public.delivery_loja_ligar(uuid, boolean) from public, anon;
grant execute on function public.delivery_loja_ligar(uuid, boolean) to authenticated;

-- Liga (ou troca) o item do app a um produto. Dono, administrador e caixa (o caixa liga pela fila).
create or replace function public.delivery_vincular(p_plataforma text, p_ext_codigo text, p_product_id text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin', 'caixa') then
    return false;
  end if;
  if coalesce(btrim(p_product_id), '') = '' or length(p_product_id) > 120 then
    return false;
  end if;
  insert into public.delivery_vinculos (tenant_id, plataforma, ext_codigo, product_id)
  values (v_tenant, p_plataforma, p_ext_codigo, p_product_id)
  on conflict (tenant_id, plataforma, ext_codigo) do update set product_id = excluded.product_id, criado_em = now();
  return true;
end;
$function$;
revoke all on function public.delivery_vincular(text, text, text) from public, anon;
grant execute on function public.delivery_vincular(text, text, text) to authenticated;

create or replace function public.delivery_desvincular(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null or coalesce(public.current_staff_role(), '') not in ('owner', 'admin', 'caixa') then
    return false;
  end if;
  delete from public.delivery_vinculos where id = p_id and tenant_id = v_tenant;
  return found;
end;
$function$;
revoke all on function public.delivery_desvincular(uuid) from public, anon;
grant execute on function public.delivery_desvincular(uuid) to authenticated;
