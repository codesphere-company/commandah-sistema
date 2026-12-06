-- Reforço do WhatsApp (Evolution) — 06/12/2026, pedido do dono.
-- Em 04/12 o número do clube foi bloqueado ~10 h depois de ~20 contas com imagem em 30 min para clientes que não
-- tinham escrito. Enquanto não há CNPJ para a API oficial da Meta, a Evolution segue com três proteções:
--
-- 1. Ritmo para "contato frio" (quem não mandou mensagem nas últimas 24 h): no máximo 1 envio a cada 2 min e
--    15 por hora por estabelecimento. Quem escreveu nas últimas 24 h ("quente") não tem limite: é conversa.
--    A conta (comanda/fiado) que passa do ritmo entra na fila (whatsapp_fila) e sai sozinha na vez dela; o texto
--    do chat não entra na fila: a tela avisa quanto esperar.
-- 2. Aviso de queda: whatsapp_instancias.caiu_em marca a saída que o estabelecimento não pediu (logout pelo
--    celular, banimento, sessão trocada). whatsapp_queda() mostra o aviso no sistema até reconectar.
-- 3. A fila é entregue pelo mesmo agendamento das mensagens de cobrança (cobranca-mensagens, a cada minuto).

-- ---------------------------------------------------------------------
-- Aviso de queda
-- ---------------------------------------------------------------------
alter table public.whatsapp_instancias add column if not exists caiu_em timestamptz;
alter table public.whatsapp_instancias add column if not exists caiu_motivo int;

create or replace function public.whatsapp_queda()
returns table (situacao text, caiu_em timestamptz, numero text)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null then return; end if;
  return query select i.situacao, i.caiu_em, i.numero from public.whatsapp_instancias i where i.tenant_id = v_tenant;
end
$$;
revoke all on function public.whatsapp_queda() from public, anon;
grant execute on function public.whatsapp_queda() to authenticated;

-- ---------------------------------------------------------------------
-- Fila e ritmo dos envios para contato frio
-- ---------------------------------------------------------------------
-- Uma linha por envio para contato frio, mandado na hora (situacao 'enviando' → 'enviada') ou na fila
-- ('pendente' → 'enviando' → 'enviada' | 'falhou'). vez = quando sai (ou saiu): é o que o ritmo conta.
-- corpo = o que a função precisa para mandar a conta depois (texto, Pix, imagem...); apagado ao terminar.
create table if not exists public.whatsapp_fila (
  id          bigserial primary key,
  tenant_id   text not null references public.tenant_owners(tenant_id) on delete cascade,
  jid         text not null check (length(jid) <= 200),
  member_id   text,
  corpo       jsonb,
  criada_por  text check (length(criada_por) <= 120),
  criada_em   timestamptz not null default now(),
  vez         timestamptz not null,
  situacao    text not null check (situacao in ('pendente', 'enviando', 'enviada', 'falhou')),
  tentativas  int not null default 0,
  erro        text check (length(erro) <= 300)
);
create index if not exists whatsapp_fila_vez on public.whatsapp_fila (tenant_id, vez desc);
create index if not exists whatsapp_fila_pendentes on public.whatsapp_fila (vez) where situacao = 'pendente';
-- Só a função (service role) mexe na fila; o navegador não lê nem grava.
alter table public.whatsapp_fila enable row level security;
revoke all on public.whatsapp_fila from anon, authenticated;

-- Reserva a vez de um envio. Devolve (id, espera_s):
--   contato quente (mensagem recebida dele nas últimas 24 h, por jid ou telefone) -> (null, 0), sem linha;
--   frio com vez agora                       -> linha 'enviando' e espera 0 (a função manda já);
--   frio sem vez e p_enfileirar = true       -> linha 'pendente' com a vez calculada, espera > 0;
--   frio sem vez e p_enfileirar = false      -> (null, espera) sem linha.
-- O lock por estabelecimento evita que dois caixas mandando ao mesmo tempo peguem a mesma vez.
create or replace function public.whatsapp_ritmo_reservar(
  p_tenant text, p_jids text[], p_telefone text, p_enfileirar boolean,
  p_corpo jsonb default null, p_member_id text default null, p_por text default null)
returns table (id bigint, espera_s int)
language plpgsql
security definer
set search_path = public
as $$
declare
  c_intervalo constant interval := interval '2 minutes';
  c_por_hora  constant int := 15;
  v_vez timestamptz;
  v_ult timestamptz;
  v_n int;
  v_corte timestamptz;
  v_id bigint;
begin
  perform pg_advisory_xact_lock(hashtext('whatsapp_ritmo:' || p_tenant));

  if exists (
    select 1 from public.whatsapp_mensagens m
     where m.tenant_id = p_tenant and m.direcao = 'entrada' and m.criada_em > now() - interval '24 hours'
       and (m.jid = any(coalesce(p_jids, '{}'))
            or (coalesce(p_telefone, '') <> '' and exists (
                  select 1 from public.whatsapp_conversas c
                   where c.tenant_id = m.tenant_id and c.jid = m.jid and c.telefone = p_telefone)))
  ) then
    return query select null::bigint, 0;
    return;
  end if;

  -- Limpeza da própria fila: o que terminou há mais de 2 dias sai.
  delete from public.whatsapp_fila f
   where f.tenant_id = p_tenant and f.vez < now() - interval '2 days'
     and (f.situacao in ('enviada', 'falhou') or (f.situacao = 'enviando' and f.corpo is null));

  select max(f.vez) into v_ult from public.whatsapp_fila f
   where f.tenant_id = p_tenant and f.situacao <> 'falhou';
  v_vez := greatest(now(), coalesce(v_ult + c_intervalo, now()));
  -- Teto por hora: com 15 vezes na hora anterior à vez, ela passa para 1 h depois da 15ª mais recente.
  select count(*) into v_n from public.whatsapp_fila f
   where f.tenant_id = p_tenant and f.situacao <> 'falhou' and f.vez > v_vez - interval '1 hour' and f.vez <= v_vez;
  if v_n >= c_por_hora then
    select f.vez into v_corte from public.whatsapp_fila f
     where f.tenant_id = p_tenant and f.situacao <> 'falhou' and f.vez <= v_vez
     order by f.vez desc offset c_por_hora - 1 limit 1;
    v_vez := greatest(v_vez, v_corte + interval '1 hour');
  end if;

  if v_vez <= now() + interval '1 second' then
    insert into public.whatsapp_fila (tenant_id, jid, member_id, corpo, criada_por, vez, situacao)
    values (p_tenant, coalesce(p_jids[1], ''), p_member_id, null, p_por, now(), 'enviando')
    returning whatsapp_fila.id into v_id;
    return query select v_id, 0;
    return;
  end if;

  if not coalesce(p_enfileirar, false) then
    return query select null::bigint, ceil(extract(epoch from v_vez - now()))::int;
    return;
  end if;

  insert into public.whatsapp_fila (tenant_id, jid, member_id, corpo, criada_por, vez, situacao)
  values (p_tenant, coalesce(p_jids[1], ''), p_member_id, p_corpo, p_por, v_vez, 'pendente')
  returning whatsapp_fila.id into v_id;
  return query select v_id, ceil(extract(epoch from v_vez - now()))::int;
end
$$;
revoke all on function public.whatsapp_ritmo_reservar(text, text[], text, boolean, jsonb, text, text) from public, anon, authenticated;

-- Pega até p_n envios da fila que chegaram na vez (e marca 'enviando', para duas rodadas não pegarem o mesmo).
-- 'enviando' parado há mais de 10 min (função caiu no meio) volta para a fila.
create or replace function public.whatsapp_fila_pegar(p_n int)
returns table (id bigint, tenant_id text, jid text, member_id text, corpo jsonb, criada_por text, tentativas int)
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.whatsapp_fila f set situacao = 'pendente'
   where f.situacao = 'enviando' and f.corpo is not null and f.vez < now() - interval '10 minutes';
  return query
  update public.whatsapp_fila f set situacao = 'enviando', tentativas = f.tentativas + 1
   where f.id in (select x.id from public.whatsapp_fila x
                   where x.situacao = 'pendente' and x.vez <= now()
                   order by x.vez limit greatest(1, least(coalesce(p_n, 5), 20))
                   for update skip locked)
  returning f.id, f.tenant_id, f.jid, f.member_id, f.corpo, f.criada_por, f.tentativas;
end
$$;
revoke all on function public.whatsapp_fila_pegar(int) from public, anon, authenticated;

-- Resultado de um envio da fila ou da hora.
--   ok                       -> 'enviada', corpo apagado;
--   falha, p_liberar = true  -> envio da hora que falhou: a linha sai (a vez volta a ficar livre);
--   falha da fila            -> tenta de novo em 5 min até 3 tentativas, depois 'falhou' (corpo apagado).
create or replace function public.whatsapp_fila_resultado(p_id bigint, p_ok boolean, p_erro text, p_liberar boolean default false)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sit text;
begin
  if p_ok then
    update public.whatsapp_fila set situacao = 'enviada', corpo = null, erro = null where id = p_id;
    return 'enviada';
  end if;
  if coalesce(p_liberar, false) then
    delete from public.whatsapp_fila where id = p_id;
    return 'liberada';
  end if;
  update public.whatsapp_fila
     set situacao = case when tentativas >= 3 then 'falhou' else 'pendente' end,
         vez = case when tentativas >= 3 then vez else now() + interval '5 minutes' end,
         corpo = case when tentativas >= 3 then null else corpo end,
         erro = left(p_erro, 300)
   where id = p_id
  returning situacao into v_sit;
  return v_sit;
end
$$;
revoke all on function public.whatsapp_fila_resultado(bigint, boolean, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Agendamento: o mesmo job das mensagens de cobrança passa a rodar também quando há fila na vez.
-- (cron.schedule com o mesmo nome troca o comando.)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    execute $q$select cron.schedule('cobranca-mensagens', '* * * * *', $cmd$
      select net.http_post(
        url := 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/whatsapp',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-segredo', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cobranca_segredo'), '')),
        body := '{"action":"mensagens_cobranca"}'::jsonb,
        timeout_milliseconds := 50000)
      where exists (select 1 from public.cobranca_mensagens where enviada_em is null and tentativas < 10 and proxima_em <= now() and criada_em > now() - interval '24 hours')
         or exists (select 1 from public.whatsapp_fila where situacao = 'pendente' and vez <= now())
    $cmd$)$q$;
  else
    raise notice 'pg_cron/pg_net indisponivel: fila do WhatsApp nao agendada (banco local)';
  end if;
end
$$;
