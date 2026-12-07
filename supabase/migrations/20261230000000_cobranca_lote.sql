-- Cobrar todos por Pix: só quem deve há mais de X dias e mensagem pela fila (06/12/2026, pedido do dono:
-- "pode fazer a opção dos 7 dias porém temos que lembrar da regra que você criou para não bloquear novamente o
-- whatsapp"). Antes o "Cobrar todos" mandava cada mensagem na hora pelo chat (enviar_texto); com o ritmo de
-- 06/12 (contato frio: 1 a cada 2 min, 15/h) quase tudo voltava 429. Agora a função cobranca, com fila=true,
-- grava a mensagem em cobranca_mensagens com tipo 'lote' e o agendamento cobranca-mensagens entrega na vez
-- (mensagensCobranca reserva o ritmo e, fora da vez, volta na vez calculada sem gastar tentativa).
--   * 'lote' só sai das 8h às 21h de Brasília (escolha do Claude aprovada pelo dono: "perfeito").
--   * 'lote' vale 72 h (o link de fiado vale 3 dias); 'cliente' e 'admin' seguem com 24 h.

alter table public.cobranca_mensagens drop constraint if exists cobranca_mensagens_tipo_check;
alter table public.cobranca_mensagens add constraint cobranca_mensagens_tipo_check check (tipo in ('cliente', 'admin', 'lote'));

-- Grava uma mensagem de lote (só a função cobranca, com service_role). Destino inválido = null (não grava).
create or replace function public.cobranca_mensagem_enfileirar(p_tenant text, p_cobranca uuid, p_destino text, p_texto text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare v_fone text := public.cobranca_fone(p_destino); v_id bigint;
begin
  if v_fone is null or coalesce(p_texto, '') = '' then return null; end if;
  insert into public.cobranca_mensagens (tenant_id, cobranca_id, tipo, destino, texto)
  values (p_tenant, p_cobranca, 'lote', v_fone, left(p_texto, 1000))
  returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.cobranca_mensagem_enfileirar(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.cobranca_mensagem_enfileirar(text, uuid, text, text) to service_role;

-- Horário do lote: 8h às 21h de Brasília.
create or replace function public.cobranca_lote_no_horario()
returns boolean
language sql
stable
set search_path = ''
as $$
  select extract(hour from (now() at time zone 'America/Sao_Paulo')) between 8 and 20;
$$;

create or replace function public.cobranca_mensagens_pendentes(p_limite integer default 50)
returns setof public.cobranca_mensagens
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.cobranca_mensagens
   where enviada_em is null and tentativas < 10 and proxima_em <= now()
     and criada_em > now() - case when tipo = 'lote' then interval '72 hours' else interval '24 hours' end
     and (tipo <> 'lote' or public.cobranca_lote_no_horario())
   order by id limit greatest(1, least(coalesce(p_limite, 50), 200));
$$;

-- Agendamento: mesmo comando de 20261227000000, com a condição de existência igual à de cima.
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
      where exists (select 1 from public.cobranca_mensagens where enviada_em is null and tentativas < 10 and proxima_em <= now()
                      and criada_em > now() - case when tipo = 'lote' then interval '72 hours' else interval '24 hours' end
                      and (tipo <> 'lote' or public.cobranca_lote_no_horario()))
         or exists (select 1 from public.whatsapp_fila where situacao = 'pendente' and vez <= now())
    $cmd$)$q$;
  else
    raise notice 'pg_cron/pg_net indisponivel: agendamento cobranca-mensagens nao alterado (banco local)';
  end if;
end
$$;
