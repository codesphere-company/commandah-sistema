-- =====================================================================
-- 20261205000000 — escritório contábil, etapa 2: acesso do escritório (t-escritorio)
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-11-29-escritorio-contabil-design.md, seção
-- "1. Acesso do escritório". O escritório contábil ganha conta própria e só lê
-- dados do cliente por funções do servidor; nunca por tabela, nunca por RLS.
--
--   * escritorios / escritorio_membros: um escritório pode ter mais de uma pessoa.
--   * escritorio_clientes: ligação escritório x estabelecimento. Só nasce quando o
--     escritório usa o código que o dono gerou (aceite dos dois lados); o dono
--     remove quando quiser (ativo=false, a linha fica como histórico).
--   * escritorio_convites: mecanismo NOVO, separado do convite de cadastro
--     (convites/convite_criar). Uso único, vence em 7 dias, preso ao tenant.
--     Guarda só o sha256 do código; o código aparece uma vez, na resposta ao dono.
--   * Conta de escritório não pode ser dona nem colaboradora de estabelecimento
--     (as funções recusam), para current_tenant_id() nunca resolver para ela.
--   * 2FA obrigatório: escritorio_sessao_ok() = membro ativo E sessão aal2.
--   * Tabelas sem policy nenhuma e sem grant a anon/authenticated: tudo passa
--     pelas funções abaixo (security definer).
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.escritorios (
  id        uuid primary key default gen_random_uuid(),
  nome      text not null check (char_length(nome) between 2 and 80),
  criado_em timestamptz not null default now()
);

-- auth_uid unique: uma conta pertence a um escritório só (t-escritorio), assim
-- escritorio_aceitar_convite sabe sem ambiguidade a qual escritório ligar.
create table if not exists public.escritorio_membros (
  escritorio_id uuid not null references public.escritorios(id) on delete cascade,
  auth_uid      uuid not null unique references auth.users(id) on delete cascade,
  nome          text not null check (char_length(nome) between 2 and 80),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);
create index if not exists escritorio_membros_escritorio_idx on public.escritorio_membros (escritorio_id);

create table if not exists public.escritorio_clientes (
  escritorio_id uuid not null references public.escritorios(id) on delete cascade,
  tenant_id     text not null references public.tenant_owners(tenant_id) on delete cascade,
  ativo         boolean not null default true,
  convidado_por uuid,                 -- o dono que gerou o código usado
  convidado_em  timestamptz not null default now(),
  removido_em   timestamptz,
  primary key (escritorio_id, tenant_id)
);
create index if not exists escritorio_clientes_tenant_idx on public.escritorio_clientes (tenant_id) where ativo;

create table if not exists public.escritorio_convites (
  codigo_hash bytea primary key,      -- sha256 do código normalizado (convite_normalizar)
  tenant_id   text not null references public.tenant_owners(tenant_id) on delete cascade,
  criado_por  uuid,
  criado_em   timestamptz not null default now(),
  vence_em    timestamptz not null,
  usado_em    timestamptz,
  usado_por   uuid
);
create index if not exists escritorio_convites_tenant_idx on public.escritorio_convites (tenant_id);

alter table public.escritorios         enable row level security;
alter table public.escritorio_membros  enable row level security;
alter table public.escritorio_clientes enable row level security;
alter table public.escritorio_convites enable row level security;
revoke all on public.escritorios, public.escritorio_membros, public.escritorio_clientes, public.escritorio_convites
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Sessão do escritório
-- ---------------------------------------------------------------------
-- t-escritorio: o escritório vê dados de vários clientes, então a sessão exige
-- sempre o segundo fator (aal2), mesmo sem fator cadastrado ainda: a página obriga
-- a cadastrar o TOTP na primeira entrada.
create or replace function public.escritorio_sessao_ok()
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
     and exists (select 1 from public.escritorio_membros m where m.auth_uid = auth.uid() and m.ativo);
$function$;
revoke all on function public.escritorio_sessao_ok() from public, anon;
grant execute on function public.escritorio_sessao_ok() to authenticated, service_role;

-- Responde também em aal1 e para quem não é membro: a página precisa saber se
-- mostra "cadastre o 2FA" ou "esta conta não é de escritório". Nada de cliente aqui.
create or replace function public.escritorio_eu()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'membro',     m.auth_uid is not null,
    'aal2',       coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2',
    'nome',       m.nome,
    'escritorio', e.nome)
  from (select 1) x
  left join public.escritorio_membros m on m.auth_uid = auth.uid() and m.ativo
  left join public.escritorios e on e.id = m.escritorio_id;
$function$;
revoke all on function public.escritorio_eu() from public, anon;
grant execute on function public.escritorio_eu() to authenticated;

create or replace function public.escritorio_tenants()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not public.escritorio_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name) order by o.business_name, o.tenant_id)
    from public.escritorio_membros m
    join public.escritorio_clientes c on c.escritorio_id = m.escritorio_id and c.ativo
    join public.tenant_owners o on o.tenant_id = c.tenant_id
    where m.auth_uid = auth.uid() and m.ativo
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.escritorio_tenants() from public, anon;
grant execute on function public.escritorio_tenants() to authenticated;

-- Interna (sem grant): toda função de dados do escritório começa por ela. Nunca
-- confiar no p_tenant vindo do aparelho sem conferir a ligação ativa (t-escritorio).
create or replace function public._escritorio_pode(p_tenant text)
returns void
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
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

-- ---------------------------------------------------------------------
-- Lado do dono
-- ---------------------------------------------------------------------
-- Dono = conta em tenant_owners com a sessão válida (dono_sessao_ok: aal2 quando
-- tem fator verificado). Admin por PIN não liga escritório: é dado de todos os
-- clientes do estabelecimento saindo para fora (t-escritorio).
create or replace function public.escritorio_convite_criar()
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  alfabeto constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; -- 32 símbolos, sem 0/O/1/I (igual convite_criar)
  v_tenant text;
  v_venc timestamptz := now() + interval '7 days';
  b bytea;
  cod text;
  i int;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  -- Trava o tenant: dois cliques ao mesmo tempo não deixam dois convites valendo.
  perform 1 from public.tenant_owners o where o.tenant_id = v_tenant for update;
  -- Um convite pendente por estabelecimento: o novo invalida o anterior não usado.
  delete from public.escritorio_convites where tenant_id = v_tenant and usado_em is null;
  loop
    -- uuid v4: bytes 6 e 8 têm bits fixos de versão/variante; pulamos o 6 e o 8.
    b := uuid_send(gen_random_uuid());
    cod := '';
    foreach i in array array[0,1,2,3,4,5,7,9,10,11,12,13] loop
      cod := cod || substr(alfabeto, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.escritorio_convites where codigo_hash = sha256(convert_to(cod, 'UTF8')));
  end loop;
  insert into public.escritorio_convites (codigo_hash, tenant_id, criado_por, vence_em)
  values (sha256(convert_to(cod, 'UTF8')), v_tenant, auth.uid(), v_venc);
  -- O código nunca vai para o log: só o fato e o vencimento.
  insert into public.audit_log (actor_name, action, entity, entity_id, meta)
  values ('Dono', 'Convite do escritório contábil gerado', 'escritorio', null,
          jsonb_build_object('vence_em', v_venc));
  return substr(cod, 1, 4) || '-' || substr(cod, 5, 4) || '-' || substr(cod, 9, 4);
end;
$function$;
revoke all on function public.escritorio_convite_criar() from public, anon;
grant execute on function public.escritorio_convite_criar() to authenticated;

create or replace function public.escritorio_do_dono()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  return jsonb_build_object(
    'convite', (
      select jsonb_build_object('vence_em', v.vence_em)
      from public.escritorio_convites v
      where v.tenant_id = v_tenant and v.usado_em is null and v.vence_em > now()
      order by v.criado_em desc limit 1),
    'escritorios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'nome', e.nome, 'ligado_em', c.convidado_em,
               'membros', coalesce((select jsonb_agg(m.nome order by m.nome)
                                    from public.escritorio_membros m
                                    where m.escritorio_id = e.id and m.ativo), '[]'::jsonb))
             order by e.nome)
      from public.escritorio_clientes c
      join public.escritorios e on e.id = c.escritorio_id
      where c.tenant_id = v_tenant and c.ativo), '[]'::jsonb));
end;
$function$;
revoke all on function public.escritorio_do_dono() from public, anon;
grant execute on function public.escritorio_do_dono() to authenticated;

create or replace function public.escritorio_remover(p_escritorio uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
  v_nome text;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  update public.escritorio_clientes c
     set ativo = false, removido_em = now()
   where c.escritorio_id = p_escritorio and c.tenant_id = v_tenant and c.ativo;
  if not found then
    raise exception 'escritorio nao ligado';
  end if;
  select e.nome into v_nome from public.escritorios e where e.id = p_escritorio;
  insert into public.audit_log (actor_name, action, entity, entity_id, meta)
  values ('Dono', 'Escritório contábil removido: ' || coalesce(v_nome, ''), 'escritorio', p_escritorio::text,
          jsonb_build_object('escritorio', v_nome));
end;
$function$;
revoke all on function public.escritorio_remover(uuid) from public, anon;
grant execute on function public.escritorio_remover(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Lado do escritório: usar o código
-- ---------------------------------------------------------------------
-- Interna: consome o convite com trava (update ... where usado_em is null and
-- vence_em > now() returning), para dois usos ao mesmo tempo não passarem, e liga
-- o escritório ao tenant (religa se a ligação já existiu e foi removida).
create or replace function public._escritorio_consumir(p_codigo text, p_user uuid, p_escritorio uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
  v_dono uuid;
begin
  update public.escritorio_convites v
     set usado_em = now(), usado_por = p_user
   where v.codigo_hash = sha256(convert_to(public.convite_normalizar(p_codigo), 'UTF8'))
     and v.usado_em is null and v.vence_em > now()
  returning v.tenant_id, v.criado_por into v_tenant, v_dono;
  if v_tenant is null then
    raise exception 'CONVITE_INVALIDO: código inválido, vencido ou já usado';
  end if;
  insert into public.escritorio_clientes (escritorio_id, tenant_id, ativo, convidado_por, convidado_em, removido_em)
  values (p_escritorio, v_tenant, true, v_dono, now(), null)
  on conflict (escritorio_id, tenant_id) do update
    set ativo = true, convidado_por = excluded.convidado_por, convidado_em = excluded.convidado_em, removido_em = null;
  return v_tenant;
end;
$function$;
revoke all on function public._escritorio_consumir(text, uuid, uuid) from public, anon, authenticated, service_role;

-- t-escritorio: conta de escritório nunca é dona nem colaboradora de estabelecimento,
-- senão current_tenant_id() resolveria para ela e abriria os dados por RLS.
create or replace function public._escritorio_conta_livre(p_user uuid)
returns void
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if exists (select 1 from public.tenant_owners where user_id = p_user)
     or exists (select 1 from public.tenant_staff where auth_user_id = p_user) then
    raise exception 'CONTA_DE_ESTABELECIMENTO: esta conta pertence a um estabelecimento';
  end if;
end;
$function$;
revoke all on function public._escritorio_conta_livre(uuid) from public, anon, authenticated, service_role;

-- Só a Edge Function de cadastro do escritório (service_role): conta nova + código.
-- Erros com prefixo para a função traduzir: CONVITE_INVALIDO, CONTA_DE_ESTABELECIMENTO,
-- JA_E_ESCRITORIO, NOME_INVALIDO. Qualquer erro desfaz tudo, inclusive o consumo.
create or replace function public.escritorio_cadastrar(p_user uuid, p_codigo text, p_escritorio text, p_nome text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_esc_nome text := regexp_replace(trim(coalesce(p_escritorio, '')), '\s+', ' ', 'g');
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_esc uuid;
begin
  if p_user is null then raise exception 'CONVITE_INVALIDO: usuário ausente'; end if;
  if char_length(v_esc_nome) < 2 or char_length(v_esc_nome) > 80
     or char_length(v_nome) < 2 or char_length(v_nome) > 80 then
    raise exception 'NOME_INVALIDO: os nomes precisam ter de 2 a 80 caracteres';
  end if;
  perform public._escritorio_conta_livre(p_user);
  if exists (select 1 from public.escritorio_membros where auth_uid = p_user) then
    raise exception 'JA_E_ESCRITORIO: esta conta já pertence a um escritório';
  end if;
  insert into public.escritorios (nome) values (v_esc_nome) returning id into v_esc;
  insert into public.escritorio_membros (escritorio_id, auth_uid, nome) values (v_esc, p_user, v_nome);
  return public._escritorio_consumir(p_codigo, p_user, v_esc);
end;
$function$;
revoke all on function public.escritorio_cadastrar(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.escritorio_cadastrar(uuid, text, text, text) to service_role;

-- Confere o código sem consumir (a Edge Function chama antes de criar a conta).
create or replace function public.escritorio_convite_valido(p_codigo text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1 from public.escritorio_convites
    where codigo_hash = sha256(convert_to(public.convite_normalizar(p_codigo), 'UTF8'))
      and usado_em is null and vence_em > now()
  );
$function$;
revoke all on function public.escritorio_convite_valido(text) from public, anon, authenticated;
grant execute on function public.escritorio_convite_valido(text) to service_role;

-- Escritório que já tem conta cola o código de outro cliente (exige aal2).
create or replace function public.escritorio_aceitar_convite(p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_esc uuid;
  v_tenant text;
begin
  if not public.escritorio_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  perform public._escritorio_conta_livre(auth.uid());
  select m.escritorio_id into v_esc from public.escritorio_membros m where m.auth_uid = auth.uid() and m.ativo;
  v_tenant := public._escritorio_consumir(p_codigo, auth.uid(), v_esc);
  return (select jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name)
          from public.tenant_owners o where o.tenant_id = v_tenant);
end;
$function$;
revoke all on function public.escritorio_aceitar_convite(text) from public, anon;
grant execute on function public.escritorio_aceitar_convite(text) to authenticated;

commit;

-- =====================================================================
-- ROLLBACK (manual; antes, volte o site e apague a Edge Function do escritório)
-- =====================================================================
-- drop function if exists public.escritorio_aceitar_convite(text);
-- drop function if exists public.escritorio_convite_valido(text);
-- drop function if exists public.escritorio_cadastrar(uuid, text, text, text);
-- drop function if exists public._escritorio_conta_livre(uuid);
-- drop function if exists public._escritorio_consumir(text, uuid, uuid);
-- drop function if exists public.escritorio_remover(uuid);
-- drop function if exists public.escritorio_do_dono();
-- drop function if exists public.escritorio_convite_criar();
-- drop function if exists public._escritorio_pode(text);
-- drop function if exists public.escritorio_tenants();
-- drop function if exists public.escritorio_eu();
-- drop function if exists public.escritorio_sessao_ok();
-- drop table if exists public.escritorio_convites;
-- drop table if exists public.escritorio_clientes;
-- drop table if exists public.escritorio_membros;
-- drop table if exists public.escritorios;
