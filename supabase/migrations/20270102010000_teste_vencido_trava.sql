-- Teste grátis vencido = só consulta (07/12/2026, caminho C escolhido pelo dono).
-- Trava no servidor só o que custa ou dá vantagem:
--   * plano_libera devolve falso para tudo em 'teste_vencido' (nfce, cobranca/TEF, whatsapp, comandas...).
--   * gatilho em app_data e sales recusa gravação pedida pelo navegador (papel 'authenticated' no JWT), inclusive
--     dentro de funções security definer (sales_apply, close_sale, sale_reopen, venda_conferencia_aplicar...), que
--     pulam a RLS. Chamadas do servidor (service_role, rotinas) continuam gravando. Leitura segue liberada.
-- O clube ('isento') e qualquer situação diferente de 'teste_vencido' não são afetados.
begin;

create or replace function public.tenant_pode_gravar(p_tenant text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.assinaturas a where a.tenant_id = p_tenant and a.situacao = 'teste_vencido');
$$;
revoke all on function public.tenant_pode_gravar(text) from public, anon;
grant execute on function public.tenant_pode_gravar(text) to authenticated, service_role;

create or replace function public.trava_teste_vencido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_tenant text := case when tg_op = 'DELETE' then old.tenant_id else new.tenant_id end;
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'authenticated'
     and not public.tenant_pode_gravar(v_tenant) then
    raise exception 'TESTE_VENCIDO: o teste grátis acabou; escolha um plano para continuar' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function public.trava_teste_vencido() from public, anon, authenticated;

drop trigger if exists trava_teste_vencido on public.app_data;
create trigger trava_teste_vencido before insert or update or delete on public.app_data
  for each row execute function public.trava_teste_vencido();
-- 08/12 (revisão): pedidos do garçom e da ficha também (o app do garçom grava direto em orders).
drop trigger if exists trava_teste_vencido on public.orders;
create trigger trava_teste_vencido before insert or update or delete on public.orders
  for each row execute function public.trava_teste_vencido();
drop trigger if exists trava_teste_vencido on public.sales;
create trigger trava_teste_vencido before insert or update or delete on public.sales
  for each row execute function public.trava_teste_vencido();

-- Igual a 20261228000000, mais 'teste_vencido' junto de suspensa/cancelada.
create or replace function public.plano_libera(p_tenant text, p_recurso text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_plano text; v_sit text; v_adic text[]; v_nivel int; v_min int; v_adicional text;
begin
  select a.plano, a.situacao, a.adicionais into v_plano, v_sit, v_adic from public.assinaturas a where a.tenant_id = p_tenant;
  if not found then return true; end if; -- sem assinatura (não acontece pelo cadastro): igual ao navegador, não trava
  if v_sit in ('suspensa', 'cancelada', 'teste_vencido') then return false; end if;
  if v_sit = 'teste' then return true; end if; -- 08/12 (revisão): os 14 dias liberam tudo, mesmo com o plano já escolhido
  v_nivel := case v_plano when 'balcao' then 0 when 'padrao' then 0 when 'salao' then 1 when 'clube' then 2 else null end;
  if v_nivel is null then return true; end if; -- isento, teste, pro: tudo
  v_min := case p_recurso
    when 'comandas' then 1 when 'garcom' then 1 when 'financeiro' then 1 when 'fiado' then 1 when 'delivery' then 1
    when 'nfce' then 1 when 'cobranca' then 2 when 'whatsapp' then 2
    else null end;
  v_adicional := case p_recurso when 'nfce' then 'nfce' when 'whatsapp' then 'whatsapp' when 'tef' then 'tef' else null end;
  if v_min is not null and v_nivel >= v_min then return true; end if;
  if v_adicional is not null and v_adicional = any(coalesce(v_adic, '{}')) then return true; end if;
  return v_min is null and v_adicional is null; -- recurso desconhecido: não trava
end
$$;
revoke all on function public.plano_libera(text, text) from public, anon, authenticated;
grant execute on function public.plano_libera(text, text) to service_role;

commit;

-- ROLLBACK: drop trigger trava_teste_vencido on public.app_data; drop trigger trava_teste_vencido on public.sales;
-- drop trigger trava_teste_vencido on public.orders;
-- drop function public.trava_teste_vencido(); drop function public.tenant_pode_gravar(text);
-- recriar plano_libera de 20261228000000.
