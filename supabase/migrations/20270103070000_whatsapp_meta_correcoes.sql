-- WhatsApp oficial (Meta): correções da revisão final (t-wameta, 09/12/2026; .superpowers/sdd/2026-12-09-whatsapp-oficial/final-findings.md).
-- Migration nova porque cobranca_mensagens_pendentes (20261230000000_cobranca_lote.sql) já está publicada.
--
-- 1) C1: cobranca_mensagens_reservar. O agendamento cobranca-mensagens roda todo minuto e pega até 50 linhas; no motor Meta
--    não há o ritmo da Evolution (whatsapp_ritmo_reservar) e uma rodada lenta (> 60 s) deixava a seguinte pegar as mesmas
--    linhas: mensagem paga em dobro. Agora a leitura RESERVA as linhas (proxima_em = agora + 5 min, for update skip locked):
--    duas rodadas ao mesmo tempo nunca pegam a mesma linha. Toda saída da função (enviada, falha, adiada) grava proxima_em de
--    novo; linha que ficou sem resposta (função caiu no meio) volta sozinha em 5 min. Mesmo filtro de cobranca_mensagens_pendentes.
-- 2) I2: whatsapp_meta_janela. A janela de 24 h é procurada pela chave do telefone (DDD + 8 dígitos, whatsapp_chave_telefone):
--    a Meta grava a entrada pelo wa_id (muitos celulares sem o 9) e a fila/cardápio montam o jid do cadastro (com o 9).
-- 3) I6: whatsapp_mensagens.erro_motivo. Situação "failed" da Meta guarda o código e o título do erro (a tela mostra na bolha
--    "não enviada"). Só o motor Meta grava; a Evolution não usa a coluna.
--
-- ROLLBACK (manual):
--   drop function if exists public.cobranca_mensagens_reservar(integer), public.whatsapp_meta_janela(text, text),
--     public.whatsapp_meta_fechar_janela(text, text);
--   alter table public.whatsapp_mensagens drop column if exists erro_motivo;

create or replace function public.cobranca_mensagens_reservar(p_limite integer default 50)
returns setof public.cobranca_mensagens
language sql
security definer
set search_path = ''
as $$
  -- O update não devolve em ordem: a CTE ordena por id (a fila sai na ordem em que entrou, como em cobranca_mensagens_pendentes).
  with r as (
  update public.cobranca_mensagens m
     set proxima_em = now() + interval '5 minutes'
   where m.id in (select x.id from public.cobranca_mensagens x
                   where x.enviada_em is null and x.tentativas < 10 and x.proxima_em <= now()
                     and x.criada_em > now() - case when x.tipo = 'lote' then interval '72 hours' else interval '24 hours' end
                     and (x.tipo <> 'lote' or public.cobranca_lote_no_horario())
                   order by x.id
                   limit greatest(1, least(coalesce(p_limite, 50), 200))
                   for update skip locked)
  returning m.*)
  select * from r order by r.id;
$$;
revoke all on function public.cobranca_mensagens_reservar(integer) from public, anon, authenticated;
grant execute on function public.cobranca_mensagens_reservar(integer) to service_role;

create or replace function public.whatsapp_meta_janela(p_tenant text, p_jid text)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(c.ultima_entrada_em)
    from public.whatsapp_conversas c
   where c.tenant_id = p_tenant
     and (c.jid = p_jid
          or (public.whatsapp_chave_telefone(split_part(p_jid, '@', 1)) is not null
              and public.whatsapp_chave_telefone(c.telefone) = public.whatsapp_chave_telefone(split_part(p_jid, '@', 1))));
$$;
revoke all on function public.whatsapp_meta_janela(text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_meta_janela(text, text) to service_role;

alter table public.whatsapp_mensagens add column if not exists erro_motivo text;
alter table public.whatsapp_mensagens drop constraint if exists whatsapp_mensagens_erro_motivo_tam;
alter table public.whatsapp_mensagens add constraint whatsapp_mensagens_erro_motivo_tam check (erro_motivo is null or length(erro_motivo) <= 200);

-- 4) I3: a Meta respondeu 131047 (mais de 24 h sem o cliente escrever) para uma conversa que o banco achava aberta (ex.: entrada
--    antiga ainda gravada). Fecha a janela dessa conversa (mesma regra de busca de whatsapp_meta_janela): o modelo que sai em
--    seguida é cobrado com o preço cheio e a tela mostra a conversa fechada.
create or replace function public.whatsapp_meta_fechar_janela(p_tenant text, p_jid text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.whatsapp_conversas c
     set ultima_entrada_em = null
   where c.tenant_id = p_tenant
     and (c.jid = p_jid
          or (public.whatsapp_chave_telefone(split_part(p_jid, '@', 1)) is not null
              and public.whatsapp_chave_telefone(c.telefone) = public.whatsapp_chave_telefone(split_part(p_jid, '@', 1))));
$$;
revoke all on function public.whatsapp_meta_fechar_janela(text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_meta_fechar_janela(text, text) to service_role;
