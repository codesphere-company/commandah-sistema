-- =====================================================================
-- 20261218000000_recebimentos_fiado.sql — t-rec2, recebimentos etapa 2 (03/12/2026)
-- Pix do fiado: cobrar por link, página pública e desbloqueio sozinho. Desenho aprovado pelo dono em 03/12
-- (docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md §5.1, §11).
--
-- 1. cobrancas.exibir: o QR/link que a página pública mostra (não é segredo).
-- 2. pagamento_config: WhatsApp do administrador para avisos (só Conferir e devoluções, resposta 4 do dono).
-- 3. cobranca_mensagens: fila de mensagens (cliente e administrador). Quem entrega é a função whatsapp, pelo cron
--    cobranca-mensagens (a chave da Evolution só existe lá).
-- 4. Gatilho cobrancas_fiado_baixa: cobrança de fiado paga lança o pagamento em member_debt_entries
--    (id 'cob:<id>', uma vez só); o gatilho de saldo que já existe recalcula members.debt e o bloqueio sai pela
--    regra de sempre (memberBlockedByDebt). Valor diferente e pago depois de cancelar NÃO lançam: vão para
--    Conferir. Devolvida estorna o pagamento (reabre o valor).
-- 5. Gatilho cobrancas_aviso_admin: valor_diferente, pago_apos_encerrar e devolvida enfileiram aviso ao admin
--    (encerrar à mão é o próprio admin: sem aviso).
-- 6. RPCs da função cobranca (service_role): página pública por token, saldo do cliente lido no servidor,
--    fiados pagos por fora (para cancelar o link), fila de mensagens e configuração.
--
-- ROLLBACK (manual):
--   select cron.unschedule('cobranca-mensagens');
--   drop trigger if exists cobrancas_fiado_baixa on public.cobrancas;
--   drop trigger if exists cobrancas_aviso_admin on public.cobrancas;
--   drop function if exists public.cobrancas_fiado_baixa(), public.cobrancas_aviso_admin(), public.cobranca_reais(integer),
--     public.cobranca_publico_definir(uuid,text,jsonb), public.cobranca_publica(text), public.cobranca_fiado_saldo(text,text),
--     public.cobranca_fiado_pagas_por_fora(integer), public.cobranca_mensagens_pendentes(integer),
--     public.cobranca_mensagem_resultado(bigint,boolean,text), public.pagamento_config_definir(text,text,text);
--   drop table if exists public.cobranca_mensagens, public.pagamento_config;
--   alter table public.cobrancas drop column if exists exibir;
-- =====================================================================

alter table public.cobrancas add column if not exists exibir jsonb;

create table if not exists public.pagamento_config (
  tenant_id      text        primary key references public.tenant_owners (tenant_id) on delete cascade,
  aviso_fone     text        check (aviso_fone ~ '^[0-9]{10,13}$'),
  atualizado_em  timestamptz not null default now(),
  atualizado_por text
);
alter table public.pagamento_config enable row level security;
revoke all on public.pagamento_config from public, anon, authenticated;
grant all on public.pagamento_config to service_role;
grant select on public.pagamento_config to authenticated;
drop policy if exists pagamento_config_ler on public.pagamento_config;
create policy pagamento_config_ler on public.pagamento_config for select to authenticated
  using (tenant_id = (select public.current_tenant_id()));

create table if not exists public.cobranca_mensagens (
  id           bigint      generated always as identity primary key,
  tenant_id    text        not null references public.tenant_owners (tenant_id) on delete cascade,
  cobranca_id  uuid        references public.cobrancas (id) on delete set null,
  tipo         text        not null check (tipo in ('cliente','admin')),
  destino      text        not null check (destino ~ '^[0-9]{10,13}$'),
  texto        text        not null check (length(texto) between 1 and 1000),
  criada_em    timestamptz not null default now(),
  enviada_em   timestamptz,
  falha        text,
  tentativas   integer     not null default 0,
  -- Revisão final I3: espera entre tentativas (1, 5, 30 min); até 10 tentativas ou 24 h.
  proxima_em   timestamptz not null default now()
);
create index if not exists cobranca_mensagens_pendentes on public.cobranca_mensagens (proxima_em) where enviada_em is null and tentativas < 10;
alter table public.cobranca_mensagens enable row level security;
revoke all on public.cobranca_mensagens from public, anon, authenticated;
grant all on public.cobranca_mensagens to service_role;

-- R$ 1.234,56 (sem depender do locale do banco)
create or replace function public.cobranca_reais(p_centavos integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select 'R$ ' || replace(replace(replace(to_char(coalesce(p_centavos, 0) / 100.0, 'FM999,999,990.00'), ',', '#'), '.', ','), '#', '.');
$$;

-- Telefone em dígitos (10 a 13), ou null.
create or replace function public.cobranca_fone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when length(d) between 10 and 13 then d end from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) x;
$$;

-- ---------------------------------------------------------------------
-- Revisão final C1/I6: motivos novos de Conferir para o fiado.
--   pago_por_fora: o cliente pagou no caixa/Financeiro depois de o link ser criado e o Pix também entrou
--                  (§5.1: "se já estava paga, vai para Conferir"); não lança de novo no fiado.
--   sem_cliente:   o cliente da cobrança não existe mais; o dinheiro não some calado.
-- ---------------------------------------------------------------------
alter table public.cobrancas drop constraint if exists cobrancas_conferir_check;
alter table public.cobrancas add constraint cobrancas_conferir_check
  check (conferir in ('valor_diferente','pago_apos_encerrar','encerrada_a_mao','devolvida','pago_por_fora','sem_cliente'));

create or replace function public.cobrancas_fiado_conferir()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origem = 'fiado' and new.situacao = 'paga' and old.situacao in ('criada','aguardando','desconhecida')
     and new.conferir is null then
    if not exists (select 1 from public.members m where m.id = new.origem_id and m.tenant_id = new.tenant_id) then
      new.conferir := 'sem_cliente';
    elsif exists (select 1 from public.member_debt_entries e
                   where e.tenant_id = new.tenant_id and e.member_id = new.origem_id and e.type = 'payment'
                     and not e.reversed and e.id not like 'cob:%' and e.at > new.criada_em) then
      new.conferir := 'pago_por_fora';
    end if;
    if new.conferir is not null then new.conferido_em := null; new.conferido_por := null; end if;
  end if;
  return new;
end;
$$;
revoke all on function public.cobrancas_fiado_conferir() from public, anon, authenticated;
drop trigger if exists cobrancas_fiado_conferir on public.cobrancas;
create trigger cobrancas_fiado_conferir
  before update of situacao on public.cobrancas
  for each row execute function public.cobrancas_fiado_conferir();

-- ---------------------------------------------------------------------
-- Baixa no fiado
-- ---------------------------------------------------------------------
create or replace function public.cobrancas_fiado_baixa()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m public.members;
  v_fone text;
  v_lancou boolean := false;
begin
  if new.origem <> 'fiado' then return null; end if;

  -- Paga de verdade (vinda de aberta), sem pendência de conferência: lança uma vez só.
  -- Encerrada à mão como paga também lança: o administrador conferiu.
  if new.situacao = 'paga' and old.situacao in ('criada','aguardando','desconhecida')
     and (new.conferir is null or new.conferir = 'encerrada_a_mao') then
    select * into v_m from public.members where id = new.origem_id and tenant_id = new.tenant_id;
    if found then
      insert into public.member_debt_entries (id, tenant_id, member_id, type, value, reason, method, created_by, at)
      values ('cob:' || new.id, new.tenant_id, v_m.id, 'payment', new.valor_centavos / 100.0, 'Cobrança por link',
              'pix', 'Pix (link)', coalesce(new.pago_em, now()))
      on conflict (id) do nothing;
      get diagnostics v_lancou = row_count;
      v_fone := public.cobranca_fone(v_m.phone);
      if v_lancou and v_fone is not null then
        insert into public.cobranca_mensagens (tenant_id, cobranca_id, tipo, destino, texto)
        values (new.tenant_id, new.id, 'cliente', v_fone, 'Recebemos ' || public.cobranca_reais(new.valor_centavos) || '. Obrigado!');
      end if;
    end if;
  end if;

  -- Devolvida: estorna o pagamento lançado (o saldo volta).
  if new.situacao = 'devolvida' and old.situacao = 'paga' then
    update public.member_debt_entries
       set reversed = true, reversed_at = now(), reversed_by = 'Devolução (link)'
     where id = 'cob:' || new.id and tenant_id = new.tenant_id and not reversed;
  end if;
  return null;
end;
$$;
revoke all on function public.cobrancas_fiado_baixa() from public, anon, authenticated;
drop trigger if exists cobrancas_fiado_baixa on public.cobrancas;
create trigger cobrancas_fiado_baixa
  after update of situacao, conferir on public.cobrancas
  for each row execute function public.cobrancas_fiado_baixa();

-- ---------------------------------------------------------------------
-- Aviso ao administrador (só Conferir e devoluções)
-- ---------------------------------------------------------------------
create or replace function public.cobrancas_aviso_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fone text;
  v_clube text;
  v_origem text;
  v_motivo text;
begin
  if new.conferir is not distinct from old.conferir or new.conferir not in ('valor_diferente','pago_apos_encerrar','devolvida','pago_por_fora','sem_cliente') then
    return null;
  end if;
  select aviso_fone into v_fone from public.pagamento_config where tenant_id = new.tenant_id;
  if v_fone is null then return null; end if;
  select business_name into v_clube from public.tenant_owners where tenant_id = new.tenant_id;
  v_origem := case new.origem
    when 'fiado' then 'Fiado de ' || coalesce((select split_part(m.name, ' ', 1) from public.members m where m.id = new.origem_id and m.tenant_id = new.tenant_id), 'cliente')
    when 'venda' then 'Venda'
    else 'Cardápio' end;
  v_motivo := case new.conferir
    when 'valor_diferente' then 'paga com valor diferente (' || public.cobranca_reais(new.valor_pago_centavos) || ' de ' || public.cobranca_reais(new.valor_centavos) || ')'
    when 'pago_apos_encerrar' then 'paga depois de cancelada ou vencida (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || ')'
    when 'pago_por_fora' then 'paga também por fora (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || '): o cliente pagou duas vezes'
    when 'sem_cliente' then 'paga, mas o cliente não foi encontrado (' || public.cobranca_reais(coalesce(new.valor_pago_centavos, new.valor_centavos)) || ')'
    else 'devolvida (' || public.cobranca_reais(new.valor_centavos) || ')' end;
  insert into public.cobranca_mensagens (tenant_id, cobranca_id, tipo, destino, texto)
  values (new.tenant_id, new.id, 'admin', v_fone,
          'Commandah · ' || coalesce(v_clube, '') || ': cobrança ' || v_motivo || ' — ' || v_origem || '. Confira em Financeiro › Cobranças.');
  return null;
end;
$$;
revoke all on function public.cobrancas_aviso_admin() from public, anon, authenticated;
drop trigger if exists cobrancas_aviso_admin on public.cobrancas;
create trigger cobrancas_aviso_admin
  after update of conferir on public.cobrancas
  for each row execute function public.cobrancas_aviso_admin();

-- ---------------------------------------------------------------------
-- RPCs da função cobranca (service_role)
-- ---------------------------------------------------------------------
create or replace function public.cobranca_publico_definir(p_id uuid, p_token text, p_exibir jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v public.cobrancas;
begin
  if length(coalesce(p_token, '')) < 4 then raise exception 'TOKEN_INVALIDO'; end if;
  select * into v from public.cobrancas where id = p_id for update;
  if not found then raise exception 'COBRANCA_INEXISTENTE'; end if;
  if v.token_publico is not null and v.token_publico <> p_token then raise exception 'TOKEN_JA_DEFINIDO'; end if;
  update public.cobrancas set token_publico = p_token, exibir = p_exibir, atualizada_em = now() where id = p_id;
end;
$$;

-- O que a página pública pode ver: primeiro nome, valor, vencimento, situação e o QR enquanto aberta.
-- Aberta e vencida aparece como "expirada" (a verificação agendada grava depois).
create or replace function public.cobranca_publica(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when coalesce(p_token, '') = '' then null else (
    select jsonb_build_object(
      'id', c.id, 'tenant_id', c.tenant_id, 'origem', c.origem,
      'clube', o.business_name,
      'nome', case when c.origem = 'fiado' then (select split_part(m.name, ' ', 1) from public.members m where m.id = c.origem_id and m.tenant_id = c.tenant_id) end,
      'valor_centavos', c.valor_centavos,
      'situacao', case when c.situacao in ('criada','aguardando') and c.expira_em is not null and c.expira_em < now() then 'expirada' else c.situacao end,
      'expira_em', c.expira_em,
      'exibir', case when c.situacao in ('criada','aguardando') and (c.expira_em is null or c.expira_em >= now()) then c.exibir end)
    from public.cobrancas c join public.tenant_owners o on o.tenant_id = c.tenant_id
    where c.token_publico = p_token) end;
$$;

create or replace function public.cobranca_fiado_saldo(p_tenant text, p_member text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('nome', m.name, 'telefone', m.phone, 'debt', m.debt)
    from public.members m where m.tenant_id = p_tenant and m.id = p_member and not m.archived;
$$;

-- Fiado com link aberto em que o cliente pagou por fora (caixa, Financeiro) depois de o link ser criado:
-- a função cancela o link no fornecedor (§5.1). Pagamento 'cob:%' é o do próprio link.
create or replace function public.cobranca_fiado_pagas_por_fora(p_limite integer default 50)
returns setof public.cobrancas
language sql
stable
security definer
set search_path = ''
as $$
  select c.* from public.cobrancas c
   where c.origem = 'fiado' and c.situacao in ('criada','aguardando')
     and exists (select 1 from public.member_debt_entries e
                  where e.tenant_id = c.tenant_id and e.member_id = c.origem_id and e.type = 'payment'
                    and not e.reversed and e.id not like 'cob:%' and e.at > c.criada_em)
   order by c.criada_em
   limit greatest(1, least(coalesce(p_limite, 50), 200));
$$;

create or replace function public.cobranca_mensagens_pendentes(p_limite integer default 50)
returns setof public.cobranca_mensagens
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.cobranca_mensagens
   where enviada_em is null and tentativas < 10 and proxima_em <= now() and criada_em > now() - interval '24 hours'
   order by id limit greatest(1, least(coalesce(p_limite, 50), 200));
$$;

-- p_conta = false: falha que não é da mensagem (sem plano Pro, WhatsApp desconectado): não gasta tentativa,
-- espera 30 min e tenta de novo (até 24 h).
create or replace function public.cobranca_mensagem_resultado(p_id bigint, p_ok boolean, p_falha text, p_conta boolean default true)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.cobranca_mensagens
     set enviada_em = case when p_ok then now() else enviada_em end,
         falha = case when p_ok then null else left(coalesce(p_falha, 'falha'), 200) end,
         tentativas = tentativas + case when p_ok or not coalesce(p_conta, true) then 0 else 1 end,
         proxima_em = case when p_ok then proxima_em
                           when not coalesce(p_conta, true) then now() + interval '30 minutes'
                           when tentativas = 0 then now() + interval '1 minute'
                           when tentativas = 1 then now() + interval '5 minutes'
                           else now() + interval '30 minutes' end
   where id = p_id;
$$;

create or replace function public.pagamento_config_definir(p_tenant text, p_aviso_fone text, p_por text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v text := regexp_replace(coalesce(p_aviso_fone, ''), '\D', '', 'g');
begin
  if v = '' then v := null;
  elsif length(v) not between 10 and 13 then raise exception 'TELEFONE_INVALIDO';
  end if;
  insert into public.pagamento_config (tenant_id, aviso_fone, atualizado_em, atualizado_por)
  values (p_tenant, v, now(), p_por)
  on conflict (tenant_id) do update set aviso_fone = excluded.aviso_fone, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
  insert into public.audit_log (tenant_id, actor_name, action, entity, entity_id, meta)
  values (p_tenant, p_por, 'Aviso de recebimentos configurado', 'pagamento_config', p_tenant, jsonb_build_object('ligado', v is not null));
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.cobranca_reais(integer)', 'public.cobranca_fone(text)',
    'public.cobranca_publico_definir(uuid,text,jsonb)', 'public.cobranca_publica(text)',
    'public.cobranca_fiado_saldo(text,text)', 'public.cobranca_fiado_pagas_por_fora(integer)',
    'public.cobranca_mensagens_pendentes(integer)', 'public.cobranca_mensagem_resultado(bigint,boolean,text,boolean)',
    'public.pagamento_config_definir(text,text,text)']
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end
$$;

-- ---------------------------------------------------------------------
-- Entrega das mensagens: a cada minuto, só se houver pendente. O segredo é o mesmo do cron cobranca-verificar
-- (Vault cobranca_segredo = secret COBRANCA_SEGREDO, que também vai para a função whatsapp).
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    execute $q$select cron.schedule('cobranca-mensagens', '* * * * *', $cmd$
      select net.http_post(
        url := 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/whatsapp',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-segredo', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cobranca_segredo'), '')),
        body := '{"action":"mensagens_cobranca"}'::jsonb,
        timeout_milliseconds := 50000)
      where exists (select 1 from public.cobranca_mensagens where enviada_em is null and tentativas < 10 and proxima_em <= now() and criada_em > now() - interval '24 hours')
    $cmd$)$q$;
  else
    raise notice 'pg_cron/pg_net indisponivel: entrega das mensagens de cobranca nao agendada (banco local)';
  end if;
end
$$;
