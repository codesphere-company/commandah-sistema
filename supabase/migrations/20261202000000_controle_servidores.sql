-- Centro de controle da plataforma, etapa 4 (28/11/2026): uso dos servidores. Desenho aprovado:
-- docs/superpowers/specs/2026-11-28-centro-controle-etapa4-design.md; plano docs/superpowers/plans/2026-11-28-centro-controle-etapa4.md.
--
-- Supabase lido por SQL (banco, arquivos, usuários ativos no mês, conexões) contra os limites do plano em
-- plataforma_limites. Egress fica fora (sem API; a tela leva à página de uso do Supabase). A VPS do WhatsApp manda o
-- próprio uso a cada 5 min (infra/coletor/coletor.sh) por vps_sinal(), com o segredo do vault 'vps_segredo'. Uma foto
-- por dia vai para plataforma_uso_diario (histórico). Só o operador da plataforma lê (controle_servidores).

create table if not exists public.plataforma_limites (
  recurso text primary key,
  limite numeric not null,
  unidade text not null default ''
);
insert into public.plataforma_limites (recurso, limite, unidade) values
  ('banco', 8589934592, 'bytes'),       -- Pro: 8 GB de disco por projeto
  ('arquivos', 107374182400, 'bytes'),  -- Pro: 100 GB de Storage
  ('mau', 100000, 'usuarios')           -- Pro: 100 mil usuários ativos por mês
on conflict (recurso) do nothing;

create table if not exists public.plataforma_vps (
  id smallint primary key default 1 check (id = 1),
  cpu numeric not null default 0,
  mem_usada_mb numeric not null default 0, mem_total_mb numeric not null default 0,
  disco_usado_gb numeric not null default 0, disco_total_gb numeric not null default 0,
  servicos jsonb not null default '[]'::jsonb,
  visto_em timestamptz not null default now()
);

create table if not exists public.plataforma_uso_diario (
  dia date not null,
  recurso text not null,
  valor numeric not null,
  primary key (dia, recurso)
);

alter table public.plataforma_limites enable row level security;
alter table public.plataforma_vps enable row level security;
alter table public.plataforma_uso_diario enable row level security;
revoke all on public.plataforma_limites, public.plataforma_vps, public.plataforma_uso_diario from anon, authenticated;

-- ---------- Sinal da VPS ----------
-- Chamado pelo coletor com a chave anon. Vault sem 'vps_segredo' ou segredo diferente: recusa sem detalhe.
create or replace function public.vps_sinal(p_segredo text, p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_seg text := (select decrypted_secret from vault.decrypted_secrets where name = 'vps_segredo' limit 1);
  v_serv jsonb;
  lim numeric;
begin
  if v_seg is null or v_seg = '' or p_segredo is null or p_segredo <> v_seg then raise exception 'recusado'; end if;
  if jsonb_typeof(p) <> 'object' then raise exception 'recusado'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('nome', left(coalesce(s->>'nome', ''), 40), 'ok', coalesce(s->>'ok', '') = 'true') order by i), '[]'::jsonb)
    into v_serv
    from jsonb_array_elements(case when jsonb_typeof(p->'servicos') = 'array' then p->'servicos' else '[]'::jsonb end) with ordinality as e(s, i)
   where i <= 10 and jsonb_typeof(s) = 'object';
  insert into public.plataforma_vps as v (id, cpu, mem_usada_mb, mem_total_mb, disco_usado_gb, disco_total_gb, servicos, visto_em)
  values (1,
    least(greatest(public.controle_num(p->>'cpu'), 0), 1000),
    least(greatest(public.controle_num(p->>'memUsadaMb'), 0), 10000000), least(greatest(public.controle_num(p->>'memTotalMb'), 0), 10000000),
    least(greatest(public.controle_num(p->>'discoUsadoGb'), 0), 1000000), least(greatest(public.controle_num(p->>'discoTotalGb'), 0), 1000000),
    v_serv, now())
  on conflict (id) do update set cpu = excluded.cpu, mem_usada_mb = excluded.mem_usada_mb, mem_total_mb = excluded.mem_total_mb,
    disco_usado_gb = excluded.disco_usado_gb, disco_total_gb = excluded.disco_total_gb, servicos = excluded.servicos, visto_em = now();
  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.vps_sinal(text, jsonb) from public;
grant execute on function public.vps_sinal(text, jsonb) to anon, authenticated;

-- ---------- Números do Supabase ----------
create or replace function public.plataforma_uso_agora()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_arquivos numeric := 0;
begin
  -- Storage existe no Supabase; no banco local da bancada não: arquivos = 0.
  if to_regclass('storage.objects') is not null then
    execute $q$select coalesce(sum(public.controle_num(metadata->>'size')), 0) from storage.objects$q$ into v_arquivos;
  end if;
  return jsonb_build_object(
    'banco', pg_database_size(current_database()),
    'arquivos', v_arquivos,
    'mau', (select count(*) from auth.users where last_sign_in_at >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),
    'conexoes', (select count(*) from pg_stat_activity),
    'maxConexoes', current_setting('max_connections')::int);
end;
$function$;
revoke all on function public.plataforma_uso_agora() from public, anon, authenticated;

-- Foto do dia (pg_cron diário; rodar duas vezes no mesmo dia só atualiza).
create or replace function public.plataforma_uso_foto()
returns void language plpgsql security definer set search_path to '' as $function$
declare
  u jsonb := public.plataforma_uso_agora();
  v public.plataforma_vps;
  d date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into v from public.plataforma_vps where id = 1 and visto_em > now() - interval '1 day';
  insert into public.plataforma_uso_diario (dia, recurso, valor)
  select d, x.recurso, x.valor from (values
      ('banco', (u->>'banco')::numeric), ('arquivos', (u->>'arquivos')::numeric), ('mau', (u->>'mau')::numeric),
      ('vps_disco', v.disco_usado_gb), ('vps_mem', v.mem_usada_mb)) x(recurso, valor)
   where x.valor is not null
  on conflict (dia, recurso) do update set valor = excluded.valor;
end;
$function$;
revoke all on function public.plataforma_uso_foto() from public, anon, authenticated;

-- ---------- Leitura do painel ----------
create or replace function public.controle_servidores()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  u jsonb;
  d date := (now() at time zone 'America/Sao_Paulo')::date;
  v_vps jsonb;
  v_hist jsonb;
begin
  if not public.eh_operador_plataforma() then raise exception 'sem permissao'; end if;
  u := public.plataforma_uso_agora();
  select jsonb_build_object('cpu', cpu, 'memUsadaMb', mem_usada_mb, 'memTotalMb', mem_total_mb, 'discoUsadoGb', disco_usado_gb,
           'discoTotalGb', disco_total_gb, 'servicos', servicos, 'vistoEm', visto_em)
    into v_vps from public.plataforma_vps where id = 1;
  -- Crescimento: valor de agora menos a foto mais próxima de 7 e 30 dias atrás (até 3 dias de folga; sem foto = null).
  select jsonb_object_agg(r.recurso, jsonb_build_object(
           'd7', (select r.agora - h.valor from public.plataforma_uso_diario h where h.recurso = r.recurso and h.dia between d - 10 and d - 7 order by h.dia desc limit 1),
           'd30', (select r.agora - h.valor from public.plataforma_uso_diario h where h.recurso = r.recurso and h.dia between d - 33 and d - 30 order by h.dia desc limit 1)))
    into v_hist
    from (values ('banco', (u->>'banco')::numeric), ('arquivos', (u->>'arquivos')::numeric), ('mau', (u->>'mau')::numeric),
                 ('vps_disco', (v_vps->>'discoUsadoGb')::numeric), ('vps_mem', (v_vps->>'memUsadaMb')::numeric)) r(recurso, agora);
  return jsonb_build_object(
    'agora', now(),
    'supabase', u || jsonb_build_object('limites', (select jsonb_object_agg(recurso, limite) from public.plataforma_limites)),
    'vps', v_vps,
    'historico', coalesce(v_hist, '{}'::jsonb));
end;
$function$;
revoke all on function public.controle_servidores() from public, anon;
grant execute on function public.controle_servidores() to authenticated;

-- Retenção: fotos com mais de 90 dias saem na limpeza diária (mesma função da etapa 1).
create or replace function public.controle_limpar()
returns void language sql security definer set search_path to '' as $function$
  delete from public.controle_avisos where criado_em < now() - interval '30 days';
  delete from public.controle_incidentes where fechado_em < now() - interval '90 days';
  delete from public.aparelhos_sinal where visto_em < now() - interval '30 days';
  delete from public.quedas_conexao where inicio < now() - interval '90 days';
  delete from public.plataforma_uso_diario where dia < current_date - 90;
$function$;
revoke all on function public.controle_limpar() from public, anon, authenticated;

-- ---------- Agendamento (só onde há pg_cron; no banco local da bancada fica de fora) ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    execute $q$select cron.schedule('plataforma-uso-diario', '50 7 * * *', 'select public.plataforma_uso_foto()')$q$;
  else
    raise notice 'pg_cron indisponivel: foto diaria nao agendada (banco local)';
  end if;
end
$$;
