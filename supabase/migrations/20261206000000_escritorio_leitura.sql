-- =====================================================================
-- 20261206000000 — escritório contábil, etapa 2: leitura do mês (t-escritorio)
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-11-29-escritorio-contabil-design.md. O escritório
-- lê o mês do cliente só por estas funções (security definer), que começam sempre
-- por _escritorio_pode(p_tenant): membro ativo, sessão aal2 e ligação ativa.
--
--   escritorio_dia_a_dia     caixas fechados, compras, contas pagas e saídas do caixa, por dia
--   escritorio_compras       notas de compra do mês (sem o conteúdo do recibo nem do XML)
--   escritorio_compra_arquivo recibo/XML de UMA nota, aberto sob demanda
--   escritorio_pagamentos    contas a pagar pagas no mês + saídas manuais do caixa
--   escritorio_funcionarios  saídas para funcionário/diária + desconto no salário, por pessoa
--   escritorio_vendas        receita por dia e forma (regra de receiptEntries), fiado recebido, NFC-e
--
-- Regras (t-escritorio):
--   * Dia de qualquer data/hora = dia em Brasília: (ts at time zone 'America/Sao_Paulo')::date.
--     p_mes é qualquer dia do mês; normalizado com date_trunc('month').
--   * Devolve só os campos listados: nunca PIN, usuários, settings, tokens, telefone, CPF
--     ou e-mail (fornecedor e sócio aparecem só pelo nome).
--   * Cada bloco do app_data é lido uma vez e expandido com jsonb_array_elements; sem
--     índice novo (consulta mensal, sob demanda).
--   * A conta a pagar não tem forma de pagamento gravada (gestao/contas.js e o lançamento
--     da nota de compra não gravam). `forma` sai de `formaPagamento` quando existir
--     (só as contas a receber têm hoje) e fica null no resto.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Auxiliares internas (sem grant). Rodam dentro das funções do escritório.
-- ---------------------------------------------------------------------

-- Um bloco do app_data como lista; bloco ausente ou fora do formato vira [].
create or replace function public._escritorio_bloco(p_tenant text, p_key text)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  select coalesce((
    select case when jsonb_typeof(a.value) = 'array' then a.value else '[]'::jsonb end
    from public.app_data a where a.tenant_id = p_tenant and a.key = p_key
  ), '[]'::jsonb);
$function$;
revoke all on function public._escritorio_bloco(text, text) from public, anon, authenticated, service_role;

-- Como Number() do site: número, texto numérico; o resto vale 0.
create or replace function public._escritorio_num(v jsonb)
returns numeric
language sql
immutable
set search_path to ''
as $function$
  select case jsonb_typeof(v)
    when 'number' then (v #>> '{}')::numeric
    when 'string' then case when btrim(v #>> '{}') ~ '^-?[0-9]+(\.[0-9]+)?$' then btrim(v #>> '{}')::numeric else 0 end
    else 0 end;
$function$;
revoke all on function public._escritorio_num(jsonb) from public, anon, authenticated, service_role;

-- Como o "!!x" do site: false, null, 0 e "" são falsos.
create or replace function public._escritorio_verdade(v jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select v is not null and v not in ('false'::jsonb, 'null'::jsonb, '0'::jsonb, '""'::jsonb);
$function$;
revoke all on function public._escritorio_verdade(jsonb) from public, anon, authenticated, service_role;

-- Data/hora ISO gravada pelo site; inválida vira null (nunca derruba a leitura do mês).
create or replace function public._escritorio_ts(p text)
returns timestamptz
language plpgsql
stable
set search_path to ''
as $function$
begin
  if p is null or p !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}' then return null; end if;
  return p::timestamptz;
exception when others then
  return null;
end;
$function$;
revoke all on function public._escritorio_ts(text) from public, anon, authenticated, service_role;

-- Dia em Brasília (t-escritorio). 'aaaa-mm-dd' puro (dataPagamento) já é o dia.
create or replace function public._escritorio_dia(p text)
returns date
language plpgsql
stable
set search_path to ''
as $function$
begin
  if p ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return p::date; end if;
  return (public._escritorio_ts(p) at time zone 'America/Sao_Paulo')::date;
exception when others then
  return null;
end;
$function$;
revoke all on function public._escritorio_dia(text) from public, anon, authenticated, service_role;

-- normalizarMetodo (core/formas.js): 'forma:x' e 'outro:Nome' ficam; o resto vira minúsculo sem acento.
create or replace function public._escritorio_metodo(p text)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
    when p is null then ''
    when p like 'forma:%' or p like 'outro:%' then p
    else lower(translate(btrim(p), 'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
                                   'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'))
  end;
$function$;
revoke all on function public._escritorio_metodo(text) from public, anon, authenticated, service_role;

-- listaDeFormas + formaPorMetodo (core/formas.js) com o objeto inteiro de cada forma, como o
-- site monta: a primeira entrada com aquele method (inicial, item com method ou item antigo
-- só com nome → 'outro:Nome', tipo outros, confere ninguem) recebe por cima, na ordem, os
-- campos dos itens com o mesmo method que vêm depois (o "..." do site). Mapa {method: forma}.
-- Revisão final: mapa único das telas do escritório (Dia a dia, Vendas, Conferência).
create or replace function public._escritorio_formas(p_tenant text)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  with ini(ord, obj) as (values
    (-6, '{"method":"dinheiro","nome":"Dinheiro","tipo":"dinheiro","naVenda":true,"noFiado":true,"confere":"operador"}'::jsonb),
    (-5, '{"method":"credito","nome":"Crédito","tipo":"credito","naVenda":true,"noFiado":true,"confere":"admin"}'::jsonb),
    (-4, '{"method":"debito","nome":"Débito","tipo":"debito","naVenda":true,"noFiado":true,"confere":"admin"}'::jsonb),
    (-3, '{"method":"pix","nome":"Pix","tipo":"pix","naVenda":true,"noFiado":true,"confere":"admin"}'::jsonb),
    (-2, '{"method":"vale","nome":"Vale","tipo":"vale_refeicao","naVenda":true,"noFiado":false,"confere":"admin"}'::jsonb),
    (-1, '{"method":"fiado","nome":"Fiado","tipo":"fiado","naVenda":true,"noFiado":false,"confere":"ninguem"}'::jsonb)),
  grav as (
    select g.ord, g.e,
           coalesce(jsonb_typeof(g.e->'method') = 'string' and g.e->>'method' <> '', false) as tem_method
    from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:paymentMethods')) with ordinality g(e, ord)
    where jsonb_typeof(g.e) = 'object'),
  ent as (
    select ord, obj->>'method' as method, obj, true as junta from ini
    union all
    select ord, e->>'method', e, true from grav where tem_method
    union all
    select ord, 'outro:' || (e->>'nome'),
           e || jsonb_build_object('method', 'outro:' || (e->>'nome'), 'tipo', 'outros', 'naVenda', true, 'noFiado', true, 'confere', 'ninguem'),
           false
    from grav where not tem_method and jsonb_typeof(e->'nome') = 'string' and e->>'nome' <> ''),
  primeira as (select distinct on (method) method, ord from ent order by method, ord),
  partes as (
    select e.method, e.ord, e.obj from ent e join primeira p on p.method = e.method
    where e.ord = p.ord or (e.ord > p.ord and e.junta)),
  ultimo as (
    select distinct on (p.method, kv.key) p.method, kv.key, kv.value
    from partes p cross join lateral jsonb_each(p.obj) kv
    order by p.method, kv.key, p.ord desc)
  select coalesce(jsonb_object_agg(method, obj), '{}'::jsonb)
  from (select method, jsonb_object_agg(key, value) as obj from ultimo group by method) x;
$function$;
revoke all on function public._escritorio_formas(text) from public, anon, authenticated, service_role;

-- paymentMethodLabel/methodLabel (core/config.js): nome da forma, senão o rótulo antigo,
-- senão o Nome de 'outro:Nome', senão o próprio método; vazio = 'Outro'. p_m já normalizado.
create or replace function public._escritorio_rotulo(p_m text, p_formas jsonb)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
    when coalesce(p_m, '') = '' then 'Outro'
    when p_formas ? p_m then coalesce(p_formas->p_m->>'nome', p_m)
    when p_m = 'dinheiro' then 'Dinheiro'
    when p_m = 'credito' then 'Crédito'
    when p_m = 'debito' then 'Débito'
    when p_m = 'cartao' then 'Cartão'
    when p_m = 'pix' then 'Pix'
    when p_m = 'vale' then 'Vale Refeição'
    when p_m = 'fiado' then 'Fiado'
    when p_m = 'outro' then 'Outros'
    when p_m like 'outro:%' then substr(p_m, 7)
    else p_m
  end;
$function$;
revoke all on function public._escritorio_rotulo(text, jsonb) from public, anon, authenticated, service_role;

-- Revisão final (t-escritorio): nome pronto da forma para a página só mostrar. Forma da lista,
-- inicial, 'outro:Nome' ou rótulo antigo conhecido = o nome (_escritorio_rotulo); forma própria
-- ('forma:x') que não está mais na lista = 'Outra forma'; texto livre antigo fica como está
-- (fiadoMethodLabel, gestao/financeiro.js). Vazio = null.
create or replace function public._escritorio_forma_nome(p_raw text, p_formas jsonb)
returns text
language sql
immutable
set search_path to ''
as $function$
  select case
    when coalesce(btrim(p_raw), '') = '' then null
    when p_formas ? x.m then public._escritorio_rotulo(x.m, p_formas)
    when x.m like 'forma:%' then 'Outra forma'
    when x.m like 'outro:%' or x.m in ('dinheiro', 'credito', 'debito', 'cartao', 'pix', 'vale', 'fiado', 'outro')
      then public._escritorio_rotulo(x.m, p_formas)
    else p_raw
  end
  from (select public._escritorio_metodo(p_raw) as m) x;
$function$;
revoke all on function public._escritorio_forma_nome(text, jsonb) from public, anon, authenticated, service_role;

-- salePayIsFiado (gestao/relatorios-comum.js): forma do tipo fiado; fora da lista, só 'fiado'.
create or replace function public._escritorio_eh_fiado(p_m text, p_formas jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case when p_formas ? p_m then coalesce(p_formas->p_m->>'tipo', '') = 'fiado' else p_m = 'fiado' end;
$function$;
revoke all on function public._escritorio_eh_fiado(text, jsonb) from public, anon, authenticated, service_role;

-- Valor pago de uma conta, como a tela de contas: valorPago, senão o valor quando paga.
create or replace function public._escritorio_valor_pago(c jsonb)
returns numeric
language sql
immutable
set search_path to ''
as $function$
  select case when public._escritorio_num(c->'valorPago') <> 0 then public._escritorio_num(c->'valorPago')
              when public._escritorio_verdade(c->'pago') then public._escritorio_num(c->'valor')
              else 0 end;
$function$;
revoke all on function public._escritorio_valor_pago(jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Dia a dia
-- ---------------------------------------------------------------------
-- t-escritorio: caixas pelo closedAt; compras (notas_entrada não canceladas) pela emissão;
-- contas a pagar pagas pelo dataPagamento; saídas = sangria manual (sem origin: fica fora
-- o automático — parcial, fiado, troco, cofre). Só os dias que têm algo.
create or replace function public.escritorio_dia_a_dia(p_tenant text, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini date;
  v_prox date;
  v_formas jsonb;
begin
  perform public._escritorio_pode(p_tenant);
  if p_mes is null then raise exception 'mes invalido'; end if;
  v_ini := date_trunc('month', p_mes)::date;
  v_prox := (v_ini + interval '1 month')::date;
  v_formas := public._escritorio_formas(p_tenant);

  return coalesce((
    with cx as (
      select public._escritorio_dia(e->>'closedAt') as dia, public._escritorio_ts(e->>'closedAt') as ord,
             jsonb_build_object(
               'caixaId', e->'caixaId', 'abertoEm', e->'openedAt', 'fechadoEm', e->'closedAt', 'fechadoPor', e->'closedBy',
               -- revisão final: porForma pelo nome da forma (a chave gravada é o método, ex. 'forma:x');
               -- dois métodos com o mesmo nome somam juntos
               'porForma', coalesce((
                 select jsonb_object_agg(f.nome, f.valor)
                 from (select coalesce(public._escritorio_forma_nome(kv.key, v_formas), 'Outro') as nome,
                              round(sum(public._escritorio_num(kv.value)), 2) as valor
                       from jsonb_each(case when jsonb_typeof(e->'porForma') = 'object' then e->'porForma' else '{}'::jsonb end) kv
                       group by 1) f), '{}'::jsonb),
               'esperado', e->'expectedAmount', 'contado', e->'countedAmount',
               'diferenca', e->'diff', 'semContagem', public._escritorio_verdade(e->'semContagem')) as obj
      from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:cashHistory')) e
      where jsonb_typeof(e) = 'object'),
    caixas as (
      select dia, jsonb_agg(obj order by ord) as lista from cx where dia >= v_ini and dia < v_prox group by dia),
    compras as (
      select (n.emissao at time zone 'America/Sao_Paulo')::date as dia, count(*) as qtd, round(coalesce(sum(n.valor), 0), 2) as total
      from public.notas_entrada n
      where n.tenant_id = p_tenant and n.situacao <> 'cancelada'
        and n.emissao >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
        and n.emissao < (v_prox::timestamp at time zone 'America/Sao_Paulo')
      group by 1),
    ct as (
      select public._escritorio_dia(e->>'dataPagamento') as dia, public._escritorio_valor_pago(e) as valor
      from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:contas')) e
      where jsonb_typeof(e) = 'object' and e->>'tipo' = 'pagar' and public._escritorio_verdade(e->'pago')),
    contas as (
      select dia, count(*) as qtd, round(sum(valor), 2) as total from ct where dia >= v_ini and dia < v_prox group by dia),
    sd as (
      select public._escritorio_dia(e->>'at') as dia, public._escritorio_ts(e->>'at') as ord, e->>'id' as id,
             jsonb_build_object('at', e->'at', 'tipo', 'sangria', 'categoria', nullif(e->>'categoria', ''), 'pessoa', nullif(e->>'pessoa', ''),
               'descricao', coalesce(nullif(e->>'description', ''), nullif(e->>'reason', '')), 'valor', public._escritorio_num(e->'amount'),
               'forma', public._escritorio_forma_nome(e->>'method', v_formas)) as obj
      from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:cashMovements')) e
      where jsonb_typeof(e) = 'object' and e->>'type' = 'sangria' and coalesce(e->>'origin', '') = ''),
    saidas as (
      select dia, jsonb_agg(obj order by ord, id) as lista from sd where dia >= v_ini and dia < v_prox group by dia),
    dias as (
      select dia from caixas union select dia from compras union select dia from contas union select dia from saidas)
    select jsonb_agg(jsonb_build_object(
             'dia', to_char(d.dia, 'YYYY-MM-DD'),
             'caixas', coalesce(cx2.lista, '[]'::jsonb),
             'compras', jsonb_build_object('qtd', coalesce(co.qtd, 0), 'total', coalesce(co.total, 0)),
             'contasPagas', jsonb_build_object('qtd', coalesce(ca.qtd, 0), 'total', coalesce(ca.total, 0)),
             'saidas', coalesce(sa.lista, '[]'::jsonb))
           order by d.dia)
    from dias d
    left join caixas cx2 on cx2.dia = d.dia
    left join compras co on co.dia = d.dia
    left join contas ca on ca.dia = d.dia
    left join saidas sa on sa.dia = d.dia
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.escritorio_dia_a_dia(text, date) from public, anon;
grant execute on function public.escritorio_dia_a_dia(text, date) to authenticated;

-- ---------------------------------------------------------------------
-- Compras
-- ---------------------------------------------------------------------
-- t-escritorio: notas não canceladas com emissão no mês. O recibo e o XML não saem aqui
-- (só temRecibo/temXml); abrem um por vez em escritorio_compra_arquivo. Pagamentos = contas
-- pagas ligadas à nota (ids em pagamento_contas ou notaChave igual à chave da nota).
create or replace function public.escritorio_compras(p_tenant text, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini date;
  v_prox date;
  v_contas jsonb;
  v_formas jsonb;
begin
  perform public._escritorio_pode(p_tenant);
  if p_mes is null then raise exception 'mes invalido'; end if;
  v_ini := date_trunc('month', p_mes)::date;
  v_prox := (v_ini + interval '1 month')::date;
  v_contas := public._escritorio_bloco(p_tenant, 'cantina2:contas');
  v_formas := public._escritorio_formas(p_tenant);

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', n.id, 'origem', n.origem, 'fornecedor', n.emitente_nome, 'emissao', n.emissao, 'valor', n.valor,
             'conferida', n.conferida_em is not null,
             'temRecibo', coalesce(n.recibo, '') <> '',
             'temXml', coalesce(n.xml, '') <> '',
             'pagamentos', coalesce((
               select jsonb_agg(jsonb_build_object(
                        'forma', public._escritorio_forma_nome(c->>'formaPagamento', v_formas), 'valor', public._escritorio_valor_pago(c),
                        'data', nullif(c->>'dataPagamento', ''))
                      order by c->>'dataPagamento', c->>'id')
               from jsonb_array_elements(v_contas) c
               where jsonb_typeof(c) = 'object' and c->>'tipo' = 'pagar' and public._escritorio_verdade(c->'pago')
                 and ((jsonb_typeof(n.pagamento_contas) = 'array' and n.pagamento_contas ? (c->>'id'))
                      or c->>'notaChave' = n.chave)
             ), '[]'::jsonb))
           order by n.emissao, n.id)
    from public.notas_entrada n
    where n.tenant_id = p_tenant and n.situacao <> 'cancelada'
      and n.emissao >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
      and n.emissao < (v_prox::timestamp at time zone 'America/Sao_Paulo')
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.escritorio_compras(text, date) from public, anon;
grant execute on function public.escritorio_compras(text, date) to authenticated;

-- t-escritorio: só a nota do próprio tenant conferido (tenant_id = p_tenant); id de nota de
-- outro tenant devolve null, nunca o conteúdo.
create or replace function public.escritorio_compra_arquivo(p_tenant text, p_nota uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v jsonb;
begin
  perform public._escritorio_pode(p_tenant);
  select jsonb_build_object('recibo', nullif(n.recibo, ''), 'xml', nullif(n.xml, '')) into v
  from public.notas_entrada n
  where n.id = p_nota and n.tenant_id = p_tenant;
  return v;
end;
$function$;
revoke all on function public.escritorio_compra_arquivo(text, uuid) from public, anon;
grant execute on function public.escritorio_compra_arquivo(text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Pagamentos
-- ---------------------------------------------------------------------
-- t-escritorio: contas a pagar pagas no mês (dataPagamento), com categoria e grupo DRE pela
-- regra de contaGrupoDre (core/crud.js: o da categoria, senão o do pai) e fornecedor pelo
-- nome em `cantina2:fornecedores`; saídas manuais do caixa (sangria sem origin) do mês.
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

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c->'id', 'descricao', c->'descricao',
           'categoria', cat->>'nome',
           'grupoDre', case when cat is null then ''
                            else coalesce(nullif(cat->>'grupoDre', ''), nullif(pai->>'grupoDre', ''), '') end,
           'fornecedor', f->>'nome',
           'vencimento', nullif(c->>'vencimento', ''), 'dataPagamento', c->>'dataPagamento',
           'valorPago', public._escritorio_valor_pago(c))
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
           'valor', public._escritorio_num(e->'amount'), 'forma', public._escritorio_forma_nome(e->>'method', v_formas))
         order by public._escritorio_ts(e->>'at'), e->>'id'), '[]'::jsonb)
    into v_saidas
  from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:cashMovements')) e
  where jsonb_typeof(e) = 'object' and e->>'type' = 'sangria' and coalesce(e->>'origin', '') = ''
    and public._escritorio_dia(e->>'at') >= v_ini and public._escritorio_dia(e->>'at') < v_prox;

  return jsonb_build_object('contas', v_contas, 'saidas', v_saidas);
end;
$function$;
revoke all on function public.escritorio_pagamentos(text, date) from public, anon;
grant execute on function public.escritorio_pagamentos(text, date) to authenticated;

-- ---------------------------------------------------------------------
-- Funcionários
-- ---------------------------------------------------------------------
-- t-escritorio: por nome exato. Do caixa: sangria manual categoria 'funcionario' ou 'diaria'
-- (campo pessoa). Do salário: fiado pago com method 'salario', não estornado, pelo nome do
-- sócio em members (só o nome; nunca telefone nem CPF).
create or replace function public.escritorio_funcionarios(p_tenant text, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini date;
  v_prox date;
begin
  perform public._escritorio_pode(p_tenant);
  if p_mes is null then raise exception 'mes invalido'; end if;
  v_ini := date_trunc('month', p_mes)::date;
  v_prox := (v_ini + interval '1 month')::date;

  return coalesce((
    with l as (
      select coalesce(nullif(e->>'pessoa', ''), 'Sem nome') as pessoa, 'caixa' as origem, e->'at' as at,
             public._escritorio_ts(e->>'at') as ord, public._escritorio_num(e->'amount') as valor
      from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:cashMovements')) e
      where jsonb_typeof(e) = 'object' and e->>'type' = 'sangria' and coalesce(e->>'origin', '') = ''
        and e->>'categoria' in ('funcionario', 'diaria')
        and public._escritorio_dia(e->>'at') >= v_ini and public._escritorio_dia(e->>'at') < v_prox
      union all
      select m.name, 'salario', to_jsonb(d.at), d.at, d.value
      from public.member_debt_entries d
      join public.members m on m.id = d.member_id and m.tenant_id = d.tenant_id
      where d.tenant_id = p_tenant and d.type = 'payment' and d.method = 'salario' and not d.reversed
        and d.at >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
        and d.at < (v_prox::timestamp at time zone 'America/Sao_Paulo')
    ),
    p as (
      select pessoa,
             round(coalesce(sum(valor) filter (where origem = 'caixa'), 0), 2) as caixa,
             round(coalesce(sum(valor) filter (where origem = 'salario'), 0), 2) as salario,
             jsonb_agg(jsonb_build_object('at', at, 'origem', origem, 'valor', valor) order by ord, origem) as lanc
      from l group by pessoa
    )
    select jsonb_agg(jsonb_build_object('pessoa', pessoa, 'saidasCaixa', caixa, 'descontadoSalario', salario, 'lancamentos', lanc)
                     order by pessoa)
    from p
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.escritorio_funcionarios(text, date) from public, anon;
grant execute on function public.escritorio_funcionarios(text, date) to authenticated;

-- ---------------------------------------------------------------------
-- Vendas
-- ---------------------------------------------------------------------
-- t-escritorio: mesma regra de receiptEntries (gestao/relatorios-comum.js). Venda que conta
-- como receita (closed, sem canceled, sem deliveryStatus 'cancelado', não apagada) entra no
-- dia de closedAt (senão openedAt) com cada pagamento > 0 que não seja fiado. Fiado recebido
-- entra pelo dia do pagamento, sem estorno e sem "crédito de troco"; o descontado do salário
-- vem marcado (salario: true), porque não entra dinheiro. NFC-e de produção emitida no mês.
-- O método é normalizado (normalizarMetodo) antes do rótulo, para 'Dinheiro' e 'dinheiro'
-- somarem juntos.
create or replace function public.escritorio_vendas(p_tenant text, p_mes date)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_ini date;
  v_prox date;
  v_formas jsonb;
  v_dias jsonb;
  v_fiado jsonb;
  v_nfce jsonb;
begin
  perform public._escritorio_pode(p_tenant);
  if p_mes is null then raise exception 'mes invalido'; end if;
  v_ini := date_trunc('month', p_mes)::date;
  v_prox := (v_ini + interval '1 month')::date;
  v_formas := public._escritorio_formas(p_tenant);

  with vd as (
    select public._escritorio_dia(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''))) as dia, s.data
    from public.sales s
    where s.tenant_id = p_tenant and s.deleted_at is null and s.status = 'closed'
      and coalesce(s.data->>'deliveryStatus', '') <> 'cancelado'
      and not public._escritorio_verdade(s.data->'canceled')
      -- corte barato antes do cálculo do dia: o dia em Brasília fica a no máximo 1 dia do texto ISO
      and left(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', '')), 10)
          between to_char(v_ini - 1, 'YYYY-MM-DD') and to_char(v_prox, 'YYYY-MM-DD')
  ),
  pg as (
    select vd.dia, public._escritorio_metodo(p->>'method') as m, public._escritorio_num(p->'amount') as valor
    from vd
    cross join lateral jsonb_array_elements(case when jsonb_typeof(vd.data->'payments') = 'array' then vd.data->'payments' else '[]'::jsonb end) p
    where vd.dia >= v_ini and vd.dia < v_prox and jsonb_typeof(p) = 'object'
  ),
  porforma as (
    select dia, coalesce(public._escritorio_forma_nome(m, v_formas), 'Outro') as rotulo, sum(valor) as valor
    from pg where valor > 0 and not public._escritorio_eh_fiado(m, v_formas)
    group by 1, 2
  )
  select coalesce(jsonb_agg(jsonb_build_object('dia', to_char(dia, 'YYYY-MM-DD'), 'porForma', formas, 'total', total) order by dia), '[]'::jsonb)
    into v_dias
  from (select dia, jsonb_object_agg(rotulo, round(valor, 2)) as formas, round(sum(valor), 2) as total from porforma group by dia) x;

  select coalesce(jsonb_agg(jsonb_build_object('dia', to_char(dia, 'YYYY-MM-DD'), 'forma', forma, 'valor', valor, 'salario', salario)
                            order by dia, salario desc, forma), '[]'::jsonb)
    into v_fiado
  from (
    select (d.at at time zone 'America/Sao_Paulo')::date as dia,
           case when d.method = 'salario' then 'Descontado do salário'
                else public._escritorio_rotulo(public._escritorio_metodo(d.method), v_formas) end as forma,
           d.method is not distinct from 'salario' as salario,
           round(sum(d.value), 2) as valor
    from public.member_debt_entries d
    where d.tenant_id = p_tenant and d.type = 'payment' and not d.reversed and d.value > 0
      and coalesce(d.reason, '') !~* 'crédito de troco'
      and d.at >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
      and d.at < (v_prox::timestamp at time zone 'America/Sao_Paulo')
    group by 1, 2, 3
  ) x;

  select jsonb_build_object(
           'autorizadas', count(*) filter (where n.status = 'autorizada'),
           'canceladas', count(*) filter (where n.status = 'cancelada'),
           'valorAutorizado', round(coalesce(sum(n.valor) filter (where n.status = 'autorizada'), 0), 2))
    into v_nfce
  from public.nfce_notas n
  where n.tenant_id = p_tenant and n.ambiente = 1
    and n.created_at >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
    and n.created_at < (v_prox::timestamp at time zone 'America/Sao_Paulo');

  return jsonb_build_object('dias', v_dias, 'fiadoRecebido', v_fiado, 'nfce', v_nfce);
end;
$function$;
revoke all on function public.escritorio_vendas(text, date) from public, anon;
grant execute on function public.escritorio_vendas(text, date) to authenticated;

commit;

-- =====================================================================
-- ROLLBACK (manual; antes, volte o site da página do escritório)
-- =====================================================================
-- drop function if exists public.escritorio_vendas(text, date);
-- drop function if exists public.escritorio_funcionarios(text, date);
-- drop function if exists public.escritorio_pagamentos(text, date);
-- drop function if exists public.escritorio_compra_arquivo(text, uuid);
-- drop function if exists public.escritorio_compras(text, date);
-- drop function if exists public.escritorio_dia_a_dia(text, date);
-- drop function if exists public._escritorio_valor_pago(jsonb);
-- drop function if exists public._escritorio_eh_fiado(text, jsonb);
-- drop function if exists public._escritorio_forma_nome(text, jsonb);
-- drop function if exists public._escritorio_rotulo(text, jsonb);
-- drop function if exists public._escritorio_formas(text);
-- drop function if exists public._escritorio_metodo(text);
-- drop function if exists public._escritorio_dia(text);
-- drop function if exists public._escritorio_ts(text);
-- drop function if exists public._escritorio_verdade(jsonb);
-- drop function if exists public._escritorio_num(jsonb);
-- drop function if exists public._escritorio_bloco(text, text);
