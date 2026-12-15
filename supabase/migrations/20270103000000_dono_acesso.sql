-- =====================================================================
-- 20270103000000 — app do dono, acesso (t-dono, 10/12/2026)
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-12-10-app-do-dono-design.md. A página /dono/ é lida
-- pelo dono (tenant_owners) e pelos gerentes que ele liberar, só pelas funções abaixo e
-- pelas de leitura (20270103010000_dono_resumo.sql), que começam por _dono_pode.
--
-- Regras (t-dono):
-- * Gerente: sessão aal2 SEMPRE (a página obriga cadastrar o autenticador).
-- * Dono: dono_sessao_ok() (aal1 sem fator; com fator, aal2). Decisão do dono em 10/12
--   (revisão final, C1, opção B): os aparelhos do estabelecimento entram com a conta dona;
--   ligar o autenticador nela derrubaria os aparelhos. Custo aceito: quem sabe a senha dos
--   aparelhos vê os números e gerencia os acessos.
-- * Gerente entra como o escritório: código do dono (uso único, 7 dias; gerar outro apaga o
--   pendente), conta própria criada pela Edge Function "dono", só leitura. Conta de
--   estabelecimento (dono/colaborador) não vira gerente: current_tenant_id() resolveria
--   para ela. A mesma conta pode ser gerente e escritório.
-- * Gerenciar acessos e a virada do dia: só o dono.
-- * O código nunca vai para tabela nem log: só o sha256 do código normalizado.
--
-- RETESTE (bancada): node db/t-dono-acesso.js
-- =====================================================================
begin;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.dono_acessos (
  id uuid primary key default gen_random_uuid(),
  tenant_id text not null references public.tenant_owners(tenant_id) on delete cascade,
  auth_uid uuid not null references auth.users(id) on delete cascade,
  nome text not null check (char_length(nome) between 2 and 60),
  criado_em timestamptz not null default now(),
  ativo boolean not null default true,
  removido_em timestamptz,
  unique (tenant_id, auth_uid)
);
create index if not exists dono_acessos_uid_idx on public.dono_acessos (auth_uid) where ativo;

create table if not exists public.dono_convites (
  codigo_hash bytea primary key, -- sha256 do código normalizado (convite_normalizar)
  tenant_id text not null references public.tenant_owners(tenant_id) on delete cascade,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  vence_em timestamptz not null,
  usado_em timestamptz,
  usado_por uuid
);
create index if not exists dono_convites_tenant_idx on public.dono_convites (tenant_id);

-- Virada do dia da página do dono (padrão 05:00). Tabela própria em vez do blob de
-- configurações do app: o banco lê direto e a gravação não disputa com o app.
create table if not exists public.dono_config (
  tenant_id text primary key references public.tenant_owners(tenant_id) on delete cascade,
  virada_hora int not null default 5 check (virada_hora between 0 and 23),
  atualizado_em timestamptz not null default now()
);

alter table public.dono_acessos enable row level security;
alter table public.dono_convites enable row level security;
alter table public.dono_config enable row level security;
revoke all on public.dono_acessos, public.dono_convites, public.dono_config
  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Internas (sem grant)
-- ---------------------------------------------------------------------
-- 'dono' (dono_sessao_ok) ou 'gerente' (aal2) do tenant; senão 'sem permissao'.
create or replace function public._dono_pode(p_tenant text)
returns text
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'sem permissao';
  end if;
  if exists (select 1 from public.tenant_owners o where o.tenant_id = p_tenant and o.user_id = auth.uid()) then
    if public.dono_sessao_ok() then
      return 'dono';
    end if;
    raise exception 'sem permissao';
  end if;
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'sem permissao';
  end if;
  if exists (select 1 from public.dono_acessos a where a.tenant_id = p_tenant and a.auth_uid = auth.uid() and a.ativo) then
    return 'gerente';
  end if;
  raise exception 'sem permissao';
end;
$function$;
revoke all on function public._dono_pode(text) from public, anon, authenticated, service_role;

create or replace function public._dono_so_dono(p_tenant text)
returns void
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if public._dono_pode(p_tenant) <> 'dono' then
    raise exception 'sem permissao';
  end if;
end;
$function$;
revoke all on function public._dono_so_dono(text) from public, anon, authenticated, service_role;

create or replace function public._dono_virada(p_tenant text)
returns int
language sql
stable
set search_path to ''
as $function$
  select coalesce((select c.virada_hora from public.dono_config c where c.tenant_id = p_tenant), 5);
$function$;
revoke all on function public._dono_virada(text) from public, anon, authenticated, service_role;

-- Conta de gerente nunca é dona nem colaboradora de estabelecimento.
create or replace function public._dono_conta_livre(p_user uuid)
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
revoke all on function public._dono_conta_livre(uuid) from public, anon, authenticated, service_role;

-- Consome o convite com trava (update ... returning) e liga o gerente ao tenant (religa
-- se já existiu e foi removido; o nome novo vale só no primeiro cadastro).
create or replace function public._dono_consumir(p_codigo text, p_user uuid, p_nome text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
begin
  update public.dono_convites v
     set usado_em = now(), usado_por = p_user
   where v.codigo_hash = sha256(convert_to(public.convite_normalizar(p_codigo), 'UTF8'))
     and v.usado_em is null and v.vence_em > now()
  returning v.tenant_id into v_tenant;
  if v_tenant is null then
    raise exception 'CONVITE_INVALIDO: código inválido, vencido ou já usado';
  end if;
  insert into public.dono_acessos (tenant_id, auth_uid, nome)
  values (v_tenant, p_user, p_nome)
  on conflict (tenant_id, auth_uid) do update
    set ativo = true, removido_em = null, criado_em = now();
  return v_tenant;
end;
$function$;
revoke all on function public._dono_consumir(text, uuid, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Quem sou (responde também em aal1: a página decide se pede o código)
-- ---------------------------------------------------------------------
create or replace function public.dono_eu()
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select jsonb_build_object(
    'aal2', coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2',
    'estabelecimentos', coalesce((
      select jsonb_agg(jsonb_build_object('tenant', x.tenant_id, 'nome', x.business_name, 'papel', x.papel)
                       order by x.ordem, x.business_name)
      from (
        select o.tenant_id, o.business_name, 'dono' papel, 0 ordem
          from public.tenant_owners o where o.user_id = auth.uid()
        union all
        select o.tenant_id, o.business_name, 'gerente', 1
          from public.dono_acessos a join public.tenant_owners o on o.tenant_id = a.tenant_id
         where a.auth_uid = auth.uid() and a.ativo
      ) x), '[]'::jsonb));
$function$;
revoke all on function public.dono_eu() from public, anon;
grant execute on function public.dono_eu() to authenticated;

-- ---------------------------------------------------------------------
-- Lado do dono
-- ---------------------------------------------------------------------
create or replace function public.dono_convite_gerar(p_tenant text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  alfabeto constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; -- 32 símbolos, sem 0/O/1/I (igual escritorio_convite_criar)
  v_venc timestamptz := now() + interval '7 days';
  b bytea;
  cod text;
  i int;
begin
  perform public._dono_so_dono(p_tenant);
  -- Trava o tenant: dois cliques ao mesmo tempo não deixam dois convites valendo.
  perform 1 from public.tenant_owners o where o.tenant_id = p_tenant for update;
  delete from public.dono_convites where tenant_id = p_tenant and usado_em is null;
  loop
    -- uuid v4: bytes 6 e 8 têm bits fixos de versão/variante; pulamos o 6 e o 8.
    b := uuid_send(gen_random_uuid());
    cod := '';
    foreach i in array array[0,1,2,3,4,5,7,9,10,11,12,13] loop
      cod := cod || substr(alfabeto, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.dono_convites where codigo_hash = sha256(convert_to(cod, 'UTF8')));
  end loop;
  insert into public.dono_convites (codigo_hash, tenant_id, criado_por, vence_em)
  values (sha256(convert_to(cod, 'UTF8')), p_tenant, auth.uid(), v_venc);
  insert into public.audit_log (tenant_id, actor_auth_uid, actor_name, action, entity, entity_id, meta)
  values (p_tenant, auth.uid(), 'Dono', 'Código de gerente da página do dono gerado', 'dono', null,
          jsonb_build_object('vence_em', v_venc));
  return substr(cod, 1, 4) || '-' || substr(cod, 5, 4) || '-' || substr(cod, 9, 4);
end;
$function$;
revoke all on function public.dono_convite_gerar(text) from public, anon;
grant execute on function public.dono_convite_gerar(text) to authenticated;

create or replace function public.dono_acessos_listar(p_tenant text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  perform public._dono_so_dono(p_tenant);
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'email', u.email, 'criado_em', a.criado_em)
                     order by a.criado_em)
      from public.dono_acessos a join auth.users u on u.id = a.auth_uid
     where a.tenant_id = p_tenant and a.ativo), '[]'::jsonb);
end;
$function$;
revoke all on function public.dono_acessos_listar(text) from public, anon;
grant execute on function public.dono_acessos_listar(text) to authenticated;

create or replace function public.dono_acesso_remover(p_tenant text, p_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_nome text;
begin
  perform public._dono_so_dono(p_tenant);
  update public.dono_acessos a set ativo = false, removido_em = now()
   where a.id = p_id and a.tenant_id = p_tenant and a.ativo
  returning a.nome into v_nome;
  if v_nome is null then
    raise exception 'acesso nao encontrado';
  end if;
  insert into public.audit_log (tenant_id, actor_auth_uid, actor_name, action, entity, entity_id, meta)
  values (p_tenant, auth.uid(), 'Dono', 'Gerente removido da página do dono: ' || v_nome, 'dono', p_id::text, '{}'::jsonb);
end;
$function$;
revoke all on function public.dono_acesso_remover(text, uuid) from public, anon;
grant execute on function public.dono_acesso_remover(text, uuid) to authenticated;

create or replace function public.dono_virada_definir(p_tenant text, p_hora int)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform public._dono_so_dono(p_tenant);
  if p_hora is null or p_hora < 0 or p_hora > 23 then
    raise exception 'virada invalida';
  end if;
  insert into public.dono_config (tenant_id, virada_hora) values (p_tenant, p_hora)
  on conflict (tenant_id) do update set virada_hora = excluded.virada_hora, atualizado_em = now();
end;
$function$;
revoke all on function public.dono_virada_definir(text, int) from public, anon;
grant execute on function public.dono_virada_definir(text, int) to authenticated;

-- ---------------------------------------------------------------------
-- Lado do gerente
-- ---------------------------------------------------------------------
-- Só a Edge Function "dono" (service_role): conta nova + código. Erros com prefixo para a
-- função traduzir: CONVITE_INVALIDO, CONTA_DE_ESTABELECIMENTO, NOME_INVALIDO.
create or replace function public.dono_cadastrar(p_user uuid, p_codigo text, p_nome text)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_nome text := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
  v_tenant text;
begin
  if p_user is null then raise exception 'CONVITE_INVALIDO: usuário ausente'; end if;
  perform public._dono_conta_livre(p_user);
  if char_length(v_nome) < 2 or char_length(v_nome) > 60 then
    raise exception 'NOME_INVALIDO: o nome precisa ter de 2 a 60 caracteres';
  end if;
  v_tenant := public._dono_consumir(p_codigo, p_user, v_nome);
  -- Log só aqui (Edge Function, service_role, tenant informado). Na sessão do gerente
  -- (dono_aceitar_convite) o carimbo do audit_log não resolve tenant e recusaria; o dono
  -- vê o gerente novo na lista "Pessoas com acesso".
  insert into public.audit_log (tenant_id, actor_auth_uid, actor_name, action, entity, entity_id, meta)
  values (v_tenant, p_user, v_nome, 'Gerente ligado à página do dono: ' || v_nome, 'dono', p_user::text, '{}'::jsonb);
  return v_tenant;
end;
$function$;
revoke all on function public.dono_cadastrar(uuid, text, text) from public, anon, authenticated;
grant execute on function public.dono_cadastrar(uuid, text, text) to service_role;

-- Confere o código sem consumir (a Edge Function chama antes de criar a conta).
create or replace function public.dono_convite_valido(p_codigo text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1 from public.dono_convites
     where codigo_hash = sha256(convert_to(public.convite_normalizar(p_codigo), 'UTF8'))
       and usado_em is null and vence_em > now());
$function$;
revoke all on function public.dono_convite_valido(text) from public, anon, authenticated;
grant execute on function public.dono_convite_valido(text) to service_role;

-- Conta já logada (aal2) cola o código de um estabelecimento: gerente de outro, gerente removido ou conta
-- de escritório (pode ser gerente também). Usa o nome que já tem como gerente; sem nenhum, p_nome.
-- Revisão final (t-dono): antes recusava quem nunca foi gerente, e a página não tinha caminho para essas contas.
create or replace function public.dono_aceitar_convite(p_codigo text, p_nome text default null)
returns text
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_nome text;
begin
  if auth.uid() is null or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'sem permissao';
  end if;
  perform public._dono_conta_livre(auth.uid());
  select a.nome into v_nome from public.dono_acessos a where a.auth_uid = auth.uid()
   order by a.ativo desc, a.criado_em desc limit 1;
  if v_nome is null then
    v_nome := regexp_replace(trim(coalesce(p_nome, '')), '\s+', ' ', 'g');
    if char_length(v_nome) < 2 or char_length(v_nome) > 60 then
      raise exception 'NOME_INVALIDO: o nome precisa ter de 2 a 60 caracteres';
    end if;
  end if;
  return public._dono_consumir(p_codigo, auth.uid(), v_nome);
end;
$function$;
revoke all on function public.dono_aceitar_convite(text, text) from public, anon;
grant execute on function public.dono_aceitar_convite(text, text) to authenticated;

commit;

-- =====================================================================
-- ROLLBACK (manual; antes, tire a página /dono/ e apague a Edge Function "dono")
-- =====================================================================
-- drop function if exists public.dono_aceitar_convite(text, text);
-- drop function if exists public.dono_convite_valido(text);
-- drop function if exists public.dono_cadastrar(uuid, text, text);
-- drop function if exists public.dono_virada_definir(text, int);
-- drop function if exists public.dono_acesso_remover(text, uuid);
-- drop function if exists public.dono_acessos_listar(text);
-- drop function if exists public.dono_convite_gerar(text);
-- drop function if exists public.dono_eu();
-- drop function if exists public._dono_consumir(text, uuid, text);
-- drop function if exists public._dono_conta_livre(uuid);
-- drop function if exists public._dono_virada(text);
-- drop function if exists public._dono_so_dono(text);
-- drop function if exists public._dono_pode(text);
-- drop table if exists public.dono_config;
-- drop table if exists public.dono_convites;
-- drop table if exists public.dono_acessos;
