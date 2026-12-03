-- =====================================================================
-- 20261217010000_recebimentos_funcoes.sql — t-rec, etapa 1 (03/12/2026)
-- Regras dos recebimentos integrados no banco (desenho: docs/superpowers/specs/
-- 2026-12-01-cobranca-fiado-conectores-design.md, item 4).
--
-- Funções do servidor (só service_role, chamadas pela Edge Function "cobranca"):
--   cobranca_criar           uma cobrança por chave (repetir devolve a mesma); uma aberta por origem e por terminal
--   cobranca_situacao        a BAIXA ÚNICA: trava a linha, registra o evento e aplica a regra das situações
--   cobranca_pendentes       abertas há mais de 20 s, para a verificação agendada
--   conector_salvar          cria/edita o fornecedor do estabelecimento; segredos vão para o Vault
--   conector_situacao        pausar/reativar
--   conector_segredos        decifra os segredos (só a função)
--   conector_remover         apaga o fornecedor (o histórico de cobranças fica, sem o vínculo)
--   pagamento_uso_definir    qual conector atende Pix, link de cartão e maquininha
--   pagamento_terminal_definir  código do terminal de cada maquininha cadastrada
-- Funções da tela (authenticated, só administrador do próprio estabelecimento):
--   cobranca_encerrar        encerra à mão (Conferindo sem resposta do fornecedor), com motivo
--   cobranca_conferido       tira da fila Conferir
--
-- Segredos nunca vão para audit_log, cobranca_eventos nem mensagens de erro.
--
-- ROLLBACK:
--   drop function if exists public.cobranca_criar(text,text,text,integer,text,uuid,uuid,text,timestamptz,text),
--     public.cobranca_situacao(uuid,text,text,integer,jsonb,text), public.cobranca_pendentes(integer),
--     public.conector_salvar(text,uuid,text,text,text[],text,jsonb,jsonb,text), public.conector_situacao(text,uuid,text,text),
--     public.conector_segredos(uuid), public.conector_remover(text,uuid,text),
--     public.pagamento_uso_definir(text,text,uuid), public.pagamento_terminal_definir(text,text,uuid,text),
--     public.cobranca_encerrar(uuid,text,text), public.cobranca_conferido(uuid,text), public.cobranca_autorizacao_limpa(jsonb);
-- =====================================================================

-- Só os campos da autorização que podem ser guardados (nunca número de cartão).
create or replace function public.cobranca_autorizacao_limpa(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
  from jsonb_each(coalesce(p, '{}'::jsonb)) as e(k, v)
  where k in ('bandeira','parcelas','nsu','autorizacao','final_cartao','mensagem');
$$;

-- ---------------------------------------------------------------------
create or replace function public.cobranca_criar(
  p_tenant text, p_origem text, p_origem_id text, p_valor integer, p_capacidade text,
  p_conector uuid, p_terminal uuid, p_chave text, p_expira timestamptz, p_por text)
returns public.cobrancas
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cobrancas;
  v_k public.pagamento_conectores;
  v_t public.pagamento_terminais;
begin
  select * into v from public.cobrancas where chave = p_chave;
  if found then
    if v.tenant_id <> p_tenant then raise exception 'CHAVE_INVALIDA'; end if;
    -- Revisão final I5: a mesma chave com o primeiro envio ainda a caminho do fornecedor (criada, sem referência,
    -- há menos de 30 s) é recusada, para não mandar duas vezes. Depois disso (o primeiro envio morreu), reenviar vale.
    if v.situacao = 'criada' and v.referencia is null and v.criada_em > now() - interval '30 seconds' then
      raise exception 'COBRANCA_EM_ANDAMENTO';
    end if;
    return v;  -- repetir o envio usa a mesma chave: a mesma cobrança
  end if;

  select * into v_k from public.pagamento_conectores where id = p_conector;
  if not found or v_k.tenant_id <> p_tenant or v_k.situacao <> 'ativo' or not (p_capacidade = any (v_k.capacidades)) then
    raise exception 'CONECTOR_INDISPONIVEL';
  end if;
  if p_terminal is not null then
    select * into v_t from public.pagamento_terminais where id = p_terminal;
    if not found or v_t.tenant_id <> p_tenant or v_t.conector_id <> p_conector then
      raise exception 'CONECTOR_INDISPONIVEL';
    end if;
  end if;

  -- Uma aberta por origem e por terminal. A trava serializa dois caixas ao mesmo tempo.
  perform pg_advisory_xact_lock(hashtext('cobranca:' || p_tenant || ':' || p_origem || ':' || p_origem_id));
  if p_terminal is not null then perform pg_advisory_xact_lock(hashtext('cobranca-terminal:' || p_terminal::text)); end if;
  select * into v from public.cobrancas where chave = p_chave;  -- a outra chamada com a mesma chave pode ter criado
  if found then
    if v.tenant_id <> p_tenant then raise exception 'CHAVE_INVALIDA'; end if;
    -- Revisão final I5: a mesma chave com o primeiro envio ainda a caminho do fornecedor (criada, sem referência,
    -- há menos de 30 s) é recusada, para não mandar duas vezes. Depois disso (o primeiro envio morreu), reenviar vale.
    if v.situacao = 'criada' and v.referencia is null and v.criada_em > now() - interval '30 seconds' then
      raise exception 'COBRANCA_EM_ANDAMENTO';
    end if;
    return v;
  end if;
  if exists (select 1 from public.cobrancas where tenant_id = p_tenant and origem = p_origem and origem_id = p_origem_id
             and situacao in ('criada','aguardando','desconhecida')) then
    raise exception 'COBRANCA_ABERTA';
  end if;
  if p_terminal is not null and exists (select 1 from public.cobrancas where terminal_id = p_terminal
             and situacao in ('criada','aguardando','desconhecida')) then
    raise exception 'TERMINAL_OCUPADO';
  end if;

  insert into public.cobrancas (tenant_id, origem, origem_id, valor_centavos, capacidade, conector_id, terminal_id, chave, expira_em, criada_por)
  values (p_tenant, p_origem, p_origem_id, p_valor, p_capacidade, p_conector, p_terminal, p_chave, p_expira, left(p_por, 120))
  returning * into v;
  insert into public.cobranca_eventos (tenant_id, cobranca_id, tipo, situacao) values (p_tenant, v.id, 'criar', 'criada');
  return v;
end;
$$;

-- ---------------------------------------------------------------------
-- Baixa única (regra 3 do desenho). Toda resposta do fornecedor passa por aqui.
create or replace function public.cobranca_situacao(
  p_id uuid, p_situacao text, p_referencia text, p_valor_pago integer, p_dados jsonb, p_evento text)
returns public.cobrancas
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cobrancas;
  v_dados jsonb := public.cobranca_autorizacao_limpa(p_dados);
  v_aberta boolean;
begin
  if p_situacao not in ('criada','aguardando','paga','recusada','cancelada','expirada','devolvida','desconhecida') then
    raise exception 'SITUACAO_INVALIDA';
  end if;
  select * into v from public.cobrancas where id = p_id for update;
  if not found then raise exception 'COBRANCA_INEXISTENTE'; end if;

  insert into public.cobranca_eventos (tenant_id, cobranca_id, tipo, situacao, detalhe)
  values (v.tenant_id, v.id, p_evento, p_situacao,
          jsonb_strip_nulls(jsonb_build_object('valor_pago', p_valor_pago, 'mensagem', left(v_dados->>'mensagem', 200))));

  if p_referencia is not null and v.referencia is null then v.referencia := p_referencia; end if;
  v_aberta := v.situacao in ('criada','aguardando','desconhecida');

  if p_situacao = 'paga' then
    if v_aberta then
      v.situacao := 'paga'; v.pago_em := now();
      v.valor_pago_centavos := coalesce(p_valor_pago, v.valor_centavos);
      v.dados_autorizacao := v.dados_autorizacao || v_dados;
      if v.valor_pago_centavos <> v.valor_centavos then v.conferir := 'valor_diferente'; end if;
      -- Etapas 2 a 4: aqui, na mesma transação, lança o pagamento na origem (fiado, venda, cardápio).
    elsif v.situacao in ('cancelada','expirada','recusada') then
      -- Pagou depois de encerrar (regra 7): nunca some; vai para Conferir.
      v.situacao := 'paga'; v.pago_em := now();
      v.valor_pago_centavos := coalesce(p_valor_pago, v.valor_centavos);
      v.dados_autorizacao := v.dados_autorizacao || v_dados;
      v.conferir := 'pago_apos_encerrar';
    end if;  -- já paga ou devolvida: aviso repetido, nada muda
  elsif p_situacao = 'devolvida' then
    if v.situacao = 'paga' then v.situacao := 'devolvida'; v.conferir := 'devolvida'; end if;
  elsif v_aberta then
    v.situacao := p_situacao;
    if p_situacao = 'recusada' then v.dados_autorizacao := v.dados_autorizacao || v_dados; end if;
  end if;  -- situação final não volta atrás

  update public.cobrancas
     set situacao = v.situacao, referencia = v.referencia, pago_em = v.pago_em,
         valor_pago_centavos = v.valor_pago_centavos, dados_autorizacao = v.dados_autorizacao,
         conferir = v.conferir, atualizada_em = now(),
         -- Revisão final I2: motivo novo de Conferir volta para a fila mesmo que o anterior já tenha sido conferido.
         conferido_em  = case when public.cobrancas.conferir is distinct from v.conferir then null else public.cobrancas.conferido_em end,
         conferido_por = case when public.cobrancas.conferir is distinct from v.conferir then null else public.cobrancas.conferido_por end
   where id = v.id
  returning * into v;
  return v;
end;
$$;

-- ---------------------------------------------------------------------
create or replace function public.cobranca_pendentes(p_limite integer default 200)
returns setof public.cobrancas
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.cobrancas
   where situacao in ('criada','aguardando','desconhecida') and criada_em < now() - interval '20 seconds'
   order by criada_em
   limit greatest(1, least(coalesce(p_limite, 200), 1000));
$$;

-- ---------------------------------------------------------------------
create or replace function public.conector_salvar(
  p_tenant text, p_id uuid, p_fornecedor text, p_apelido text, p_capacidades text[], p_ambiente text,
  p_publicos jsonb, p_segredos jsonb, p_por text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_sid uuid;
  v_novo boolean := p_id is null;
  v_troca boolean := p_segredos is not null and p_segredos <> '{}'::jsonb;
begin
  if not exists (select 1 from public.tenant_owners where tenant_id = p_tenant) then raise exception 'CONECTOR_INDISPONIVEL'; end if;
  if v_novo then
    insert into public.pagamento_conectores (tenant_id, fornecedor, apelido, capacidades, ambiente, dados_publicos, criado_por)
    values (p_tenant, p_fornecedor, btrim(p_apelido), p_capacidades, p_ambiente, coalesce(p_publicos, '{}'::jsonb), left(p_por, 120))
    returning id into v_id;
  else
    update public.pagamento_conectores
       set fornecedor = p_fornecedor, apelido = btrim(p_apelido), capacidades = p_capacidades, ambiente = p_ambiente,
           dados_publicos = coalesce(p_publicos, '{}'::jsonb)
     where id = p_id and tenant_id = p_tenant
    returning segredos_id into v_sid;
    if not found then raise exception 'CONECTOR_INDISPONIVEL'; end if;
  end if;

  if v_troca then
    if v_sid is null then
      select s.id into v_sid from vault.secrets s where s.name = 'cobranca_conector:' || v_id;
    end if;
    if v_sid is null then
      v_sid := vault.create_secret(p_segredos::text, 'cobranca_conector:' || v_id, 'Segredos do recebimento ' || v_id || ' de ' || p_tenant);
    else
      perform vault.update_secret(v_sid, p_segredos::text);
    end if;
    update public.pagamento_conectores set segredos_id = v_sid, segredos_em = now() where id = v_id;
  end if;

  insert into public.audit_log (tenant_id, actor_name, action, entity, entity_id, meta)
  values (p_tenant, left(p_por, 120), case when v_novo then 'Recebimento cadastrado' else 'Recebimento alterado' end,
          'pagamento_conector', v_id::text,
          jsonb_build_object('fornecedor', p_fornecedor, 'apelido', p_apelido, 'ambiente', p_ambiente, 'segredos_trocados', v_troca));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------
create or replace function public.conector_situacao(p_tenant text, p_id uuid, p_situacao text, p_por text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_situacao not in ('ativo','pausado') then raise exception 'SITUACAO_INVALIDA'; end if;
  update public.pagamento_conectores set situacao = p_situacao where id = p_id and tenant_id = p_tenant;
  if not found then raise exception 'CONECTOR_INDISPONIVEL'; end if;
  insert into public.audit_log (tenant_id, actor_name, action, entity, entity_id, meta)
  values (p_tenant, left(p_por, 120), case when p_situacao = 'pausado' then 'Recebimento pausado' else 'Recebimento reativado' end,
          'pagamento_conector', p_id::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------
create or replace function public.conector_segredos(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select ds.decrypted_secret::jsonb
                     from public.pagamento_conectores k
                     join vault.decrypted_secrets ds on ds.id = k.segredos_id
                    where k.id = p_id), '{}'::jsonb);
$$;

-- ---------------------------------------------------------------------
create or replace function public.conector_remover(p_tenant text, p_id uuid, p_por text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_k public.pagamento_conectores;
begin
  select * into v_k from public.pagamento_conectores where id = p_id and tenant_id = p_tenant for update;
  if not found then raise exception 'CONECTOR_INDISPONIVEL'; end if;
  if exists (select 1 from public.cobrancas where conector_id = p_id and situacao in ('criada','aguardando','desconhecida')) then
    raise exception 'CONECTOR_EM_USO';
  end if;
  delete from public.pagamento_conectores where id = p_id;
  if v_k.segredos_id is not null then delete from vault.secrets where id = v_k.segredos_id; end if;
  insert into public.audit_log (tenant_id, actor_name, action, entity, entity_id, meta)
  values (p_tenant, left(p_por, 120), 'Recebimento removido', 'pagamento_conector', p_id::text,
          jsonb_build_object('fornecedor', v_k.fornecedor, 'apelido', v_k.apelido));
end;
$$;

-- ---------------------------------------------------------------------
create or replace function public.pagamento_uso_definir(p_tenant text, p_uso text, p_conector uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_uso not in ('pix','link_cartao','maquininha') then raise exception 'SITUACAO_INVALIDA'; end if;
  if p_conector is null then
    delete from public.pagamento_usos where tenant_id = p_tenant and uso = p_uso;
    return;
  end if;
  if not exists (select 1 from public.pagamento_conectores where id = p_conector and tenant_id = p_tenant
                 and situacao = 'ativo' and p_uso = any (capacidades)) then
    raise exception 'CONECTOR_INDISPONIVEL';
  end if;
  insert into public.pagamento_usos (tenant_id, uso, conector_id) values (p_tenant, p_uso, p_conector)
  on conflict (tenant_id, uso) do update set conector_id = excluded.conector_id;
end;
$$;

-- ---------------------------------------------------------------------
create or replace function public.pagamento_terminal_definir(p_tenant text, p_maquininha text, p_conector uuid, p_codigo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_codigo text := btrim(coalesce(p_codigo, ''));
begin
  if exists (select 1 from public.pagamento_terminais t join public.cobrancas c on c.terminal_id = t.id
             where t.tenant_id = p_tenant and t.maquininha_id = p_maquininha
               and c.situacao in ('criada','aguardando','desconhecida')) then
    raise exception 'TERMINAL_OCUPADO';
  end if;
  if v_codigo = '' then
    delete from public.pagamento_terminais where tenant_id = p_tenant and maquininha_id = p_maquininha;
    return;
  end if;
  if not exists (select 1 from public.pagamento_conectores where id = p_conector and tenant_id = p_tenant
                 and 'maquininha' = any (capacidades)) then
    raise exception 'CONECTOR_INDISPONIVEL';
  end if;
  insert into public.pagamento_terminais (tenant_id, maquininha_id, conector_id, codigo)
  values (p_tenant, p_maquininha, p_conector, v_codigo)
  on conflict (tenant_id, maquininha_id) do update set conector_id = excluded.conector_id, codigo = excluded.codigo;
end;
$$;

-- ---------------------------------------------------------------------
-- Tela: encerrar à mão (regra 5). Só administrador do próprio estabelecimento.
create or replace function public.cobranca_encerrar(p_id uuid, p_situacao text, p_motivo text)
returns public.cobrancas
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cobrancas;
  v_por text := coalesce((select s.id from public.tenant_staff s where s.auth_user_id = auth.uid() and s.active), 'dono');
begin
  select * into v from public.cobrancas where id = p_id for update;
  if not found or v.tenant_id is distinct from public.current_tenant_id() or not public.is_admin_like() then
    raise exception 'SEM_PERMISSAO';
  end if;
  if p_situacao not in ('cancelada','paga') then raise exception 'SITUACAO_INVALIDA'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then raise exception 'MOTIVO_OBRIGATORIO'; end if;
  if v.situacao not in ('criada','aguardando','desconhecida') then raise exception 'JA_ENCERRADA'; end if;

  update public.cobrancas
     set situacao = p_situacao, conferir = 'encerrada_a_mao', atualizada_em = now(),
         pago_em = case when p_situacao = 'paga' then now() else pago_em end,
         valor_pago_centavos = case when p_situacao = 'paga' then valor_centavos else valor_pago_centavos end
   where id = p_id
  returning * into v;
  insert into public.cobranca_eventos (tenant_id, cobranca_id, tipo, situacao, detalhe)
  values (v.tenant_id, v.id, 'encerrar', p_situacao, jsonb_build_object('motivo', left(btrim(p_motivo), 300), 'por', v_por));
  insert into public.audit_log (tenant_id, actor_auth_uid, actor_role, actor_name, action, entity, entity_id, meta)
  values (v.tenant_id, auth.uid(), public.current_staff_role(), v_por, 'Cobrança encerrada à mão', 'cobranca', v.id::text,
          jsonb_build_object('situacao', p_situacao, 'motivo', left(btrim(p_motivo), 300), 'valor_centavos', v.valor_centavos));
  return v;
end;
$$;

-- ---------------------------------------------------------------------
create or replace function public.cobranca_conferido(p_id uuid, p_nota text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.cobrancas;
  v_por text := coalesce((select s.id from public.tenant_staff s where s.auth_user_id = auth.uid() and s.active), 'dono');
begin
  select * into v from public.cobrancas where id = p_id for update;
  if not found or v.tenant_id is distinct from public.current_tenant_id() or not public.is_admin_like() then
    raise exception 'SEM_PERMISSAO';
  end if;
  update public.cobrancas set conferido_em = now(), conferido_por = v_por, atualizada_em = now() where id = p_id;
  insert into public.cobranca_eventos (tenant_id, cobranca_id, tipo, situacao, detalhe)
  values (v.tenant_id, v.id, 'mudanca', v.situacao,
          jsonb_strip_nulls(jsonb_build_object('conferido', true, 'nota', nullif(left(btrim(coalesce(p_nota, '')), 300), ''), 'por', v_por)));
end;
$$;

-- Permissões
revoke all on function public.cobranca_autorizacao_limpa(jsonb) from public, anon, authenticated;
revoke all on function public.cobranca_criar(text,text,text,integer,text,uuid,uuid,text,timestamptz,text) from public, anon, authenticated;
revoke all on function public.cobranca_situacao(uuid,text,text,integer,jsonb,text) from public, anon, authenticated;
revoke all on function public.cobranca_pendentes(integer) from public, anon, authenticated;
revoke all on function public.conector_salvar(text,uuid,text,text,text[],text,jsonb,jsonb,text) from public, anon, authenticated;
revoke all on function public.conector_situacao(text,uuid,text,text) from public, anon, authenticated;
revoke all on function public.conector_segredos(uuid) from public, anon, authenticated;
revoke all on function public.conector_remover(text,uuid,text) from public, anon, authenticated;
revoke all on function public.pagamento_uso_definir(text,text,uuid) from public, anon, authenticated;
revoke all on function public.pagamento_terminal_definir(text,text,uuid,text) from public, anon, authenticated;
revoke all on function public.cobranca_encerrar(uuid,text,text) from public, anon;
revoke all on function public.cobranca_conferido(uuid,text) from public, anon;

grant execute on function public.cobranca_autorizacao_limpa(jsonb) to service_role;
grant execute on function public.cobranca_criar(text,text,text,integer,text,uuid,uuid,text,timestamptz,text) to service_role;
grant execute on function public.cobranca_situacao(uuid,text,text,integer,jsonb,text) to service_role;
grant execute on function public.cobranca_pendentes(integer) to service_role;
grant execute on function public.conector_salvar(text,uuid,text,text,text[],text,jsonb,jsonb,text) to service_role;
grant execute on function public.conector_situacao(text,uuid,text,text) to service_role;
grant execute on function public.conector_segredos(uuid) to service_role;
grant execute on function public.conector_remover(text,uuid,text) to service_role;
grant execute on function public.pagamento_uso_definir(text,text,uuid) to service_role;
grant execute on function public.pagamento_terminal_definir(text,text,uuid,text) to service_role;
grant execute on function public.cobranca_encerrar(uuid,text,text) to authenticated, service_role;
grant execute on function public.cobranca_conferido(uuid,text) to authenticated, service_role;
