-- =====================================================================
-- 20270107010000_escritorio_editar.sql — t-esc-editar (14/12/2026), tarefa 2
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-12-14-escritorio-filtros-edicao-design.md (5.4).
--
-- O escritório de contabilidade passa a editar contas a pagar, compras e
-- conferência, mas só quando o dono liga a chave "Escritório pode editar" para
-- aquele escritório. Tudo o que o escritório muda fica no audit_log (quem, quando,
-- antes e depois) e o dono vê em "Ver o que o escritório mudou".
--
-- - escritorio_clientes.pode_editar (padrão desligado).
-- - _escritorio_pode_editar(p_tenant): interna. Membro ativo, sessão aal2, vínculo
--   ativo e pode_editar. A equipe Commandah (só leitura) nunca passa.
-- - escritorio_cliente_pode_editar(p_escritorio, p_ligado): só o dono do tenant.
-- - escritorio_historico(p_escritorio): só o dono; 90 dias, até 300 linhas.
-- - _escritorio_auditar(...): interna; grava no audit_log do tenant do cliente.
--   O carimbo audit_log_stamp troca o tenant pelo do login, e o membro do
--   escritório não tem tenant: a função liga a marca commandah.escritorio_tenant
--   só durante o insert, e o carimbo confere de novo a permissão de editar.
-- - escritorio_do_dono e escritorio_tenants: os mesmos campos de antes, mais
--   pode_editar (e mudancas no do dono). escritorio_remover desliga a chave, para
--   o escritório religado por convite novo começar só consultando.
--
-- As tarefas 3, 4 e 5 acrescentam funções neste mesmo arquivo (tarefa 4: escritorio_contas_dados,
-- escritorio_contas_aplicar e _escritorio_conta_de_compra).
--
-- RETESTE: na tela do PIN, Escritório de contabilidade: ligar "Escritório pode
-- editar" -> o escritório vê a edição; desligar -> volta a só consultar.
-- =====================================================================

begin;

alter table public.escritorio_clientes add column if not exists pode_editar boolean not null default false;

-- ---------------------------------------------------------------------
-- Permissão de editar (interna, sem grant)
-- ---------------------------------------------------------------------
create or replace function public._escritorio_pode_editar(p_tenant text)
returns void
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  perform public._escritorio_pode(p_tenant);
  -- t-esc-editar: a equipe Commandah passa em _escritorio_pode (leitura), mas não é membro,
  -- então para aqui. Editar exige o vínculo do próprio escritório com a chave ligada.
  if not public.escritorio_sessao_ok()
     or not exists (
       select 1
       from public.escritorio_membros m
       join public.escritorio_clientes c on c.escritorio_id = m.escritorio_id and c.ativo and c.pode_editar
       where m.auth_uid = auth.uid() and m.ativo and c.tenant_id = p_tenant
     ) then
    raise exception 'sem permissao';
  end if;
end;
$function$;
revoke all on function public._escritorio_pode_editar(text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Carimbo do audit_log: ramo do escritório (t-esc-editar). Igual ao de
-- 20261119000000_lgpd_socios_banco.sql, mais o bloco da marca do escritório.
-- O membro não grava audit_log direto (a política de insert exige o tenant do
-- login); só _escritorio_auditar liga a marca.
-- ---------------------------------------------------------------------
create or replace function public.audit_log_stamp()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  -- Gravacao do servidor (Edge Function com service_role): confia no tenant
  -- informado, que a funcao tirou do proprio banco. Ator fica marcado como sistema.
  if coalesce(auth.role(), '') = 'service_role' then
    new.at             := now();
    new.actor_auth_uid := null;
    new.actor_role     := 'sistema';
    if new.tenant_id is null then
      raise exception 'tenant_id obrigatorio em gravacao do servidor';
    end if;
    return new;
  end if;

  -- Item 6 (auditoria 11/11): anonimização sem sessão. O tenant vem da marca que
  -- member_anonymize_interno liga só durante a própria transação.
  if coalesce(auth.role(), '') not in ('authenticated', 'anon')
     and public.current_tenant_id() is null
     and coalesce(current_setting('commandah.lgpd_tenant', true), '') <> '' then
    new.tenant_id      := current_setting('commandah.lgpd_tenant', true);
    new.at             := now();
    new.actor_auth_uid := null;
    new.actor_role     := 'sistema';
    return new;
  end if;

  -- t-esc-editar (14/12/2026): edição do escritório. A marca vem de _escritorio_auditar e
  -- vale só para o tenant dela; a permissão de editar é conferida de novo aqui.
  if coalesce(current_setting('commandah.escritorio_tenant', true), '') <> '' then
    if new.tenant_id is distinct from current_setting('commandah.escritorio_tenant', true) then
      raise exception 'sem permissao';
    end if;
    perform public._escritorio_pode_editar(new.tenant_id);
    new.at             := now();
    new.actor_auth_uid := auth.uid();
    new.actor_role     := 'escritorio';
    return new;
  end if;

  new.tenant_id      := public.current_tenant_id();
  new.at             := now();
  new.actor_auth_uid := auth.uid();
  new.actor_role     := public.current_staff_role();
  if new.tenant_id is null then
    raise exception 'sem tenant resolvido para o usuario atual';
  end if;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------
-- Histórico da edição (interna, sem grant). As funções de escrita do escritório
-- (tarefas 3 a 5) chamam esta depois de gravar, uma linha por item mudado.
-- ---------------------------------------------------------------------
create or replace function public._escritorio_auditar(p_tenant text, p_entity text, p_entity_id text, p_antes jsonb, p_depois jsonb)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_nome text;
  v_esc uuid;
begin
  perform public._escritorio_pode_editar(p_tenant);
  -- Nome pelo cadastro do membro e do escritório (não pelo user_metadata do login), como em contas_apply.
  select m.nome || ' (' || e.nome || ')', e.id into v_nome, v_esc
    from public.escritorio_membros m
    join public.escritorios e on e.id = m.escritorio_id
   where m.auth_uid = auth.uid() and m.ativo;
  perform set_config('commandah.escritorio_tenant', p_tenant, true);
  insert into public.audit_log (tenant_id, actor_name, action, entity, entity_id, meta)
  values (p_tenant, v_nome, 'escritorio_editou', p_entity, p_entity_id,
          jsonb_build_object('escritorio', v_esc::text, 'antes', p_antes, 'depois', p_depois));
  perform set_config('commandah.escritorio_tenant', '', true);
end;
$function$;
revoke all on function public._escritorio_auditar(text, text, text, jsonb, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Lado do dono
-- ---------------------------------------------------------------------
create or replace function public.escritorio_cliente_pode_editar(p_escritorio uuid, p_ligado boolean)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  if p_ligado is null then
    raise exception 'chave invalida';
  end if;
  if not exists (select 1 from public.escritorio_clientes c
                  where c.escritorio_id = p_escritorio and c.tenant_id = v_tenant and c.ativo) then
    raise exception 'escritorio nao ligado';
  end if;
  -- Revisão t-esc-editar: só grava (e só vai para o audit_log) quando o valor muda de verdade.
  update public.escritorio_clientes c
     set pode_editar = p_ligado
   where c.escritorio_id = p_escritorio and c.tenant_id = v_tenant and c.ativo
     and c.pode_editar is distinct from p_ligado;
  if found then
    insert into public.audit_log (actor_name, action, entity, entity_id, meta)
    values ('Dono', 'escritorio_pode_editar', 'escritorio', p_escritorio::text,
            jsonb_build_object('escritorio', p_escritorio::text, 'ligado', p_ligado));
  end if;
  return jsonb_build_object('ok', true, 'pode_editar', p_ligado);
end;
$function$;
revoke all on function public.escritorio_cliente_pode_editar(uuid, boolean) from public, anon;
grant execute on function public.escritorio_cliente_pode_editar(uuid, boolean) to authenticated;

-- Revisão t-esc-editar (tarefa 4): no histórico do dono, fornecedorId e categoriaId de conta aparecem pelo nome
-- (cadastros atuais do estabelecimento); id que já não existe fica como está.
create or replace function public._escritorio_hist_nomes(p jsonb, p_forn jsonb, p_cats jsonb)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
  select case when jsonb_typeof(p) <> 'object' then p
    else p
      || case when p ? 'fornecedorId' and jsonb_typeof(p->'fornecedorId') = 'string' then coalesce((
           select jsonb_build_object('fornecedorId', coalesce(nullif(e->>'nome', ''), e->>'razaoSocial'))
           from jsonb_array_elements(p_forn) e where e->>'id' = p->>'fornecedorId' limit 1), '{}'::jsonb) else '{}'::jsonb end
      || case when p ? 'categoriaId' and jsonb_typeof(p->'categoriaId') = 'string' then coalesce((
           select jsonb_build_object('categoriaId', e->>'nome')
           from jsonb_array_elements(p_cats) e where e->>'id' = p->>'categoriaId' limit 1), '{}'::jsonb) else '{}'::jsonb end
  end;
$function$;
revoke all on function public._escritorio_hist_nomes(jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;

create or replace function public.escritorio_historico(p_escritorio uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
  v_forn jsonb;
  v_cats jsonb;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  v_forn := public._escritorio_bloco(v_tenant, 'cantina2:fornecedores');
  v_cats := public._escritorio_bloco(v_tenant, 'cantina2:contaCategorias');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', x.at, 'pessoa', x.actor_name, 'entity', x.entity, 'entity_id', x.entity_id,
             'descricao', case x.entity
                            when 'conta' then 'Conta a pagar'
                            when 'compra' then 'Compra'
                            when 'conferencia' then 'Conferência'
                            else coalesce(x.entity, 'Mudança') end
                          || coalesce(': ' || nullif(coalesce(x.meta->'depois'->>'descricao', x.meta->'antes'->>'descricao'), ''), ''),
             'antes', case when x.entity = 'conta' then public._escritorio_hist_nomes(x.meta->'antes', v_forn, v_cats) else x.meta->'antes' end,
             'depois', case when x.entity = 'conta' then public._escritorio_hist_nomes(x.meta->'depois', v_forn, v_cats) else x.meta->'depois' end)
           order by x.at desc)
    from (
      select a.at, a.actor_name, a.entity, a.entity_id, a.meta
      from public.audit_log a
      where a.tenant_id = v_tenant
        and a.actor_role = 'escritorio'
        and a.meta->>'escritorio' = p_escritorio::text
        and a.at > now() - interval '90 days'
      order by a.at desc
      limit 300
    ) x), '[]'::jsonb);
end;
$function$;
revoke all on function public.escritorio_historico(uuid) from public, anon;
grant execute on function public.escritorio_historico(uuid) to authenticated;

-- Mesmos campos de 20261205000000_escritorio_acesso.sql, mais pode_editar e mudancas (90 dias).
create or replace function public.escritorio_do_dono()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  return jsonb_build_object(
    'convite', (
      select jsonb_build_object('vence_em', v.vence_em)
      from public.escritorio_convites v
      where v.tenant_id = v_tenant and v.usado_em is null and v.vence_em > now()
      order by v.criado_em desc limit 1),
    'escritorios', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id, 'nome', e.nome, 'ligado_em', c.convidado_em,
               'membros', coalesce((select jsonb_agg(m.nome order by m.nome)
                                    from public.escritorio_membros m
                                    where m.escritorio_id = e.id and m.ativo), '[]'::jsonb),
               'pode_editar', c.pode_editar,
               'mudancas', (select count(*)::int
                            from public.audit_log a
                            where a.tenant_id = v_tenant
                              and a.actor_role = 'escritorio'
                              and a.meta->>'escritorio' = e.id::text
                              and a.at > now() - interval '90 days'))
             order by e.nome)
      from public.escritorio_clientes c
      join public.escritorios e on e.id = c.escritorio_id
      where c.tenant_id = v_tenant and c.ativo), '[]'::jsonb));
end;
$function$;
revoke all on function public.escritorio_do_dono() from public, anon;
grant execute on function public.escritorio_do_dono() to authenticated;

-- Igual a 20261205000000_escritorio_acesso.sql, mais desligar a chave: religado por convite
-- novo, o escritório começa só consultando (t-esc-editar).
create or replace function public.escritorio_remover(p_escritorio uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_tenant text;
  v_nome text;
begin
  select o.tenant_id into v_tenant from public.tenant_owners o where o.user_id = auth.uid();
  if v_tenant is null or not public.dono_sessao_ok() then
    raise exception 'sem permissao';
  end if;
  update public.escritorio_clientes c
     set ativo = false, removido_em = now(), pode_editar = false
   where c.escritorio_id = p_escritorio and c.tenant_id = v_tenant and c.ativo;
  if not found then
    raise exception 'escritorio nao ligado';
  end if;
  select e.nome into v_nome from public.escritorios e where e.id = p_escritorio;
  insert into public.audit_log (actor_name, action, entity, entity_id, meta)
  values ('Dono', 'Escritório contábil removido: ' || coalesce(v_nome, ''), 'escritorio', p_escritorio::text,
          jsonb_build_object('escritorio', v_nome));
end;
$function$;
revoke all on function public.escritorio_remover(uuid) from public, anon;
grant execute on function public.escritorio_remover(uuid) to authenticated;

-- Mesmo de 20270102050000_escritorio_equipe.sql, mais pode_editar (sempre false para a equipe).
create or replace function public.escritorio_tenants()
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if public.escritorio_sessao_ok() then
    return coalesce((
      select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name, 'pode_editar', c.pode_editar) order by o.business_name, o.tenant_id)
      from public.escritorio_membros m
      join public.escritorio_clientes c on c.escritorio_id = m.escritorio_id and c.ativo
      join public.tenant_owners o on o.tenant_id = c.tenant_id
      where m.auth_uid = auth.uid() and m.ativo
    ), '[]'::jsonb);
  end if;
  if public.sou_equipe() then
    return coalesce((
      select jsonb_agg(jsonb_build_object('tenant', o.tenant_id, 'nome', o.business_name, 'pode_editar', false) order by o.business_name, o.tenant_id)
      from public.tenant_owners o
    ), '[]'::jsonb);
  end if;
  raise exception 'sem permissao';
end;
$function$;
revoke all on function public.escritorio_tenants() from public, anon;
grant execute on function public.escritorio_tenants() to authenticated;

-- ---------------------------------------------------------------------
-- Tarefa 4 (t-esc-editar, 14/12/2026): conta de compra (interna, sem grant)
-- ---------------------------------------------------------------------
-- Conta lançada por uma compra: tem notaChave (notas-compra-nota.js grava uma por
-- duplicata) ou o id dela está na lista notas_entrada.pagamento_contas (array de ids
-- gravado por notas_entrada_marcar na etapa Pagamento). Revisão da tarefa 3: só a
-- notaChave deixava a conta ligada só pela lista sair como "não é de compra" e o
-- escritório podia excluí-la. A mesma regra vale para a tabela (compra) e para a
-- recusa de excluir em escritorio_contas_aplicar.
create or replace function public._escritorio_conta_de_compra(p_tenant text, p_conta jsonb)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(p_conta->>'notaChave', '') <> ''
      or exists (select 1 from public.notas_entrada n
                  where n.tenant_id = p_tenant
                    and jsonb_typeof(n.pagamento_contas) = 'array'
                    and n.pagamento_contas ? (p_conta->>'id'));
$function$;
revoke all on function public._escritorio_conta_de_compra(text, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Tarefa 3 (t-esc-editar, 14/12/2026): escritorio_pagamentos com a forma
-- ---------------------------------------------------------------------
-- Mesmos campos de 20261206000000_escritorio_leitura.sql e mais:
--   contas[].forma   nome da forma (formaPagamento, pelo mesmo _escritorio_forma_nome
--                    das outras abas); '' quando a conta não tem forma (a página
--                    mostra "Sem forma" para o escritório completar).
--   contas[].compra  true quando a conta veio de uma compra (notaChave ou id em
--                    notas_entrada.pagamento_contas, _escritorio_conta_de_compra da
--                    tarefa 4): a janela de editar não deixa excluir essa conta.
--   saidas[].caixaId caixa do turno da saída (cashSessionId -> cashHistory.id);
--                    null com o turno ainda aberto ou sem caixa por operador.
--                    O filtro Caixa do painel usa este campo.
create or replace function public.escritorio_pagamentos(p_tenant text, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini date;
  v_prox date;
  v_cats jsonb;
  v_forn jsonb;
  v_hist jsonb;
  v_contas jsonb;
  v_saidas jsonb;
  v_formas jsonb;
begin
  perform public._escritorio_pode(p_tenant);
  if p_mes is null then raise exception 'mes invalido'; end if;
  v_ini := date_trunc('month', p_mes)::date;
  v_prox := (v_ini + interval '1 month')::date;
  v_formas := public._escritorio_formas(p_tenant);
  v_cats := public._escritorio_bloco(p_tenant, 'cantina2:contaCategorias');
  v_forn := public._escritorio_bloco(p_tenant, 'cantina2:fornecedores');
  v_hist := public._escritorio_bloco(p_tenant, 'cantina2:cashHistory');

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c->'id', 'descricao', c->'descricao',
           'categoria', cat->>'nome',
           'grupoDre', case when cat is null then ''
                            else coalesce(nullif(cat->>'grupoDre', ''), nullif(pai->>'grupoDre', ''), '') end,
           'fornecedor', f->>'nome',
           'vencimento', nullif(c->>'vencimento', ''), 'dataPagamento', c->>'dataPagamento',
           'valorPago', public._escritorio_valor_pago(c),
           'forma', coalesce(public._escritorio_forma_nome(c->>'formaPagamento', v_formas), ''),
           'compra', public._escritorio_conta_de_compra(p_tenant, c))
         order by x.dia, c->>'id'), '[]'::jsonb)
    into v_contas
  from (
    select c, public._escritorio_dia(c->>'dataPagamento') as dia
    from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:contas')) c
    where jsonb_typeof(c) = 'object' and c->>'tipo' = 'pagar' and public._escritorio_verdade(c->'pago')
  ) x
  left join lateral (select e from jsonb_array_elements(v_cats) e where e->>'id' = c->>'categoriaId' limit 1) k(cat) on true
  left join lateral (select e from jsonb_array_elements(v_cats) e where e->>'id' = cat->>'parentId' limit 1) p(pai) on true
  left join lateral (select e from jsonb_array_elements(v_forn) e where e->>'id' = c->>'fornecedorId' limit 1) fo(f) on true
  where x.dia >= v_ini and x.dia < v_prox;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', e->'id', 'at', e->'at', 'categoria', nullif(e->>'categoria', ''), 'pessoa', nullif(e->>'pessoa', ''),
           'descricao', coalesce(nullif(e->>'description', ''), nullif(e->>'reason', '')),
           'valor', public._escritorio_num(e->'amount'), 'forma', public._escritorio_forma_nome(e->>'method', v_formas),
           'caixaId', t.caixa)
         order by public._escritorio_ts(e->>'at'), e->>'id'), '[]'::jsonb)
    into v_saidas
  from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:cashMovements')) e
  left join lateral (
    select nullif(hh->>'caixaId', '') as caixa from jsonb_array_elements(v_hist) hh
    where jsonb_typeof(hh) = 'object' and hh->>'id' = e->>'cashSessionId' limit 1) t on true
  where jsonb_typeof(e) = 'object' and e->>'type' = 'sangria' and coalesce(e->>'origin', '') = ''
    and public._escritorio_dia(e->>'at') >= v_ini and public._escritorio_dia(e->>'at') < v_prox;

  return jsonb_build_object('contas', v_contas, 'saidas', v_saidas);
end;
$function$;
revoke all on function public.escritorio_pagamentos(text, date) from public, anon;
grant execute on function public.escritorio_pagamentos(text, date) to authenticated;

-- ---------------------------------------------------------------------
-- Tarefa 4 (t-esc-editar, 14/12/2026): o escritório edita contas a pagar
-- ---------------------------------------------------------------------
-- escritorio_contas_dados(p_tenant): o que a janela "Editar conta" precisa. Só com a
--   chave ligada (_escritorio_pode_editar). contas = as contas a pagar como estão no
--   bloco (a janela manda de volta só os campos mudados); compras = ids das contas de
--   compra (sem Excluir); categorias (id, nome, parentId, grupoDre); fornecedores (id,
--   nome); formas = nomes da lista de formas do estabelecimento (sem Fiado) + Boleto;
--   contasBancarias = nomes do cadastro Financeiro › Contas Bancárias.
-- escritorio_contas_aplicar(p_tenant, p_upserts, p_delete_ids): grava pela mesma
--   _contas_mesclar do site (campo a campo, com a linha travada), com p_quem = nome do
--   membro + " (escritório)" e p_bloquear_nota. Só conta a pagar (nova ou já gravada),
--   só os campos da janela, nunca exclui conta de compra. Uma linha no audit_log
--   (_escritorio_auditar, entity 'conta') por conta que mudou, com antes e depois.
create or replace function public.escritorio_contas_dados(p_tenant text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_contas jsonb;
  v_formas jsonb;
begin
  perform public._escritorio_pode_editar(p_tenant);
  select coalesce(jsonb_agg(c order by o), '[]'::jsonb) into v_contas
    from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:contas')) with ordinality x(c, o)
   where jsonb_typeof(c) = 'object' and c->>'tipo' = 'pagar';
  select coalesce(jsonb_agg(n order by n), '[]'::jsonb) into v_formas
    from (select distinct f->>'nome' as n
            from jsonb_each(public._escritorio_formas(p_tenant)) e(k, f)
           where coalesce(f->>'tipo', '') <> 'fiado' and coalesce(f->>'nome', '') <> ''
          union
          select 'Boleto') y;
  return jsonb_build_object(
    'contas', v_contas,
    'compras', coalesce((select jsonb_agg(c->>'id') from jsonb_array_elements(v_contas) c
                          where public._escritorio_conta_de_compra(p_tenant, c)), '[]'::jsonb),
    'categorias', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'nome', e->>'nome',
                                     'parentId', e->>'parentId', 'grupoDre', e->>'grupoDre') order by e->>'nome')
                              from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:contaCategorias')) e
                             where jsonb_typeof(e) = 'object' and coalesce(e->>'id', '') <> ''), '[]'::jsonb),
    'fornecedores', coalesce((select jsonb_agg(jsonb_build_object('id', e->>'id', 'nome', coalesce(nullif(e->>'nome', ''), e->>'razaoSocial'))
                                     order by coalesce(nullif(e->>'nome', ''), e->>'razaoSocial'))
                                from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:fornecedores')) e
                               where jsonb_typeof(e) = 'object' and coalesce(e->>'id', '') <> ''), '[]'::jsonb),
    'formas', v_formas,
    'contasBancarias', coalesce((select jsonb_agg(distinct btrim(e->>'nome'))
                                   from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:contasBancarias')) e
                                  where jsonb_typeof(e) = 'object' and coalesce(btrim(e->>'nome'), '') <> ''), '[]'::jsonb));
end;
$function$;
revoke all on function public.escritorio_contas_dados(text) from public, anon;
grant execute on function public.escritorio_contas_dados(text) to authenticated;

create or replace function public.escritorio_contas_aplicar(p_tenant text, p_upserts jsonb, p_delete_ids jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_up jsonb := coalesce(p_upserts, '[]'::jsonb);
  v_del jsonb := coalesce(p_delete_ids, '[]'::jsonb);
  v_campos text[] := array['id','tipo','descricao','fornecedorId','categoriaId','valor','vencimento','pago',
                           'dataPagamento','valorPago','formaPagamento','contaOrigem','documento','observacoes',
                           'lancamento','createdAt','frequencia','repetitionIndex','repetitionCount','desconto','juros'];
  v_antes jsonb;
  v_depois jsonb;
  v_quem text;
  v_ids text[];
  v_id text;
  a jsonb;
  d jsonb;
begin
  perform public._escritorio_pode_editar(p_tenant);
  if jsonb_typeof(v_up) <> 'array' or jsonb_typeof(v_del) <> 'array' then
    raise exception 'contas invalidas';
  end if;
  if exists (select 1 from jsonb_array_elements(v_del) e where jsonb_typeof(e) <> 'string') then
    raise exception 'contas invalidas';
  end if;
  -- Só os campos da janela: o escritório não mexe em notaChave, carimbo nem em nada que o site usa por dentro.
  if exists (select 1 from jsonb_array_elements(v_up) e, jsonb_object_keys(case when jsonb_typeof(e) = 'object' then e else '{}'::jsonb end) k
              where k <> all(v_campos)) then
    raise exception 'campo invalido';
  end if;
  select m.nome into v_quem from public.escritorio_membros m where m.auth_uid = auth.uid() and m.ativo limit 1;

  -- Antes, com a linha travada (_contas_mesclar trava de novo na mesma transação).
  select a2.value into v_antes from public.app_data a2
   where a2.tenant_id = p_tenant and a2.key = 'cantina2:contas'
   for update;
  if jsonb_typeof(v_antes) <> 'array' then v_antes := '[]'::jsonb; end if;

  -- Só conta a pagar: a que já existe tem de ser 'pagar' e a mandada não pode trocar o tipo.
  if exists (select 1 from jsonb_array_elements(v_up) u
              where (u ? 'tipo' and u->>'tipo' is distinct from 'pagar')
                 or exists (select 1 from jsonb_array_elements(v_antes) c
                             where c->>'id' = u->>'id' and c->>'tipo' is distinct from 'pagar'))
     or exists (select 1 from jsonb_array_elements_text(v_del) i, jsonb_array_elements(v_antes) c
                 where c->>'id' = i and c->>'tipo' is distinct from 'pagar') then
    raise exception 'so conta a pagar';
  end if;
  if exists (select 1 from jsonb_array_elements_text(v_del) i, jsonb_array_elements(v_antes) c
              where c->>'id' = i and public._escritorio_conta_de_compra(p_tenant, c)) then
    raise exception 'conta de compra';
  end if;

  v_depois := public._contas_mesclar(p_tenant, v_up, v_del, coalesce(v_quem, 'Escritório') || ' (escritório)', true);

  v_ids := array(select distinct x from (
                   select u->>'id' as x from jsonb_array_elements(v_up) u
                   union all select i from jsonb_array_elements_text(v_del) i) y where coalesce(x, '') <> '');
  foreach v_id in array v_ids loop
    a := (select c from jsonb_array_elements(v_antes) c where c->>'id' = v_id limit 1);
    d := (select c from jsonb_array_elements(v_depois) c where c->>'id' = v_id limit 1);
    if a is distinct from d then
      perform public._escritorio_auditar(p_tenant, 'conta', v_id, a, d);
    end if;
  end loop;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.escritorio_contas_aplicar(text, jsonb, jsonb) from public, anon;
grant execute on function public.escritorio_contas_aplicar(text, jsonb, jsonb) to authenticated;

commit;

-- =====================================================================
-- ROLLBACK
-- =====================================================================
-- reaplicar escritorio_do_dono e escritorio_remover de 20261205000000_escritorio_acesso.sql,
-- escritorio_tenants de 20270102050000_escritorio_equipe.sql, escritorio_pagamentos de
-- 20261206000000_escritorio_leitura.sql (tarefa 3) e audit_log_stamp de
-- 20261119000000_lgpd_socios_banco.sql;
-- drop function if exists public.escritorio_contas_aplicar(text, jsonb, jsonb);
-- drop function if exists public.escritorio_contas_dados(text);
-- drop function if exists public._escritorio_conta_de_compra(text, jsonb);
-- drop function if exists public.escritorio_historico(uuid);
-- drop function if exists public._escritorio_hist_nomes(jsonb, jsonb, jsonb);
-- drop function if exists public.escritorio_cliente_pode_editar(uuid, boolean);
-- drop function if exists public._escritorio_auditar(text, text, text, jsonb, jsonb);
-- drop function if exists public._escritorio_pode_editar(text);
-- alter table public.escritorio_clientes drop column if exists pode_editar;
