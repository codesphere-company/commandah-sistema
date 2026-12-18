-- WhatsApp oficial, "Conectar com o Facebook" (t-waconectar, 15/12/2026), tarefa 1: banco da conexão.
-- Desenho: docs/superpowers/specs/2026-12-15-whatsapp-conectar-design.md.
--
-- whatsapp_instancias ganha o estado da conexão feita pelo Cadastro Incorporado da Meta (jeito, coexistência, sincronias,
--   desconexão, cartão). meta_waba_id e meta_phone_id passam a ser únicos (um número da Meta só pode estar em um estabelecimento).
-- whatsapp_mensagens.origem: 'sistema' (como hoje), 'celular' (o dono respondeu pelo app do WhatsApp; eco da coexistência)
--   ou 'historico' (mensagem antiga trazida pela sincronia do histórico).
-- whatsapp_meta_achar_tenant: o webhook único do app da Commandah descobre de quem é o número que chegou.
-- whatsapp_meta_conectar_gravar: grava o token no Vault e liga o motor Meta no jeito 'conectar'.
-- whatsapp_registrar_mensagem ganha p_origem (default 'sistema': as chamadas de hoje seguem iguais).
--
-- ROLLBACK (manual):
--   drop function if exists public.whatsapp_meta_achar_tenant(text, text),
--     public.whatsapp_meta_conectar_gravar(text, text, text, text, text, text, text),
--     public.whatsapp_registrar_mensagem(text, text, text, text, text, text, text, text, text, text, text, timestamptz, text);
--   -- recriar whatsapp_registrar_mensagem (12 parâmetros) com o corpo de 20270103040000_whatsapp_meta.sql e o mesmo revoke/grant.
--   drop index if exists public.whatsapp_instancias_meta_waba_uniq, public.whatsapp_instancias_meta_phone_uniq;
--   alter table public.whatsapp_mensagens drop column if exists origem;
--   alter table public.whatsapp_instancias drop column if exists meta_jeito, drop column if exists meta_coexistencia,
--     drop column if exists meta_conectado_em, drop column if exists meta_sync_contatos_em, drop column if exists meta_sync_historico_em,
--     drop column if exists meta_historico_progresso, drop column if exists meta_historico_recusado, drop column if exists meta_ultimo_eco_em,
--     drop column if exists meta_desconectado_em, drop column if exists meta_desconectado_motivo, drop column if exists meta_cartao_ok;

-- ---------------------------------------------------------------------
-- Instância: estado da conexão
-- ---------------------------------------------------------------------
alter table public.whatsapp_instancias
  add column if not exists meta_jeito text,
  add column if not exists meta_coexistencia boolean not null default false,
  add column if not exists meta_conectado_em timestamptz,
  add column if not exists meta_sync_contatos_em timestamptz,
  add column if not exists meta_sync_historico_em timestamptz,
  add column if not exists meta_historico_progresso int,
  add column if not exists meta_historico_recusado boolean not null default false,
  add column if not exists meta_ultimo_eco_em timestamptz,
  add column if not exists meta_desconectado_em timestamptz,
  add column if not exists meta_desconectado_motivo text,
  add column if not exists meta_cartao_ok boolean; -- null = não sabemos

alter table public.whatsapp_instancias drop constraint if exists whatsapp_instancias_meta_jeito_check;
alter table public.whatsapp_instancias add constraint whatsapp_instancias_meta_jeito_check check (meta_jeito in ('manual', 'conectar'));
alter table public.whatsapp_instancias drop constraint if exists whatsapp_instancias_meta_historico_progresso_check;
alter table public.whatsapp_instancias add constraint whatsapp_instancias_meta_historico_progresso_check
  check (meta_historico_progresso between 0 and 100);

-- t-waconectar: o webhook único acha o dono pelo número; dois estabelecimentos no mesmo número misturariam as conversas.
create unique index if not exists whatsapp_instancias_meta_waba_uniq on public.whatsapp_instancias (meta_waba_id) where meta_waba_id is not null;
create unique index if not exists whatsapp_instancias_meta_phone_uniq on public.whatsapp_instancias (meta_phone_id) where meta_phone_id is not null;

alter table public.whatsapp_mensagens add column if not exists origem text not null default 'sistema';
alter table public.whatsapp_mensagens drop constraint if exists whatsapp_mensagens_origem_check;
alter table public.whatsapp_mensagens add constraint whatsapp_mensagens_origem_check check (origem in ('sistema', 'celular', 'historico'));

-- ---------------------------------------------------------------------
-- Achar o estabelecimento dono do número (só jeito 'conectar'): primeiro pelo phone, depois pela waba
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_meta_achar_tenant(p_waba text, p_phone text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select i.tenant_id from public.whatsapp_instancias i
      where p_phone is not null and i.meta_phone_id = p_phone and i.meta_jeito = 'conectar'),
    (select i.tenant_id from public.whatsapp_instancias i
      where p_waba is not null and i.meta_waba_id = p_waba and i.meta_jeito = 'conectar'));
$$;

revoke all on function public.whatsapp_meta_achar_tenant(text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_meta_achar_tenant(text, text) to service_role;

-- ---------------------------------------------------------------------
-- Gravar a conexão feita pelo Facebook: token no Vault + instância ligada no motor Meta
-- ---------------------------------------------------------------------
create or replace function public.whatsapp_meta_conectar_gravar(
  p_tenant text, p_token text, p_waba text, p_phone text, p_numero text, p_nome text, p_qualidade text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws constant text := chr(32) || chr(9) || chr(13) || chr(10);
  v_nome text := 'whatsapp_meta_token:' || p_tenant;
  v_mudou boolean;
  v_id uuid;
  v_era_meta boolean;
begin
  if not exists (select 1 from public.tenant_owners where tenant_id = p_tenant) then
    raise exception 'estabelecimento inexistente';
  end if;
  if coalesce(btrim(p_token, v_ws), '') = '' or coalesce(btrim(p_waba), '') = '' or coalesce(btrim(p_phone), '') = '' then
    raise exception 'dados da Meta incompletos';
  end if;

  select i.motor = 'meta' into v_era_meta from public.whatsapp_instancias i where i.tenant_id = p_tenant;
  select (i.meta_waba_id is distinct from btrim(p_waba) or i.meta_phone_id is distinct from btrim(p_phone)) into v_mudou
    from public.whatsapp_instancias i where i.tenant_id = p_tenant;
  v_mudou := coalesce(v_mudou, false);

  select s.id into v_id from vault.secrets s where s.name = v_nome;
  if v_id is null then
    perform vault.create_secret(btrim(p_token, v_ws), v_nome, 'Token da API da Meta (WhatsApp) de ' || p_tenant);
  else
    perform vault.update_secret(v_id, btrim(p_token, v_ws));
  end if;

  -- meta_conectado_em NÃO é marcado aqui: a função whatsapp o marca no fim, quando todas as etapas deram certo (uma conexão que
  -- parou no meio fica sem a data). Trocar de número (waba ou phone diferente) zera as sincronias e o cartão: valiam para o número antigo.
  insert into public.whatsapp_instancias (tenant_id, webhook_segredo, motor, meta_app, meta_jeito, meta_coexistencia,
                                          meta_waba_id, meta_phone_id, meta_numero_exibido, meta_nome_exibido, meta_qualidade)
  values (p_tenant, replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
          'meta', 'commandah', 'conectar', true, btrim(p_waba), btrim(p_phone), p_numero, p_nome, p_qualidade)
  on conflict (tenant_id) do update
    set meta_conectado_em = case when v_mudou then null else public.whatsapp_instancias.meta_conectado_em end,
        meta_sync_contatos_em = case when v_mudou then null else public.whatsapp_instancias.meta_sync_contatos_em end,
        meta_sync_historico_em = case when v_mudou then null else public.whatsapp_instancias.meta_sync_historico_em end,
        meta_historico_recusado = case when v_mudou then false else public.whatsapp_instancias.meta_historico_recusado end,
        meta_historico_progresso = case when v_mudou then null else public.whatsapp_instancias.meta_historico_progresso end,
        meta_cartao_ok = case when v_mudou then null else public.whatsapp_instancias.meta_cartao_ok end,
        motor = 'meta', meta_app = 'commandah', meta_jeito = 'conectar', meta_coexistencia = true,
        meta_waba_id = excluded.meta_waba_id, meta_phone_id = excluded.meta_phone_id,
        meta_numero_exibido = excluded.meta_numero_exibido, meta_nome_exibido = excluded.meta_nome_exibido,
        meta_qualidade = excluded.meta_qualidade,
        meta_desconectado_em = null, meta_desconectado_motivo = null,
        atualizado_em = now();

  -- Mesma regra da virada em whatsapp_meta_salvar (t-wameta I3): a última entrada gravada pela Evolution não abre a janela da Meta.
  if not coalesce(v_era_meta, false) then
    update public.whatsapp_conversas set ultima_entrada_em = null where tenant_id = p_tenant and ultima_entrada_em is not null;
  end if;
end;
$$;

revoke all on function public.whatsapp_meta_conectar_gravar(text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.whatsapp_meta_conectar_gravar(text, text, text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- whatsapp_registrar_mensagem: corpo de 20270103040000, mais p_origem
--   'celular'  : eco do que o dono respondeu pelo app do WhatsApp. Sempre saída, enviada_por 'pelo celular'; não abre janela.
--   'historico': mensagem antiga da sincronia (entrada ou saída). Não soma não lidas, não mexe em ultima_entrada_em e não sobe
--                a conversa na lista/aviso. Conversa que só existe por histórico mostra a mensagem mais recente dele.
-- ---------------------------------------------------------------------
drop function if exists public.whatsapp_registrar_mensagem(text, text, text, text, text, text, text, text, text, text, text, timestamptz);

create or replace function public.whatsapp_registrar_mensagem(
  p_tenant text, p_jid text, p_telefone text, p_nome text, p_evo_id text, p_direcao text, p_tipo text,
  p_texto text, p_arquivo text, p_mime text, p_enviada_por text, p_criada_em timestamptz,
  p_origem text default 'sistema')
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
  v_origem text := coalesce(p_origem, 'sistema');
  v_dir text := case when coalesce(p_origem, 'sistema') = 'celular' then 'saida' else p_direcao end;
  v_por text := case when coalesce(p_origem, 'sistema') = 'celular' then 'pelo celular' else p_enviada_por end;
  v_resumo text := coalesce(nullif(p_texto, ''),
                     case p_tipo when 'imagem' then 'Foto' when 'documento' then coalesce(p_arquivo, 'Documento')
                                 when 'audio' then 'Áudio' else 'Mensagem' end);
begin
  if v_origem not in ('sistema', 'celular', 'historico') then
    raise exception 'origem inválida';
  end if;

  insert into public.whatsapp_mensagens (tenant_id, jid, evo_id, direcao, tipo, texto, arquivo_nome, mime, enviada_por, situacao, criada_em, origem)
  values (p_tenant, p_jid, p_evo_id, v_dir, coalesce(p_tipo, 'texto'), p_texto, p_arquivo, p_mime, v_por,
          case when v_dir = 'saida' then 'enviada' end, v_quando, v_origem)
  on conflict (tenant_id, evo_id) do nothing
  returning id into v_id;
  if v_id is null then
    return false; -- repetida: a Evolution/Meta reenviou o webhook
  end if;

  if v_origem = 'historico' then
    insert into public.whatsapp_conversas (tenant_id, jid, telefone, nome_contato, nao_lidas, ultima_texto, ultima_em, ultima_direcao)
    values (p_tenant, p_jid, p_telefone, case when v_dir = 'entrada' then nullif(p_nome, '') end, 0, v_resumo, v_quando, v_dir)
    on conflict (tenant_id, jid) do update set
      telefone     = coalesce(excluded.telefone, whatsapp_conversas.telefone),
      nome_contato = coalesce(whatsapp_conversas.nome_contato, excluded.nome_contato),
      -- Só a conversa que ainda não tem nenhuma mensagem ao vivo acompanha o histórico; senão o histórico não reordena nada.
      ultima_texto   = case when (whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em) and not exists (
                              select 1 from public.whatsapp_mensagens x where x.tenant_id = p_tenant and x.jid = p_jid and x.origem <> 'historico')
                            then excluded.ultima_texto else whatsapp_conversas.ultima_texto end,
      ultima_direcao = case when (whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em) and not exists (
                              select 1 from public.whatsapp_mensagens x where x.tenant_id = p_tenant and x.jid = p_jid and x.origem <> 'historico')
                            then excluded.ultima_direcao else whatsapp_conversas.ultima_direcao end,
      ultima_em      = case when not exists (
                              select 1 from public.whatsapp_mensagens x where x.tenant_id = p_tenant and x.jid = p_jid and x.origem <> 'historico')
                            then greatest(whatsapp_conversas.ultima_em, v_quando) else whatsapp_conversas.ultima_em end;
  else
    insert into public.whatsapp_conversas (tenant_id, jid, telefone, nome_contato, nao_lidas, ultima_texto, ultima_em, ultima_direcao, ultima_entrada_em)
    values (p_tenant, p_jid, p_telefone, case when v_dir = 'entrada' then nullif(p_nome, '') end,
            case when v_dir = 'entrada' then 1 else 0 end, v_resumo, v_quando, v_dir,
            case when v_dir = 'entrada' then v_quando end)
    on conflict (tenant_id, jid) do update set
      telefone       = coalesce(excluded.telefone, whatsapp_conversas.telefone),
      nome_contato   = coalesce(excluded.nome_contato, whatsapp_conversas.nome_contato),
      -- Respondeu (pelo Commandah ou pelo celular da lanchonete) = leu, como no próprio WhatsApp.
      -- Saída atrasada (mais antiga que a última mensagem) não zera.
      nao_lidas      = case when v_dir = 'saida'
                             and (whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em)
                            then 0 else whatsapp_conversas.nao_lidas + excluded.nao_lidas end,
      ultima_texto   = case when whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em
                            then excluded.ultima_texto else whatsapp_conversas.ultima_texto end,
      ultima_direcao = case when whatsapp_conversas.ultima_em is null or v_quando >= whatsapp_conversas.ultima_em
                            then excluded.ultima_direcao else whatsapp_conversas.ultima_direcao end,
      ultima_em      = greatest(whatsapp_conversas.ultima_em, v_quando),
      -- t-wameta: a janela de 24 h conta da última ENTRADA (saída não mexe; entrada atrasada não recua).
      ultima_entrada_em = greatest(whatsapp_conversas.ultima_entrada_em, excluded.ultima_entrada_em);
  end if;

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

revoke all on function public.whatsapp_registrar_mensagem(text, text, text, text, text, text, text, text, text, text, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.whatsapp_registrar_mensagem(text, text, text, text, text, text, text, text, text, text, text, timestamptz, text) to service_role;
