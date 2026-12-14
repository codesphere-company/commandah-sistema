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
-- As tarefas 3, 4 e 5 acrescentam funções neste mesmo arquivo.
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

create or replace function public.escritorio_historico(p_escritorio uuid)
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
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', x.at, 'pessoa', x.actor_name, 'entity', x.entity, 'entity_id', x.entity_id,
             'descricao', case x.entity
                            when 'conta' then 'Conta a pagar'
                            when 'compra' then 'Compra'
                            when 'conferencia' then 'Conferência'
                            else coalesce(x.entity, 'Mudança') end
                          || coalesce(': ' || nullif(coalesce(x.meta->'depois'->>'descricao', x.meta->'antes'->>'descricao'), ''), ''),
             'antes', x.meta->'antes', 'depois', x.meta->'depois')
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
-- Tarefa 3 (t-esc-editar, 14/12/2026): escritorio_pagamentos com a forma
-- ---------------------------------------------------------------------
-- Mesmos campos de 20261206000000_escritorio_leitura.sql e mais:
--   contas[].forma   nome da forma (formaPagamento, pelo mesmo _escritorio_forma_nome
--                    das outras abas); '' quando a conta não tem forma (a página
--                    mostra "Sem forma" para o escritório completar).
--   contas[].compra  true quando a conta veio de uma compra (tem notaChave): a
--                    janela de editar (tarefa 4) não deixa excluir essa conta.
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
           'compra', coalesce(c->>'notaChave', '') <> '')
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

commit;

-- =====================================================================
-- ROLLBACK
-- =====================================================================
-- reaplicar escritorio_do_dono e escritorio_remover de 20261205000000_escritorio_acesso.sql,
-- escritorio_tenants de 20270102050000_escritorio_equipe.sql, escritorio_pagamentos de
-- 20261206000000_escritorio_leitura.sql (tarefa 3) e audit_log_stamp de
-- 20261119000000_lgpd_socios_banco.sql;
-- drop function if exists public.escritorio_historico(uuid);
-- drop function if exists public.escritorio_cliente_pode_editar(uuid, boolean);
-- drop function if exists public._escritorio_auditar(text, text, text, jsonb, jsonb);
-- drop function if exists public._escritorio_pode_editar(text);
-- alter table public.escritorio_clientes drop column if exists pode_editar;
