-- 17/12/2026: o dono pediu que a lista de clientes da página do escritório (modo equipe Commandah)
-- mostre só os estabelecimentos de verdade. O "clube demo" (clube-demo-mdqz) é de teste: sai da lista.
-- Ele continua existindo e abre direto por ?escritorio&cliente=clube-demo-mdqz.
-- Mesmo de 20270107010000_escritorio_editar.sql; muda só o filtro do ramo da equipe.
create or replace function public.escritorio_tenants()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if public.escritorio_sessao_ok() then
    return coalesce((
      select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name, 'pode_editar', c.pode_editar) order by o.business_name, o.tenant_id)
      from public.escritorio_membros m
      join public.escritorio_clientes c on c.escritorio_id = m.escritorio_id and c.ativo
      join public.tenant_owners o on o.tenant_id = c.tenant_id
      where m.auth_uid = auth.uid() and m.ativo
    ), '[]'::jsonb);
  end if;
  if public.sou_equipe() then
    return coalesce((
      select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name, 'pode_editar', false) order by o.business_name, o.tenant_id)
      from public.tenant_owners o
      where o.tenant_id <> 'clube-demo-mdqz'
    ), '[]'::jsonb);
  end if;
  raise exception 'sem permissao';
end;
$function$;
revoke all on function public.escritorio_tenants() from public, anon;
grant execute on function public.escritorio_tenants() to authenticated;
