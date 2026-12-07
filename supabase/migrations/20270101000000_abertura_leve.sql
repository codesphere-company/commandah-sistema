-- 07/12/2026 — abertura leve (spec docs/superpowers/specs/2026-12-07-abertura-leve-design.md).
-- Cada aparelho guarda uma cópia dos sócios e do fiado e, na abertura, busca só o que mudou.
-- Para isso o "quando mudou" precisa ser confiável e vir do servidor (não do relógio do celular).
-- Revisão final: tudo numa transação (o backfill desliga as travas do fiado por instantes) e sem esperar lock
-- atrás de consulta longa (trava os lançamentos de todos os aparelhos enquanto espera).
begin;
set local lock_timeout = '5s';

-- 1. members.updated_at = hora do servidor em todo update ---------------------------------------------------
create or replace function public.trg_set_updated_at_now()
returns trigger
language plpgsql
set search_path to ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists trg_members_updated_at on public.members;
create trigger trg_members_updated_at before insert or update on public.members
  for each row execute function public.trg_set_updated_at_now();
-- Linhas gravadas antes com a hora de um aparelho adiantado não podem virar cursor no futuro.
update public.members set updated_at = now() where updated_at > now();

-- 2. member_debt_entries.updated_at (o estorno só muda reversed/reversed_at) --------------------------------
alter table public.member_debt_entries add column if not exists updated_at timestamptz;
-- Preenche uma vez sem disparar as travas e o recálculo da dívida (nada muda de valor).
alter table public.member_debt_entries disable trigger user;
update public.member_debt_entries
   set updated_at = least(greatest(created_at, coalesce(reversed_at, created_at), coalesce(at, created_at)), now())
 where updated_at is null;
alter table public.member_debt_entries enable trigger user;
alter table public.member_debt_entries alter column updated_at set default now();
update public.member_debt_entries set updated_at = now() where updated_at is null; -- created_at nulo (não deve haver)
alter table public.member_debt_entries alter column updated_at set not null;

drop trigger if exists trg_member_debt_entries_updated_at on public.member_debt_entries;
create trigger trg_member_debt_entries_updated_at before insert or update on public.member_debt_entries
  for each row execute function public.trg_set_updated_at_now();

create index if not exists idx_member_debt_entries_tenant_updated on public.member_debt_entries (tenant_id, updated_at);

-- 3. members_list com p_desde (só quem mudou depois) — corpo igual ao de 20261223000000 + o filtro ----------
drop function if exists public.members_list(text, boolean);
create or replace function public.members_list(p_id text default null, p_so_com_saldo boolean default false, p_desde timestamptz default null)
returns setof public.members
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
  v_inteiro boolean;
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin', 'caixa', 'garcom') then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  v_inteiro := public.lgpd_le_cadastro_inteiro();
  if v_inteiro then
    return query
      select m.* from public.members m
       where m.tenant_id = v_tenant
         and (p_id is null or m.id = p_id)
         and (not p_so_com_saldo or m.debt <> 0 or m.debt_release is not null)
         and (p_desde is null or m.updated_at > p_desde)
       order by m.id;
  else
    return query
      select r.*
        from public.members m
        cross join lateral jsonb_populate_record(null::public.members,
               jsonb_build_object('id', m.id, 'tenant_id', m.tenant_id, 'name', m.name, 'code', m.code,
                                  'kind', m.kind, 'debt', m.debt, 'credit_limit', m.credit_limit,
                                  'active', m.active, 'archived', m.archived, 'debt_release', m.debt_release,
                                  'anonymized_at', m.anonymized_at, 'created_at', m.created_at,
                                  'updated_at', m.updated_at,
                                  'tags', '[]'::jsonb, 'points_history', '[]'::jsonb, 'points', 0,
                                  'marketing_opt_in', false)) r
       where m.tenant_id = v_tenant
         and (p_id is null or m.id = p_id)
         and (not p_so_com_saldo or m.debt <> 0 or m.debt_release is not null)
         and (p_desde is null or m.updated_at > p_desde)
       order by m.id;
  end if;
end;
$function$;
revoke all on function public.members_list(text, boolean, timestamptz) from public, anon;
grant execute on function public.members_list(text, boolean, timestamptz) to authenticated;

-- 4. members_total: contagem para conferir a cópia (sócio apagado de vez = contagem diferente) -------------
create or replace function public.members_total()
returns bigint
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin', 'caixa', 'garcom') then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  return (select count(*) from public.members m where m.tenant_id = v_tenant);
end;
$function$;
revoke all on function public.members_total() from public, anon;
grant execute on function public.members_total() to authenticated;

-- 5. member_debt_entries_total: contagem dos lançamentos visíveis (RLS de quem chama, security invoker) -----
create or replace function public.member_debt_entries_total()
returns bigint
language sql
stable
set search_path to ''
as $function$
  select count(*) from public.member_debt_entries e where e.tenant_id = public.current_tenant_id();
$function$;
revoke all on function public.member_debt_entries_total() from public, anon;
grant execute on function public.member_debt_entries_total() to authenticated;

commit;
