-- =====================================================================
-- 20270103010000 — app do dono, números do dia (t-dono, 10/12/2026)
-- =====================================================================
-- Spec: docs/superpowers/specs/2026-12-10-app-do-dono-design.md ("Definições dos números").
-- A página /dono/ lê tudo pronto daqui; nada de baixar vendas para o celular.
--
-- dono_resumo(p_tenant, p_agora)        todos os cartões de hoje num jsonb só
-- dono_mais_vendidos(p_tenant, p_agora)  a lista completa do cartão "Mais vendidos"
--
-- Regras (t-dono):
-- * Dia do estabelecimento: de virada:00 do dia D até virada:00 de D+1, em Brasília
--   (dono_config.virada_hora, padrão 5). Vale só para a página do dono.
-- * Vendido/Pedidos/Formas/Mais vendidos = conta do Resumo do Dia (gestao/relatorios.js):
--   venda conta = saleCountsAsRevenue (status closed, sem deliveryStatus cancelado, sem
--   canceled), momento = closedAt||openedAt, Vendido = soma de total, formas = soma dos
--   payments por método (somaPorMetodo). Com virada 0 bate com o Resumo.
-- * Comandas abertas: de qualquer dia; valor = itens não cancelados menos parciais não
--   estornados (sem taxa de serviço nem crédito do sócio: o celular não tem esses dados).
-- * Esperado na gaveta: a conta de renderCaixaAberto (operacao/caixa.js) para o admin.
-- * Dado fora do formato (número em texto ruim, data inválida) vale 0 / fica de fora,
--   como no site (_escritorio_num, _escritorio_ts); nunca derruba a leitura.
--
-- RETESTE (bancada): node db/t-dono-resumo.js
-- =====================================================================
begin;

-- Dia do estabelecimento de um instante (internas, sem grant).
create or replace function public._dono_dia(p_ts timestamptz, p_virada int)
returns date
language sql
stable
set search_path to ''
as $function$
  select ((p_ts at time zone 'America/Sao_Paulo') - make_interval(hours => p_virada))::date;
$function$;
revoke all on function public._dono_dia(timestamptz, int) from public, anon, authenticated, service_role;

-- Início (em instante) de um dia do estabelecimento.
create or replace function public._dono_inicio(p_dia date, p_virada int)
returns timestamptz
language sql
stable
set search_path to ''
as $function$
  select (p_dia::timestamp + make_interval(hours => p_virada)) at time zone 'America/Sao_Paulo';
$function$;
revoke all on function public._dono_inicio(date, int) from public, anon, authenticated, service_role;

-- Lista de um campo jsonb (array) ou vazia.
create or replace function public._dono_lista(v jsonb)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
  select case when jsonb_typeof(v) = 'array' then v else '[]'::jsonb end;
$function$;
revoke all on function public._dono_lista(jsonb) from public, anon, authenticated, service_role;

-- Itens vendidos (não cancelados) das vendas que contam no intervalo + das comandas abertas
-- do intervalo (como o "Mais vendidos do dia" do Resumo). qtd em kg na venda por peso.
-- Ordem: valor desc, nome sem acento (o banco ordena Á depois de Z). Sem checagem de acesso: só as funções públicas abaixo chamam.
create or replace function public._dono_itens(p_tenant text, p_ini timestamptz, p_fim timestamptz)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  with vd as (
    select s.data, public._escritorio_ts(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''))) mom
      from public.sales s
     where s.tenant_id = p_tenant and s.deleted_at is null
       and not public._escritorio_verdade(s.data->'canceled')
       and (s.status = 'closed' and coalesce(s.data->>'deliveryStatus', '') <> 'cancelado'
            or s.status = 'open' and s.data->>'type' = 'comanda')
       and left(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''), ''), 10)
           between to_char(p_ini - interval '1 day', 'YYYY-MM-DD') and to_char(p_fim + interval '1 day', 'YYYY-MM-DD')
  ), it as (
    select coalesce(nullif(i->>'name', ''), 'Sem nome') nome,
           case when jsonb_typeof(i->'weight') = 'object' then public._escritorio_num(i->'weight'->'kg')
                else public._escritorio_num(i->'qty') end qtd,
           public._escritorio_num(i->'qty') * public._escritorio_num(i->'price') valor
      from vd cross join lateral jsonb_array_elements(public._dono_lista(vd.data->'items')) i
     where vd.mom >= p_ini and vd.mom < p_fim
       and jsonb_typeof(i) = 'object' and not public._escritorio_verdade(i->'canceled')
  )
  select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'qtd', qtd, 'valor', valor) order by valor desc, public._escritorio_metodo(nome)), '[]'::jsonb)
    from (select nome, round(sum(qtd), 3) qtd, round(sum(valor), 2) valor from it group by nome) x;
$function$;
revoke all on function public._dono_itens(text, timestamptz, timestamptz) from public, anon, authenticated, service_role;

create or replace function public.dono_mais_vendidos(p_tenant text, p_agora timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_virada int;
  v_dia date;
begin
  perform public._dono_pode(p_tenant);
  v_virada := public._dono_virada(p_tenant);
  v_dia := public._dono_dia(p_agora, v_virada);
  return public._dono_itens(p_tenant, public._dono_inicio(v_dia, v_virada), public._dono_inicio(v_dia + 1, v_virada));
end;
$function$;
revoke all on function public.dono_mais_vendidos(text, timestamptz) from public, anon;
grant execute on function public.dono_mais_vendidos(text, timestamptz) to authenticated;

create or replace function public.dono_resumo(p_tenant text, p_agora timestamptz default now())
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_virada int;
  v_dia date;
  v_ini timestamptz;
  v_fim timestamptz;
  v_mes_ini date;
  v_corte timestamptz;
  v_formas jsonb;
  v_settings jsonb;
  v_nomes jsonb;
  v_por_operador boolean;
  v_hoje jsonb;
  v_ontem numeric;
  v_abertas jsonb;
  v_formas_dia jsonb;
  v_garcom jsonb;
  v_semana jsonb;
  v_mes numeric;
  v_canc jsonb;
  v_desc jsonb;
  v_estornos jsonb;
  v_dif jsonb;
  v_caixas jsonb;
  v_sangrias jsonb;
  v_cofre numeric;
  v_fiado jsonb;
  v_movs jsonb;
  v_itens jsonb;
  v_vendas jsonb;
  v_por_dia jsonb;
begin
  perform public._dono_pode(p_tenant);
  v_virada := public._dono_virada(p_tenant);
  v_dia := public._dono_dia(p_agora, v_virada);
  v_ini := public._dono_inicio(v_dia, v_virada);
  v_fim := public._dono_inicio(v_dia + 1, v_virada);
  v_mes_ini := date_trunc('month', v_dia)::date;
  v_corte := public._dono_inicio(least(v_dia - 6, v_mes_ini), v_virada);
  v_formas := public._escritorio_formas(p_tenant);
  select a.value into v_settings from public.app_data a where a.tenant_id = p_tenant and a.key = 'cantina2:settings';
  v_settings := case when jsonb_typeof(v_settings) = 'object' then v_settings else '{}'::jsonb end;
  v_por_operador := coalesce(jsonb_typeof(v_settings->'caixaPorOperador') = 'boolean' and (v_settings->>'caixaPorOperador')::boolean, false);
  -- Nome do caixa pelo id (listaDeCaixas, core/caixa-multiaparelho.js): da configuração, senão o padrão.
  select coalesce(jsonb_object_agg(e->>'id', coalesce(nullif(btrim(e->>'nome'), ''), e->>'id')), '{}'::jsonb)
    into v_nomes
    from jsonb_array_elements(public._dono_lista(v_settings->'caixas')) e
   where jsonb_typeof(e) = 'object' and jsonb_typeof(e->'id') = 'string' and e->>'id' <> '';
  if v_nomes = '{}'::jsonb then v_nomes := '{"cx1":"Caixa 1","cx2":"Caixa 2"}'::jsonb; end if;
  v_movs := public._escritorio_bloco(p_tenant, 'cantina2:cashMovements');

  -- Total por dia do estabelecimento desde o corte (7 dias ou início do mês): só closedAt e total.
  select coalesce(jsonb_object_agg(to_char(dia, 'YYYY-MM-DD'), valor), '{}'::jsonb)
    into v_por_dia
    from (select public._dono_dia(x.mom, v_virada) dia, round(sum(x.total), 2) valor
            from (select public._escritorio_ts(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''))) mom,
                         public._escritorio_num(s.data->'total') total
                    from public.sales s
                   where s.tenant_id = p_tenant and s.deleted_at is null and s.status = 'closed'
                     and coalesce(s.data->>'deliveryStatus', '') <> 'cancelado'
                     and not public._escritorio_verdade(s.data->'canceled')
                     and left(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''), ''), 10)
                         >= to_char(v_corte - interval '1 day', 'YYYY-MM-DD')) x
           where x.mom >= v_corte and x.mom < v_fim
           group by 1) d;

  -- Vendas que contam (saleCountsAsRevenue) de ontem e hoje, lidas uma vez para os cartões do dia.
  select coalesce(jsonb_agg(jsonb_build_object('d', x.data, 'm', x.mom)), '[]'::jsonb)
    into v_vendas
    from (select s.data, public._escritorio_ts(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''))) mom
            from public.sales s
           where s.tenant_id = p_tenant and s.deleted_at is null and s.status = 'closed'
             and coalesce(s.data->>'deliveryStatus', '') <> 'cancelado'
             and not public._escritorio_verdade(s.data->'canceled')
             and left(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''), ''), 10)
                 >= to_char(v_ini - interval '2 days', 'YYYY-MM-DD')) x
   where x.mom >= v_ini - interval '1 day' and x.mom < v_fim;

  select jsonb_build_object('vendido', round(coalesce(sum(public._escritorio_num(data->'total')), 0), 2), 'pedidos', count(*))
    into v_hoje from (select z->'d' as data, (z->>'m')::timestamptz as mom from jsonb_array_elements(v_vendas) z) v where mom >= v_ini and mom < v_fim;
  select round(coalesce(sum(public._escritorio_num(data->'total')), 0), 2)
    into v_ontem from (select z->'d' as data, (z->>'m')::timestamptz as mom from jsonb_array_elements(v_vendas) z) v where mom >= v_ini - interval '1 day' and mom < p_agora - interval '1 day';

  -- Formas (somaPorMetodo), pelo nome; dois métodos com o mesmo nome somam juntos.
  select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'valor', valor) order by valor desc, public._escritorio_metodo(nome)), '[]'::jsonb)
    into v_formas_dia
    from (select coalesce(public._escritorio_forma_nome(p->>'method', v_formas), 'Outro') nome,
                 round(sum(public._escritorio_num(p->'amount')), 2) valor
            from (select z->'d' as data, (z->>'m')::timestamptz as mom from jsonb_array_elements(v_vendas) z) v cross join lateral jsonb_array_elements(public._dono_lista(v.data->'payments')) p
           where v.mom >= v_ini and v.mom < v_fim and jsonb_typeof(p) = 'object'
           group by 1) x
   where valor <> 0;

  -- Por garçom: itens não cancelados, pelo garçom do item, senão da venda.
  select coalesce(jsonb_agg(jsonb_build_object('nome', nome, 'valor', valor) order by valor desc, public._escritorio_metodo(nome)), '[]'::jsonb)
    into v_garcom
    from (select coalesce(nullif(i->>'operatorName', ''), nullif(v.data->>'operatorName', ''), '—') nome,
                 round(sum(public._escritorio_num(i->'qty') * public._escritorio_num(i->'price')), 2) valor
            from (select z->'d' as data, (z->>'m')::timestamptz as mom from jsonb_array_elements(v_vendas) z) v cross join lateral jsonb_array_elements(public._dono_lista(v.data->'items')) i
           where v.mom >= v_ini and v.mom < v_fim and jsonb_typeof(i) = 'object'
             and not public._escritorio_verdade(i->'canceled')
           group by 1) x;

  -- Últimos 7 dias (hoje por último) e mês até hoje.
  select jsonb_agg(jsonb_build_object('dia', to_char(g.x, 'YYYY-MM-DD'),
                                      'valor', coalesce((v_por_dia->>to_char(g.x, 'YYYY-MM-DD'))::numeric, 0)) order by g.x)
    into v_semana
    from generate_series(v_dia - 6, v_dia, interval '1 day') g(x);
  select round(coalesce(sum(kv.value::text::numeric), 0), 2)
    into v_mes from jsonb_each(v_por_dia) kv where kv.key >= to_char(v_mes_ini, 'YYYY-MM-DD');

  -- Comandas abertas agora (qualquer dia).
  select jsonb_build_object('qtd', count(*), 'valor', round(coalesce(sum(
           (select coalesce(sum(public._escritorio_num(i->'qty') * public._escritorio_num(i->'price')), 0)
              from jsonb_array_elements(public._dono_lista(s.data->'items')) i
             where jsonb_typeof(i) = 'object' and not public._escritorio_verdade(i->'canceled'))
         - (select coalesce(sum(public._escritorio_num(p->'amount')), 0)
              from jsonb_array_elements(public._dono_lista(s.data->'partialPayments')) p
             where jsonb_typeof(p) = 'object' and not public._escritorio_verdade(p->'reversed'))), 0), 2))
    into v_abertas
    from public.sales s
   where s.tenant_id = p_tenant and s.deleted_at is null and s.status = 'open'
     and s.data->>'type' = 'comanda' and not public._escritorio_verdade(s.data->'canceled');

  -- Cancelamentos: itens cancelados no dia + vendas inteiras canceladas no dia sem item cancelado no dia.
  with base as (
    select s.data from public.sales s
     where s.tenant_id = p_tenant and s.deleted_at is null
       and (s.status = 'open' or left(coalesce(nullif(s.data->>'canceledAt', ''), nullif(s.data->>'closedAt', ''), ''), 10)
                                 >= to_char(v_ini - interval '1 day', 'YYYY-MM-DD'))
  ), itens as (
    select b.data venda, i, public._escritorio_ts(i->>'canceledAt') ts
      from base b cross join lateral jsonb_array_elements(public._dono_lista(b.data->'items')) i
     where jsonb_typeof(i) = 'object' and public._escritorio_verdade(i->'canceled')
  ), ev as (
    select ts, coalesce(nullif(i->>'canceledBy', ''), '—') por, coalesce(nullif(i->>'name', ''), 'Item') produto, venda,
           public._escritorio_num(i->'qty') * public._escritorio_num(i->'price') valor
      from itens where ts >= v_ini and ts < v_fim
    union all
    select public._escritorio_ts(coalesce(nullif(b.data->>'canceledAt', ''), b.data->>'closedAt')),
           coalesce(nullif(b.data->>'canceledBy', ''), '—'), 'Pedido inteiro', b.data, public._escritorio_num(b.data->'total')
      from base b
     where public._escritorio_verdade(b.data->'canceled')
       and public._escritorio_ts(coalesce(nullif(b.data->>'canceledAt', ''), b.data->>'closedAt')) >= v_ini
       and public._escritorio_ts(coalesce(nullif(b.data->>'canceledAt', ''), b.data->>'closedAt')) < v_fim
       and not exists (select 1 from itens x where x.venda->>'id' = b.data->>'id' and x.ts >= v_ini and x.ts < v_fim)
  )
  select jsonb_build_object(
           'qtd', (select count(*) from ev),
           'valor', (select round(coalesce(sum(valor), 0), 2) from ev),
           'porPessoa', coalesce((select jsonb_agg(jsonb_build_object('nome', por, 'qtd', q) order by q desc, por)
                                    from (select por, count(*) q from ev group by por) p), '[]'::jsonb),
           'ultimo', (select jsonb_build_object(
                               'hora', to_char(ts at time zone 'America/Sao_Paulo', 'HH24:MI'),
                               'produto', produto,
                               'onde', case when coalesce(venda->>'tableNumber', '') <> '' then 'Mesa ' || lpad(venda->>'tableNumber', 2, '0')
                                            when coalesce(venda->>'orderNumber', '') <> '' then 'Comanda #' || (venda->>'orderNumber')
                                            else null end,
                               'por', por)
                        from ev order by ts desc limit 1))
    into v_canc;

  -- Descontos: manual e cupom (desconto do colaborador e crédito do sócio ficam fora).
  select jsonb_build_object('qtd', count(*), 'valor', round(coalesce(sum(public._escritorio_num(data->'discount')), 0), 2))
    into v_desc from (select z->'d' as data, (z->>'m')::timestamptz as mom from jsonb_array_elements(v_vendas) z) v
   where mom >= v_ini and mom < v_fim and public._escritorio_num(data->'discount') > 0
     and data->>'discountKind' in ('manual', 'cupom');

  -- Estornos: parciais estornados (qualquer venda) + recebimentos de fiado estornados, no dia.
  with e as (
    select public._escritorio_num(p->'amount') valor
      from public.sales s cross join lateral jsonb_array_elements(public._dono_lista(s.data->'partialPayments')) p
     where s.tenant_id = p_tenant and s.deleted_at is null
       and (s.status = 'open' or left(coalesce(nullif(s.data->>'closedAt', ''), nullif(s.data->>'openedAt', ''), ''), 10)
                                 >= to_char(v_ini - interval '1 day', 'YYYY-MM-DD'))
       and jsonb_typeof(p) = 'object' and public._escritorio_verdade(p->'reversed')
       and public._escritorio_ts(p->>'reversedAt') >= v_ini and public._escritorio_ts(p->>'reversedAt') < v_fim
    union all
    select d.value from public.member_debt_entries d
     where d.tenant_id = p_tenant and d.reversed and d.reversed_at >= v_ini and d.reversed_at < v_fim
  )
  select jsonb_build_object('qtd', count(*), 'valor', round(coalesce(sum(valor), 0), 2)) into v_estornos from e;

  -- Caixa fechado com diferença: os do dia e o último antes do dia.
  with h as (
    select e, public._escritorio_ts(e->>'closedAt') ts
      from jsonb_array_elements(public._escritorio_bloco(p_tenant, 'cantina2:cashHistory')) e
     where jsonb_typeof(e) = 'object'
  ), sel as (
    select * from h where ts >= v_ini and ts < v_fim
    union all
    (select * from h where ts < v_ini order by ts desc limit 1)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'caixa', coalesce(v_nomes->>(e->>'caixaId'), 'Caixa'),
           'fechadoEm', e->'closedAt', 'fechadoPor', e->'closedBy',
           'diferenca', round(public._escritorio_num(e->'diff'), 2)) order by ts), '[]'::jsonb)
    into v_dif from sel where round(public._escritorio_num(e->'diff'), 2) <> 0;

  -- Caixas abertos e o esperado em dinheiro (renderCaixaAberto, para o admin).
  with t as (
    select ct.caixa_id, ct.turno s from public.cash_turnos ct
     where v_por_operador and ct.tenant_id = p_tenant and jsonb_typeof(ct.turno) = 'object'
       and coalesce(ct.turno->>'status', 'open') = 'open'
    union all
    select null, a.value from public.app_data a
     where not v_por_operador and a.tenant_id = p_tenant and a.key = 'cantina2:cashSession'
       and jsonb_typeof(a.value) = 'object' and coalesce(a.value->>'status', 'open') = 'open'
       and coalesce(a.value->>'openedAt', '') <> ''
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'nome', case when t.caixa_id is null then 'Caixa' else coalesce(v_nomes->>t.caixa_id, t.caixa_id) end,
           'abertoEm', t.s->'openedAt',
           'abertoPor', t.s->'operatorName',
           'esperadoDinheiro', round(
               public._escritorio_num(t.s->'openingAmount')
             + (select coalesce(sum(public._escritorio_num(p->'amount')), 0)
                  from public.sales v cross join lateral jsonb_array_elements(public._dono_lista(v.data->'payments')) p
                 where v.tenant_id = p_tenant and v.deleted_at is null and v.status = 'closed'
                   and coalesce(v.data->>'deliveryStatus', '') <> 'cancelado'
                   and not public._escritorio_verdade(v.data->'canceled')
                   -- corte barato (um dia de folga: closedAt e openedAt podem vir em fusos diferentes)
                   and left(coalesce(v.data->>'closedAt', ''), 10)
                       >= to_char(public._escritorio_ts(t.s->>'openedAt') - interval '1 day', 'YYYY-MM-DD')
                   and jsonb_typeof(p) = 'object' and not public._escritorio_verdade(p->'partial')
                   and (case when v_formas ? public._escritorio_metodo(p->>'method')
                             then v_formas->public._escritorio_metodo(p->>'method')->>'tipo' = 'dinheiro'
                             else public._escritorio_metodo(p->>'method') = 'dinheiro' end)
                   and (case when v_por_operador and coalesce(v.data->>'cashSessionId', '') <> ''
                             then v.data->>'cashSessionId' = t.s->>'id'
                             else public._escritorio_ts(v.data->>'closedAt') >= public._escritorio_ts(t.s->>'openedAt') end))
             + (select coalesce(sum(
                         case when m->>'origin' = 'parcial-estorno' or (coalesce(m->>'origin', '') not in ('parcial') and m->>'type' = 'sangria') then -1 else 1 end
                         * public._escritorio_num(m->'amount')), 0)
                  from jsonb_array_elements(v_movs) m
                 where jsonb_typeof(m) = 'object' and m->>'cashSessionId' = t.s->>'id'
                   and coalesce(nullif(public._escritorio_metodo(m->>'method'), ''), 'dinheiro') = 'dinheiro'
                   and (m->>'origin' in ('parcial', 'parcial-estorno') or m->>'type' in ('suprimento', 'sangria'))),
             2)) order by t.s->>'openedAt'), '[]'::jsonb)
    into v_caixas from t;

  -- Sangrias manuais do dia (sem origin: fica fora o automático — parcial, fiado, troco, cofre).
  select jsonb_build_object('qtd', count(*), 'valor', round(coalesce(sum(public._escritorio_num(m->'amount')), 0), 2))
    into v_sangrias
    from jsonb_array_elements(v_movs) m
   where jsonb_typeof(m) = 'object' and m->>'type' = 'sangria' and coalesce(m->>'origin', '') = ''
     and public._escritorio_ts(m->>'at') >= v_ini and public._escritorio_ts(m->>'at') < v_fim;

  -- Cofre: só o saldo, e só se o estabelecimento usa.
  if exists (select 1 from public.cash_cofre c where c.tenant_id = p_tenant) then
    v_cofre := round(public.cash_cofre_saldo(p_tenant), 2);
  end if;

  -- Fiado recebido no dia (Resumo do Dia: fiado e descontado do salário separados).
  select jsonb_build_object(
           'fiado', round(coalesce(sum(d.value) filter (where d.method is distinct from 'salario'), 0), 2),
           'salario', round(coalesce(sum(d.value) filter (where d.method = 'salario'), 0), 2))
    into v_fiado
    from public.member_debt_entries d
   where d.tenant_id = p_tenant and d.type = 'payment' and not d.reversed and d.at >= v_ini and d.at < v_fim;

  v_itens := public._dono_itens(p_tenant, v_ini, v_fim);

  return jsonb_build_object(
    'nome', (select o.business_name from public.tenant_owners o where o.tenant_id = p_tenant),
    'agora', p_agora,
    'virada', v_virada,
    'dia', to_char(v_dia, 'YYYY-MM-DD'),
    'vendido', v_hoje->'vendido',
    'pedidos', v_hoje->'pedidos',
    'ticket', case when (v_hoje->>'pedidos')::int > 0 then round((v_hoje->>'vendido')::numeric / (v_hoje->>'pedidos')::int, 2) else 0 end,
    'ontemNestaHora', v_ontem,
    'abertas', v_abertas,
    'atencao', jsonb_build_object('cancelamentos', v_canc, 'descontos', v_desc, 'estornos', v_estornos, 'caixasComDiferenca', v_dif),
    'caixas', v_caixas,
    'sangrias', v_sangrias,
    'cofre', v_cofre,
    'formas', v_formas_dia,
    'fiadoRecebido', v_fiado,
    'maisVendidos', coalesce((select jsonb_agg(x) from (select x from jsonb_array_elements(v_itens) with ordinality g(x, o) order by o limit 3) y), '[]'::jsonb),
    'porGarcom', v_garcom,
    'semana', v_semana,
    'mes', v_mes);
end;
$function$;
revoke all on function public.dono_resumo(text, timestamptz) from public, anon;
grant execute on function public.dono_resumo(text, timestamptz) to authenticated;

commit;

-- =====================================================================
-- ROLLBACK (manual)
-- =====================================================================
-- drop function if exists public.dono_resumo(text, timestamptz);
-- drop function if exists public.dono_mais_vendidos(text, timestamptz);
-- drop function if exists public._dono_itens(text, timestamptz, timestamptz);
-- drop function if exists public._dono_lista(jsonb);
-- drop function if exists public._dono_inicio(date, int);
-- drop function if exists public._dono_dia(timestamptz, int);
