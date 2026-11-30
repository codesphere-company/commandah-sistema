-- =====================================================================
-- 20261207000000 — escritório contábil, etapa 2: Conferência montada no servidor (t-escritorio)
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-11-29-escritorio-contabil-design.md. O escritório vê a
-- Conferência de pagamentos do mês do cliente (escritorio_conferencia), montada aqui com as
-- MESMAS chaves que a tela grava em payment_checks, para a marcação da próxima etapa bater.
--
-- Espelho exato de gestao/conferencia.js (chaveDoPagamento, conferenciaConfere,
-- conferenciaTaxaDaLinha, conferenciaLinhasDoPeriodo) e de core/formas.js (normalizarMetodo,
-- listaDeFormas/formaPorMetodo, liquidoDoPagamento, dataPrevista), com o período = mês inteiro:
--   * Venda que conta como receita (saleCountsAsRevenue: closed, sem canceled, sem
--     deliveryStatus 'cancelado'; não apagada): cada pagamento > 0, não estornado, de forma
--     que confere. Chave 'venda:<id>:<method como gravado>:<índice + reaberturas*1000>'; o
--     índice entre pagamentos do mesmo method conta TODOS, inclusive os estornados. Pagamento
--     com partialId vira 'parcial:<partialId>'. at = p.at, senão closedAt, senão openedAt.
--   * Comanda aberta e não cancelada: só os partialPayments, chave 'parcial:<id>',
--     at = p.at senão openedAt.
--   * Fiado recebido (member_debt_entries type 'payment', method <> 'salario', não estornado,
--     valor > 0, forma que confere): chave 'fiado:<id>'.
--   * Confere: forma da lista com confere 'admin' e tipo que não é dinheiro nem fiado; sem
--     forma, confere, exceto dinheiro/fiado/salario/vazio.
--   * Dia = dia em Brasília; entra se o dia de at está no mês.
--   * Valores em double precision, na mesma ordem de contas do site (Math.round(x*100)/100 =
--     floor(x*100 + 0.5)/100), para centavo nenhum divergir da tela.
--   * Situação e nota vêm de payment_checks pela chave (sem linha = 'a_conferir').
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- Auxiliares internas (sem grant)
-- ---------------------------------------------------------------------

-- listaDeFormas + formaPorMetodo (core/formas.js) com o objeto inteiro de cada forma, como o
-- site monta: a primeira entrada com aquele method (inicial, item com method ou item antigo
-- só com nome → 'outro:Nome', tipo outros, confere ninguem) recebe por cima, na ordem, os
-- campos dos itens com o mesmo method que vêm depois (o "..." do site). Mapa {method: forma}.
create or replace function public._escritorio_formas_completas(p_tenant text)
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
revoke all on function public._escritorio_formas_completas(text) from public, anon, authenticated, service_role;

-- conferenciaConfere (gestao/conferencia.js). p_raw = method como gravado (null se não é texto).
create or replace function public._escritorio_confere(p_raw text, p_formas jsonb)
returns boolean
language sql
immutable
set search_path to ''
as $function$
  select case
    when public._escritorio_metodo(p_raw) in ('dinheiro', 'fiado', 'salario', '') then false
    else coalesce(
      -- forma sem 'confere' não confere (no site, f.confere==='admin' dá false): nunca null aqui
      (select coalesce(f->'confere' = '"admin"'::jsonb, false)
              and f->'tipo' is distinct from '"dinheiro"'::jsonb
              and f->'tipo' is distinct from '"fiado"'::jsonb
       from (select coalesce(p_formas->public._escritorio_metodo(p_raw), p_formas->p_raw) as f) x
       where f is not null),
      true)
  end;
$function$;
revoke all on function public._escritorio_confere(text, jsonb) from public, anon, authenticated, service_role;

-- Math.round(x*100)/100 do site, em double precision (mesmo resultado, centavo a centavo).
create or replace function public._escritorio_centavos(x double precision)
returns double precision
language sql
immutable
set search_path to ''
as $function$
  select floor(x * 100 + 0.5) / 100;
$function$;
revoke all on function public._escritorio_centavos(double precision) from public, anon, authenticated, service_role;

-- Uma linha da Conferência: valor, taxa, líquido e data prevista (conferenciaTaxaDaLinha +
-- liquidoDoPagamento + dataPrevista). Taxa/prazo ausente, não numérico ou <= 0 vale 0.
create or replace function public._escritorio_conf_linha(
  p_chave text, p_at text, p_valor double precision, p_raw text, p_origem text, p_quem text,
  p_taxa double precision, p_prazo double precision, p_formas jsonb)
returns jsonb
language sql
stable
set search_path to ''
as $function$
  with t as (
    select case when p_taxa > 0 then p_taxa else 0 end as pct,
           case when p_prazo > 0 then floor(p_prazo)::int else 0 end as prazo),
  x as (select public._escritorio_centavos(p_valor * t.pct / 100) as taxa, t.prazo from t)
  select jsonb_build_object(
    'chave', p_chave, 'at', p_at, 'valor', p_valor,
    'method', public._escritorio_metodo(p_raw),
    'forma', public._escritorio_rotulo(p_raw, p_formas),
    'origem', p_origem, 'quem', p_quem,
    'taxa', x.taxa, 'liquido', public._escritorio_centavos(p_valor - x.taxa),
    'previsto', coalesce(to_char(public._escritorio_dia(p_at) + x.prazo, 'YYYY-MM-DD'), ''))
  from x;
$function$;
revoke all on function public._escritorio_conf_linha(text, text, double precision, text, text, text, double precision, double precision, jsonb)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Conferência do mês
-- ---------------------------------------------------------------------
create or replace function public.escritorio_conferencia(p_tenant text, p_mes date)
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
  v_formas := public._escritorio_formas_completas(p_tenant);

  return coalesce((
    with vd as (
      select s.id, s.data,
             s.data->>'status' = 'open' and not public._escritorio_verdade(s.data->'canceled') as aberta,
             s.data->>'status' = 'closed' and coalesce(s.data->>'deliveryStatus', '') <> 'cancelado'
               and not public._escritorio_verdade(s.data->'canceled') as receita,
             'Comanda #' || case when public._escritorio_verdade(s.data->'orderNumber') then s.data->>'orderNumber' else s.id end as origem,
             coalesce(nullif(s.data->>'operatorName', ''), '') as quem_venda,
             case when jsonb_typeof(s.data->'reopenHistory') = 'array' then jsonb_array_length(s.data->'reopenHistory') else 0 end as reab
      from public.sales s
      where s.tenant_id = p_tenant and s.deleted_at is null
        -- corte barato: o pagamento acontece até o fechamento, então venda fechada antes do mês
        -- (com 2 dias de folga para fuso e relógio do aparelho) não tem pagamento no mês.
        and (s.data->>'status' <> 'closed' or coalesce(nullif(s.data->>'closedAt', ''), '') = ''
             or left(s.data->>'closedAt', 10) >= to_char(v_ini - 2, 'YYYY-MM-DD'))
    ),
    pg as (
      -- comanda aberta: só os parciais
      select 'parcial:' || coalesce(p->>'id', '') as chave,
             coalesce(case when public._escritorio_verdade(p->'at') then p->>'at' end, vd.data->>'openedAt') as at,
             p, vd.origem, vd.quem_venda
      from vd cross join lateral jsonb_array_elements(
             case when jsonb_typeof(vd.data->'partialPayments') = 'array' then vd.data->'partialPayments' else '[]'::jsonb end) p
      where vd.aberta and jsonb_typeof(p) = 'object'
      union all
      -- venda fechada: índice entre pagamentos do mesmo method (todos, inclusive estornados)
      select case when public._escritorio_verdade(q.p->'partialId') then 'parcial:' || (q.p->>'partialId')
                  else 'venda:' || q.id || ':' || coalesce(q.p->>'method', 'undefined') || ':' || ((q.i - 1) + q.reab * 1000)::text end,
             coalesce(case when public._escritorio_verdade(q.p->'at') then q.p->>'at' end,
                      case when public._escritorio_verdade(q.data->'closedAt') then q.data->>'closedAt' end,
                      q.data->>'openedAt'),
             q.p, q.origem, q.quem_venda
      from (
        select vd.id, vd.data, vd.origem, vd.quem_venda, vd.reab, x.p,
               row_number() over (partition by vd.id, x.p->>'method' order by x.ord) as i
        from vd cross join lateral jsonb_array_elements(
               case when jsonb_typeof(vd.data->'payments') = 'array' then vd.data->'payments' else '[]'::jsonb end) with ordinality x(p, ord)
        where vd.receita and jsonb_typeof(x.p) = 'object'
      ) q
    ),
    lv as (
      select pg.chave, pg.at, pg.origem,
             coalesce(nullif(pg.p->>'operatorName', ''), pg.quem_venda) as quem,
             case when jsonb_typeof(pg.p->'method') = 'string' then pg.p->>'method' end as raw,
             public._escritorio_centavos(public._escritorio_num(pg.p->'amount')::double precision) as valor,
             public._escritorio_num(pg.p->'taxaPct')::double precision as taxa,
             public._escritorio_num(pg.p->'prazoDias')::double precision as prazo
      from pg
      where not public._escritorio_verdade(pg.p->'reversed')
    ),
    linhas as (
      select public._escritorio_conf_linha(lv.chave, lv.at, lv.valor, lv.raw, lv.origem, lv.quem, lv.taxa, lv.prazo, v_formas) as l
      from lv
      where lv.valor > 0 and public._escritorio_confere(lv.raw, v_formas)
        and public._escritorio_dia(lv.at) >= v_ini and public._escritorio_dia(lv.at) < v_prox
      union all
      select public._escritorio_conf_linha(
               'fiado:' || d.id, to_jsonb(d.at) #>> '{}', public._escritorio_centavos(d.value::double precision), d.method,
               'Fiado — ' || coalesce(m.name, 'cliente'), coalesce(d.created_by, ''),
               coalesce(d.taxa_pct, 0)::double precision, coalesce(d.prazo_dias, 0)::double precision, v_formas)
      from public.member_debt_entries d
      left join public.members m on m.id = d.member_id and m.tenant_id = d.tenant_id
      where d.tenant_id = p_tenant and d.type = 'payment' and d.method <> 'salario' and not d.reversed
        and d.at >= (v_ini::timestamp at time zone 'America/Sao_Paulo')
        and d.at < (v_prox::timestamp at time zone 'America/Sao_Paulo')
        and public._escritorio_centavos(d.value::double precision) > 0
        and public._escritorio_confere(d.method, v_formas)
    )
    select jsonb_agg(
             l || jsonb_build_object('situacao', coalesce(pc.status, 'a_conferir'), 'nota', pc.note)
             order by public._escritorio_ts(l->>'at') desc nulls last, l->>'chave')
    from linhas
    left join public.payment_checks pc on pc.tenant_id = p_tenant and pc.payment_key = linhas.l->>'chave'
  ), '[]'::jsonb);
end;
$function$;
revoke all on function public.escritorio_conferencia(text, date) from public, anon;
grant execute on function public.escritorio_conferencia(text, date) to authenticated;

commit;

-- =====================================================================
-- ROLLBACK (manual; antes, volte o site da página do escritório)
-- =====================================================================
-- drop function if exists public.escritorio_conferencia(text, date);
-- drop function if exists public._escritorio_conf_linha(text, text, double precision, text, text, text, double precision, double precision, jsonb);
-- drop function if exists public._escritorio_centavos(double precision);
-- drop function if exists public._escritorio_confere(text, jsonb);
-- drop function if exists public._escritorio_formas_completas(text);
