-- =====================================================================
-- 20261226000000 — painel da equipe Commandah e plano visível (05/12/2026)
-- =====================================================================
-- Assistente de implantação (spec docs/superpowers/specs/2026-12-05-assistente-implantacao-design.md):
--   * equipe_commandah: quem pode ver todos os clientes e gerar convite (hoje só a conta do dono).
--   * clientes_contato: responsável, telefone e observações de cada cliente (a equipe edita).
--   * RPCs da equipe conferem auth.uid() na equipe E a verificação em duas etapas (aal2 no token).
--     Assinatura só se vê aqui (dono: "só ver por enquanto").
--   * meu_plano(): o estabelecimento lê o próprio plano (assinaturas não é legível pelo navegador).
-- =====================================================================
begin;

create table if not exists public.equipe_commandah (
  user_id   uuid primary key references auth.users(id) on delete cascade,
  criado_em timestamptz not null default now()
);
alter table public.equipe_commandah enable row level security;
revoke all on public.equipe_commandah from public, anon, authenticated;

create table if not exists public.clientes_contato (
  tenant_id     text primary key references public.tenant_owners(tenant_id) on delete cascade,
  responsavel   text check (char_length(responsavel) <= 120),
  telefone      text check (char_length(telefone) <= 40),
  obs           text check (char_length(obs) <= 2000),
  atualizado_em timestamptz not null default now()
);
alter table public.clientes_contato enable row level security;
revoke all on public.clientes_contato from public, anon, authenticated;

-- Conta do dono do Commandah (dona do Clube Olímpico).
insert into public.equipe_commandah (user_id)
select user_id from public.tenant_owners where tenant_id = 'clube-olimpico-maringa-y8mt'
on conflict do nothing;

create or replace function public.sou_equipe()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.equipe_commandah where user_id = auth.uid())
     and coalesce(auth.jwt()->>'aal', '') = 'aal2';
$$;

create or replace function public.exigir_equipe()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sou_equipe() then raise exception 'só a equipe Commandah' using errcode = '42501'; end if;
end;
$$;

create or replace function public.convite_gerar(p_plano text, p_obs text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  alfabeto constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  b bytea; cod text; i int;
begin
  perform public.exigir_equipe();
  if p_plano is null or p_plano not in ('balcao', 'salao', 'clube') then raise exception 'plano inválido'; end if;
  if char_length(coalesce(p_obs, '')) > 120 then raise exception 'nome do cliente muito longo'; end if;
  loop
    b := uuid_send(gen_random_uuid());
    cod := '';
    foreach i in array array[0,1,2,3,4,5,7,9,10,11,12,13] loop
      cod := cod || substr(alfabeto, (get_byte(b, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.convites where codigo_hash = sha256(convert_to(cod, 'UTF8')));
  end loop;
  insert into public.convites (codigo_hash, codigo_final, plano, obs, vence_em)
  values (sha256(convert_to(cod, 'UTF8')), right(cod, 4), p_plano, nullif(trim(coalesce(p_obs, '')), ''), now() + interval '30 days');
  return substr(cod, 1, 4) || '-' || substr(cod, 5, 4) || '-' || substr(cod, 9, 4);
end;
$$;

create or replace function public.convites_recentes()
returns table (final text, plano text, obs text, criado_em timestamptz, vence_em timestamptz,
               usado_em timestamptz, tenant_id text, cancelado_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_equipe();
  return query select c.codigo_final, c.plano, c.obs, c.criado_em, c.vence_em, c.usado_em, c.tenant_id, c.cancelado_em
    from public.convites c order by c.criado_em desc limit 50;
end;
$$;

create or replace function public.painel_clientes()
returns table (tenant_id text, nome text, plano text, situacao text, vence_em date, entrada timestamptz,
               ultimo_uso timestamptz, vendas_30d bigint, implantacao jsonb, atendimento jsonb, primeiros_passos jsonb,
               responsavel text, telefone text, obs text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_equipe();
  return query
    select t.tenant_id,
           coalesce(nullif(trim(s.value->>'clubName'), ''), t.business_name, t.tenant_id),
           a.plano, a.situacao, a.vence_em, t.created_at,
           (select max(v.updated_at) from public.sales v where v.tenant_id = t.tenant_id),
           (select count(*) from public.sales v where v.tenant_id = t.tenant_id and v.deleted_at is null
              and v.updated_at > now() - interval '30 days'),
           s.value->'implantacao', s.value->'atendimento', s.value->'primeirosPassos',
           k.responsavel, k.telefone, k.obs
      from public.tenant_owners t
      left join public.assinaturas a on a.tenant_id = t.tenant_id
      left join public.app_data s on s.tenant_id = t.tenant_id and s.key = 'cantina2:settings'
      left join public.clientes_contato k on k.tenant_id = t.tenant_id
     order by t.created_at;
end;
$$;

create or replace function public.painel_salvar_contato(p_tenant text, p_responsavel text, p_telefone text, p_obs text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.exigir_equipe();
  insert into public.clientes_contato (tenant_id, responsavel, telefone, obs, atualizado_em)
  values (p_tenant, nullif(trim(p_responsavel), ''), nullif(trim(p_telefone), ''), nullif(trim(p_obs), ''), now())
  on conflict (tenant_id) do update
    set responsavel = excluded.responsavel, telefone = excluded.telefone, obs = excluded.obs, atualizado_em = now();
end;
$$;

create or replace function public.meu_plano()
returns text language sql stable security definer set search_path = '' as $$
  select a.plano from public.assinaturas a where a.tenant_id = public.current_tenant_id();
$$;

revoke all on function public.sou_equipe(), public.exigir_equipe(), public.convite_gerar(text, text),
  public.convites_recentes(), public.painel_clientes(), public.painel_salvar_contato(text, text, text, text),
  public.meu_plano() from public, anon;
revoke all on function public.exigir_equipe() from authenticated;
grant execute on function public.sou_equipe(), public.convite_gerar(text, text), public.convites_recentes(),
  public.painel_clientes(), public.painel_salvar_contato(text, text, text, text), public.meu_plano() to authenticated;

commit;
