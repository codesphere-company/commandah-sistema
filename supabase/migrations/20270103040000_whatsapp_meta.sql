-- WhatsApp oficial (API da Meta), tarefa 1 (t-wameta, 09/12/2026): motor, janela de 24 h, custo e segredos.
-- Desenho: docs/superpowers/specs/2026-12-09-whatsapp-oficial-design.md.
--
-- whatsapp_instancias ganha o motor (evolution = como hoje; meta = API oficial) e os dados do número da Meta.
-- whatsapp_conversas.ultima_entrada_em: última mensagem RECEBIDA do cliente; a janela de 24 h do WhatsApp conta dela.
--   whatsapp_registrar_mensagem passa a gravá-la quando p_direcao = 'entrada' (resto do corpo igual a 20261126000000).
-- whatsapp_cobrancas_meta: cada mensagem paga (modelo) enviada, com o preço estimado na hora do envio.
-- whatsapp_custo_dia: valor real do dia conferido na Meta; substitui a soma estimada daquele dia.
-- whatsapp_precos: preço por categoria (o sistema lê daqui, não do código).
-- Segredos (token, app secret, verify) ficam no Vault, nunca em tabela comum. Só a service role lê/grava.
--
-- ROLLBACK (manual):
--   drop function if exists public.whatsapp_custo_mes(text), public.whatsapp_meta_salvar(text, text, text, text, text, text, text, text),
--     public.whatsapp_meta_ler(text);
--   drop table if exists public.whatsapp_cobrancas_meta, public.whatsapp_custo_dia, public.whatsapp_precos;
--   alter table public.whatsapp_conversas drop column if exists ultima_entrada_em;
--   alter table public.whatsapp_instancias drop column if exists motor, drop column if exists meta_waba_id,
--     drop column if exists meta_phone_id, drop column if exists meta_numero_exibido, drop column if exists meta_nome_exibido,
--     drop column if exists meta_qualidade, drop column if exists meta_limite_diario, drop column if exists meta_app,
--     drop column if exists limite_mes, drop column if exists destravado_ate;
--   -- whatsapp_registrar_mensagem: recriar com o corpo de 20261126000000_whatsapp_conversas.sql (sem ultima_entrada_em).
--   -- segredos: delete from vault.secrets where name like 'whatsapp\_meta\_%';

-- ---------------------------------------------------------------------
-- Instância: motor e dados do número da Meta
-- ---------------------------------------------------------------------
alter table public.whatsapp_instancias
  add column if not exists motor text not null default 'evolution',
  add column if not exists meta_waba_id text,
  add column if not exists meta_phone_id text,
  add column if not exists meta_numero_exibido text,
  add column if not exists meta_nome_exibido text,
  add column if not exists meta_qualidade text,
  add column if not exists meta_limite_diario text,
  add column if not exists meta_app text,
  add column if not exists limite_mes numeric(10,2) default 100,
  add column if not exists destravado_ate date;

alter table public.whatsapp_instancias drop constraint if exists whatsapp_instancias_motor_check;
alter table public.whatsapp_instancias add constraint whatsapp_instancias_motor_check check (motor in ('evolution', 'meta'));
alter table public.whatsapp_instancias drop constraint if exists whatsapp_instancias_meta_app_check;
alter table public.whatsapp_instancias add constraint whatsapp_instancias_meta_app_check check (meta_app in ('proprio', 'commandah'));

alter table public.whatsapp_conversas add column if not exists ultima_entrada_em timestamptz;

-- ---------------------------------------------------------------------
-- Preços por categoria
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_precos (
  categoria text primary key,
  preco     numeric(10,4) not null,
  desde     date not null
);
insert into public.whatsapp_precos (categoria, preco, desde) values
  ('utility', 0.0350, date '2026-12-09'),
  ('authentication', 0.0350, date '2026-12-09')
on conflict (categoria) do nothing;

alter table public.whatsapp_precos enable row level security;
revoke all on public.whatsapp_precos from public, anon, authenticated;
grant select on public.whatsapp_precos to authenticated;
grant select, insert, update, delete on public.whatsapp_precos to service_role;
drop policy if exists whatsapp_precos_ler on public.whatsapp_precos;
create policy whatsapp_precos_ler on public.whatsapp_precos for select to authenticated using (true);

-- ---------------------------------------------------------------------
-- Cobranças (mensagens pagas) e custo conferido por dia
-- ---------------------------------------------------------------------
create table if not exists public.whatsapp_cobrancas_meta (
  id        bigint generated always as identity primary key,
  tenant_id text not null references public.tenant_owners(tenant_id) on delete cascade,
  wamid     text,
  jid       text,
  modelo    text not null,
  categoria text not null check (categoria in ('utility', 'authentication')),
  preco     numeric(10,4) not null,
  criada_em timestamptz not null default now(),
  constraint whatsapp_cobrancas_meta_wamid_unico unique (tenant_id, wamid)
);
create index if not exists idx_whatsapp_cobrancas_meta_mes on public.whatsapp_cobrancas_meta (tenant_id, criada_em);

create table if not exists public.whatsapp_custo_dia (
  tenant_id  text not null references public.tenant_owners(tenant_id) on delete cascade,
  dia        date not null,
  valor_real numeric(10,2),
  constraint whatsapp_custo_dia_pkey primary key (tenant_id, dia)
);

alter table public.whatsapp_cobrancas_meta enable row level security;
alter table public.whatsapp_custo_dia enable row level security;
revoke all on public.whatsapp_cobrancas_meta from public, anon, authenticated;
revoke all on public.whatsapp_custo_dia from public, anon, authenticated;
grant select on public.whatsapp_cobrancas_meta to authenticated;
grant select on public.whatsapp_custo_dia to authenticated;
grant select, insert, update, delete on public.whatsapp_cobrancas_meta to service_role;
grant select, insert, update, delete on public.whatsapp_custo_dia to service_role;

drop policy if exists whatsapp_cobrancas_meta_ler on public.whatsapp_cobrancas_meta;
create policy whatsapp_cobrancas_meta_ler on public.whatsapp_cobrancas_meta
  for select to authenticated
  using (tenant_id = (select public.current_tenant_id()) and (select public.is_admin_like()));

drop policy if exists whatsapp_custo_dia_ler on public.whatsapp_custo_dia;
create policy whatsapp_custo_dia_ler on public.whatsapp_custo_dia
  for select to authenticated
  using (tenant_id = (select public.current_tenant_id()) and (select public.is_admin_like()));

-- ---------------------------------------------------------------------
-- whatsapp_registrar_mensagem: igual a 20261126000000, mais ultima_entrada_em nas entradas
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_registrar_mensagem(
  p_tenant text, p_jid text, p_telefone text, p_nome text, p_evo_id text, p_direcao text, p_tipo text,
  p_texto text, p_arquivo text, p_mime text, p_enviada_por text, p_criada_em timestamptz)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_quando timestamptz := coalesce(p_criada_em, now());
  v_chave text := public.whatsapp_chave_telefone(p_telefone);
  v_member text;
  v_resumo text := coalesce(nullif(p_texto, ''),
                     case p_tipo when 'imagem' then 'Foto' when 'documento' then coalesce(p_arquivo, 'Documento')
                                 when 'audio' then 'Áudio' else 'Mensagem' end);
begin
  insert into public.whatsapp_mensagens (tenant_id, jid, evo_id, direcao, tipo, texto, arquivo_nome, mime, enviada_por, situacao, criada_em)
  values (p_tenant, p_jid, p_evo_id, p_direcao, coalesce(p_tipo, 'texto'), p_texto, p_arquivo, p_mime, p_enviada_por,
          case when p_direcao = 'saida' then 'enviada' end, v_quando)
  on conflict (tenant_id, evo_id) do nothing
  returning id into v_id;
  if v_id is null then
    return false; -- repetida: a Evolution reenviou o webhook
  end if;

  insert into public.whatsapp_conversas (tenant_id, jid, telefone, nome_contato, nao_lidas, ultima_texto, ultima_em, ultima_direcao, ultima_entrada_em)
  values (p_tenant, p_jid, p_telefone, case when p_direcao = 'entrada' then nullif(p_nome, '') end,
          case when p_direcao = 'entrada' then 1 else 0 end, v_resumo, v_quando, p_direcao,
          case when p_direcao = 'entrada' then v_quando end)
  on conflict (tenant_id, jid) do update set
    telefone       = coalesce(excluded.telefone, whatsapp_conversas.telefone),
    nome_contato   = coalesce(excluded.nome_contato, whatsapp_conversas.nome_contato),
    -- Respondeu (pelo Commandah ou pelo celular da lanchonete) = leu, como no próprio WhatsApp.
    -- Saída atrasada (mais antiga que a última mensagem) não zera.
    nao_lidas      = case when p_direcao = 'saida'
                           and (whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em)
                          then 0 else whatsapp_conversas.nao_lidas + excluded.nao_lidas end,
    ultima_texto   = case when whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em
                          then excluded.ultima_texto else whatsapp_conversas.ultima_texto end,
    ultima_direcao = case when whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em
                          then excluded.ultima_direcao else whatsapp_conversas.ultima_direcao end,
    ultima_em      = greatest(whatsapp_conversas.ultima_em, v_quando),
    -- t-wameta: a janela de 24 h conta da última ENTRADA (saída não mexe; entrada atrasada não recua).
    ultima_entrada_em = greatest(whatsapp_conversas.ultima_entrada_em, excluded.ultima_entrada_em);

  -- Liga ao cliente pelo telefone só se ainda não está ligado e houver exatamente um cliente ativo igual.
  if v_chave is not null and exists (select 1 from public.whatsapp_conversas
                                      where tenant_id = p_tenant and jid = p_jid and member_id is null) then
    select min(m.id) into v_member
      from public.members m
     where m.tenant_id = p_tenant and m.active and not m.archived and m.anonymized_at is null
       and public.whatsapp_chave_telefone(m.phone) = v_chave
    having count(*) = 1;
    if v_member is not null then
      update public.whatsapp_conversas set member_id = v_member where tenant_id = p_tenant and jid = p_jid;
    end if;
  end if;
  return true;
end;
$$;

revoke all on function public.whatsapp_registrar_mensagem(text, text, text, text, text, text, text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.whatsapp_registrar_mensagem(text, text, text, text, text, text, text, text, text, text, text, timestamptz) to service_role;

-- ---------------------------------------------------------------------
-- Segredos da Meta no Vault (3 por estabelecimento). Só a service role chama.
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_meta_ler(p_tenant text)
returns table (waba text, phone text, token text, app_secret text, verify text)
language sql
stable
security definer
set search_path = ''
as $$
  select i.meta_waba_id, i.meta_phone_id,
         (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'whatsapp_meta_token:' || p_tenant),
         (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'whatsapp_meta_app_secret:' || p_tenant),
         (select s.decrypted_secret from vault.decrypted_secrets s where s.name = 'whatsapp_meta_verify:' || p_tenant)
    from public.whatsapp_instancias i
   where i.tenant_id = p_tenant
     and exists (select 1 from vault.decrypted_secrets s where s.name = 'whatsapp_meta_token:' || p_tenant);
$$;

create or replace function public.whatsapp_meta_salvar(
  p_tenant text, p_waba text, p_phone text, p_token text, p_app_secret text, p_verify text, p_numero text, p_nome text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- t-wameta (revisão final D1): segredo colado do painel da Meta vem com espaço/quebra de linha nas pontas: grava limpo.
  v_ws constant text := chr(32) || chr(9) || chr(13) || chr(10);
  v_par text[][] := array[array['whatsapp_meta_token:' || p_tenant, btrim(p_token, v_ws), 'Token da API da Meta (WhatsApp) de ' || p_tenant],
                          array['whatsapp_meta_app_secret:' || p_tenant, btrim(p_app_secret, v_ws), 'App secret da Meta (WhatsApp) de ' || p_tenant],
                          array['whatsapp_meta_verify:' || p_tenant, btrim(p_verify, v_ws), 'Token de verificação do webhook da Meta de ' || p_tenant]];
  v_i int;
  v_id uuid;
  v_era_meta boolean;
begin
  if not exists (select 1 from public.tenant_owners where tenant_id = p_tenant) then
    raise exception 'estabelecimento inexistente';
  end if;
  if coalesce(btrim(p_token, v_ws), '') = '' or coalesce(btrim(p_app_secret, v_ws), '') = '' or coalesce(btrim(p_verify, v_ws), '') = ''
     or coalesce(btrim(p_waba), '') = '' or coalesce(btrim(p_phone), '') = '' then
    raise exception 'dados da Meta incompletos';
  end if;

  select i.motor = 'meta' into v_era_meta from public.whatsapp_instancias i where i.tenant_id = p_tenant;

  for v_i in 1 .. 3 loop
    select s.id into v_id from vault.secrets s where s.name = v_par[v_i][1];
    if v_id is null then
      perform vault.create_secret(v_par[v_i][2], v_par[v_i][1], v_par[v_i][3]);
    else
      perform vault.update_secret(v_id, v_par[v_i][2]);
    end if;
  end loop;

  insert into public.whatsapp_instancias (tenant_id, webhook_segredo, motor, meta_app, meta_waba_id, meta_phone_id, meta_numero_exibido, meta_nome_exibido)
  values (p_tenant, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
          'meta', 'proprio', btrim(p_waba), btrim(p_phone), p_numero, p_nome)
  on conflict (tenant_id) do update
    set motor = 'meta', meta_app = 'proprio', meta_waba_id = excluded.meta_waba_id, meta_phone_id = excluded.meta_phone_id,
        meta_numero_exibido = excluded.meta_numero_exibido, meta_nome_exibido = excluded.meta_nome_exibido,
        atualizado_em = now();

  -- t-wameta (revisão final I3): na virada (vinha da Evolution ou é novo), a última entrada gravada pela Evolution não abre a
  -- janela da Meta (a Meta conta a janela só do que chegou pela API oficial). Sem isso a lista ficava verde, o texto livre voltava
  -- 131047 e o modelo saía com preço 0. Salvar de novo já no motor Meta (troca de token) não mexe na janela.
  if not coalesce(v_era_meta, false) then
    update public.whatsapp_conversas set ultima_entrada_em = null where tenant_id = p_tenant and ultima_entrada_em is not null;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Custo do mês corrente (fuso America/Sao_Paulo)
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_custo_mes(p_tenant text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz      constant text := 'America/Sao_Paulo';
  v_hoje    date := (now() at time zone v_tz)::date;
  v_ini     date := date_trunc('month', now() at time zone v_tz)::date;
  v_fim     date := (date_trunc('month', now() at time zone v_tz) + interval '1 month')::date;
  v_limite  numeric;
  v_destr   date;
  v_real    numeric;
  v_est     numeric;
  v_gasto   numeric;
  v_pagos   int;
  v_gratis  int;
  v_top     text;
  v_destravado boolean;
begin
  select i.limite_mes, i.destravado_ate into v_limite, v_destr from public.whatsapp_instancias i where i.tenant_id = p_tenant;

  -- Dias conferidos na Meta valem o valor real; os outros, a soma do preço estimado de cada envio.
  select coalesce(sum(d.valor_real), 0) into v_real
    from public.whatsapp_custo_dia d
   where d.tenant_id = p_tenant and d.dia >= v_ini and d.dia < v_fim and d.valor_real is not null;
  select coalesce(sum(c.preco), 0) into v_est
    from public.whatsapp_cobrancas_meta c
   where c.tenant_id = p_tenant
     and (c.criada_em at time zone v_tz)::date >= v_ini and (c.criada_em at time zone v_tz)::date < v_fim
     and not exists (select 1 from public.whatsapp_custo_dia d
                      where d.tenant_id = c.tenant_id and d.dia = (c.criada_em at time zone v_tz)::date and d.valor_real is not null);
  v_gasto := v_real + v_est;

  -- Revisão final (minor): pagas = só as que custaram (modelo com preço 0, de antes da trava, não conta).
  select count(*)::int into v_pagos
    from public.whatsapp_cobrancas_meta c
   where c.tenant_id = p_tenant and c.preco > 0
     and (c.criada_em at time zone v_tz)::date >= v_ini and (c.criada_em at time zone v_tz)::date < v_fim;

  -- "Mais caro do mês" = o modelo que mais gastou (soma do preço), não o mais mandado.
  select c.modelo into v_top
    from public.whatsapp_cobrancas_meta c
   where c.tenant_id = p_tenant and c.preco > 0
     and (c.criada_em at time zone v_tz)::date >= v_ini and (c.criada_em at time zone v_tz)::date < v_fim
   group by c.modelo order by sum(c.preco) desc, c.modelo limit 1;

  -- Grátis: saídas do mês dadas com a janela aberta, isto é, com uma ENTRADA do mesmo contato nas 24 h anteriores (exato, por mensagem).
  select count(*)::int into v_gratis
    from public.whatsapp_mensagens m
   where m.tenant_id = p_tenant and m.direcao = 'saida'
     and (m.criada_em at time zone v_tz)::date >= v_ini and (m.criada_em at time zone v_tz)::date < v_fim
     and exists (select 1 from public.whatsapp_mensagens e
                  where e.tenant_id = m.tenant_id and e.jid = m.jid and e.direcao = 'entrada'
                    and e.criada_em between m.criada_em - interval '24 hours' and m.criada_em);

  v_destravado := v_destr is not null and v_destr >= v_hoje;
  return jsonb_build_object(
    'gasto', v_gasto,
    'pagos', v_pagos,
    'gratis', v_gratis,
    'top_modelo', v_top,
    'limite', v_limite,
    'destravado', v_destravado,
    'travado', v_limite is not null and v_gasto >= v_limite and not v_destravado,
    'perto', v_limite is not null and v_gasto >= 0.8 * v_limite);
end;
$$;

revoke all on function public.whatsapp_meta_ler(text) from public, anon, authenticated;
revoke all on function public.whatsapp_meta_salvar(text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.whatsapp_custo_mes(text) from public, anon, authenticated;
grant execute on function public.whatsapp_meta_ler(text) to service_role;
grant execute on function public.whatsapp_meta_salvar(text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.whatsapp_custo_mes(text) to service_role;
