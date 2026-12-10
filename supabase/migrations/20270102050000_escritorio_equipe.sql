-- =====================================================================
-- 20270102050000 — Ver como o escritório: equipe Commandah (10/12/2026)
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-12-10-escritorio-equipe-design.md (t-esc-equipe).
-- A conta da equipe Commandah (equipe_commandah, sessão aal2 = sou_equipe()) abre a página do
-- escritório e vê, só leitura, qualquer estabelecimento. Todas as leituras do escritório passam por
-- _escritorio_pode, então só três funções mudam. Dono de estabelecimento, admin por PIN e conta
-- qualquer seguem recusados; a equipe não aceita nem gera convite (não é membro).
-- =====================================================================
begin;

-- Responde também em aal1: a página precisa saber se pede o código do autenticador.
create or replace function public.escritorio_eu()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'membro',     m.auth_uid is not null,
    'aal2',       coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2',
    'nome',       m.nome,
    'escritorio', e.nome,
    'equipe',     exists (select 1 from public.equipe_commandah q where q.user_id = auth.uid()))
  from (select 1) x
  left join public.escritorio_membros m on m.auth_uid = auth.uid() and m.ativo
  left join public.escritorios e on e.id = m.escritorio_id;
$function$;
revoke all on function public.escritorio_eu() from public, anon;
grant execute on function public.escritorio_eu() to authenticated;

-- Membro de escritório: os clientes ligados (como antes). Equipe (aal2): todos os estabelecimentos.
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
      select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name) order by o.business_name, o.tenant_id)
      from public.escritorio_membros m
      join public.escritorio_clientes c on c.escritorio_id = m.escritorio_id and c.ativo
      join public.tenant_owners o on o.tenant_id = c.tenant_id
      where m.auth_uid = auth.uid() and m.ativo
    ), '[]'::jsonb);
  end if;
  if public.sou_equipe() then
    return coalesce((
      select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name) order by o.business_name, o.tenant_id)
      from public.tenant_owners o
    ), '[]'::jsonb);
  end if;
  raise exception 'sem permissao';
end;
$function$;
revoke all on function public.escritorio_tenants() from public, anon;
grant execute on function public.escritorio_tenants() to authenticated;

-- Interna (sem grant): toda função de dados do escritório começa por ela.
create or replace function public._escritorio_pode(p_tenant text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  -- t-esc-equipe: equipe Commandah (aal2) lê qualquer estabelecimento que exista. Membro ativo de
  -- escritório segue só a regra do escritório (a lista dele é a dos clientes ligados).
  if public.sou_equipe()
     and not exists (select 1 from public.escritorio_membros m where m.auth_uid = auth.uid() and m.ativo)
     and exists (select 1 from public.tenant_owners o where o.tenant_id = p_tenant) then
    return;
  end if;
  if not public.escritorio_sessao_ok()
     or not exists (
       select 1
       from public.escritorio_membros m
       join public.escritorio_clientes c on c.escritorio_id = m.escritorio_id and c.ativo
       where m.auth_uid = auth.uid() and m.ativo and c.tenant_id = p_tenant
     ) then
    raise exception 'sem permissao';
  end if;
end;
$function$;
revoke all on function public._escritorio_pode(text) from public, anon, authenticated, service_role;

commit;

-- Volta (manual): reaplicar as três funções de 20261205000000_escritorio_acesso.sql.
