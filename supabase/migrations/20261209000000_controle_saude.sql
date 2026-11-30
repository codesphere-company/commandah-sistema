-- Centro de controle: saúde do sistema (30/11/2026, t-controle-saude). Desenho:
-- docs/superpowers/specs/2026-11-30-controle-saude-design.md; plano docs/superpowers/plans/2026-11-30-controle-saude.md.
--
-- 1. O sinal do aparelho (aparelho_sinal) passa a trazer as comandas que o garçom mandou e o servidor recusou
--    (no máximo 20, textos curtos) e o tempo de resposta do Supabase no último minuto (média, pior, lentas, lento desde).
-- 2. controle_achados ganha comanda_nao_chegou (crítico) e sistema_lento (atenção; crítico depois de 10 min).
-- 3. controle_avaliar passa a acompanhar a gravidade do achado: incidente que sobe para crítico passa a avisar.
-- 4. Vendas saem do painel: controle_resumo e controle_cliente sem vendas/horas/mais vendidos; as funções
--    controle_vendas, controle_horas e controle_top são apagadas. Cada função parte da última definição dela
--    (20261129000000_centro_controle.sql e 20261201000000_controle_detalhe.sql).
--
-- ROLLBACK: rodar de novo as definições de aparelho_sinal, controle_achados, controle_texto e controle_avaliar de
-- 20261129000000 e o arquivo 20261201000000 inteiro (recria as funções de vendas e os resumos antigos). As colunas
-- novas de aparelhos_sinal podem ficar (têm padrão) ou sair com "alter table ... drop column".

alter table public.aparelhos_sinal
  add column if not exists comandas_recusadas jsonb not null default '[]'::jsonb,
  add column if not exists resp_media_ms integer,
  add column if not exists resp_pior_ms integer,
  add column if not exists resp_lentas integer not null default 0,
  add column if not exists lento_desde timestamptz;

-- Inteiro de um texto do JSON dentro de [p_min, p_max]; formato estranho = null (não derruba o sinal).
create or replace function public.controle_int(p text, p_min integer, p_max integer)
returns integer language sql immutable set search_path to '' as $function$
  select case when p ~ '^-?[0-9]{1,12}$' then greatest(p_min, least(p_max, p::bigint))::int else null end;
$function$;
revoke all on function public.controle_int(text, integer, integer) from public, anon, authenticated;

create or replace function public.aparelho_sinal(p jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_id text := p->>'aparelhoId';
  q jsonb;
  ts timestamptz;
  v_recusas jsonb := '[]'::jsonb;
  v_lento timestamptz;
begin
  if v_tenant is null then raise exception 'sem permissao'; end if;
  if v_id is null or v_id !~ '^[A-Za-z0-9-]{8,64}$' then raise exception 'aparelho invalido'; end if;
  -- No máximo 50 aparelhos por cliente (vistos nos últimos 30 dias); aparelho já conhecido sempre passa.
  if not exists (select 1 from public.aparelhos_sinal where tenant_id = v_tenant and aparelho_id = v_id)
     and (select count(*) from public.aparelhos_sinal where tenant_id = v_tenant and visto_em > now() - interval '30 days') >= 50 then
    raise exception 'aparelhos demais';
  end if;
  -- t-controle-saude: comandas recusadas (no máximo 20, só os 6 campos, textos curtos). Aparelho antigo não manda: [].
  if jsonb_typeof(p->'comandasRecusadas') = 'array' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'at', left(e.value->>'at', 40), 'local', left(e.value->>'local', 60), 'quem', left(e.value->>'quem', 60),
             'itens', public.controle_int(e.value->>'itens', 0, 1000), 'erro', left(e.value->>'erro', 120),
             'batchId', left(e.value->>'batchId', 60)) order by e.i), '[]'::jsonb)
      into v_recusas
      from jsonb_array_elements(p->'comandasRecusadas') with ordinality as e(value, i)
     where e.i <= 20 and jsonb_typeof(e.value) = 'object';
  end if;
  -- Lento desde: data válida; no futuro vira agora; mais de 1 dia atrás é descartada.
  v_lento := public.controle_ts(nullif(p->>'lentoDesde', ''));
  if v_lento > now() then v_lento := now(); end if;
  if v_lento < now() - interval '1 day' then v_lento := null; end if;
  insert into public.aparelhos_sinal as s (tenant_id, aparelho_id, nome, papel, usuario, versao, tela, caixa_id, caixa_aberto,
      pend_vendas, pend_caixa, pend_desde, fichas_falhas, fichas_desde, ultimo_erro, saiu, visto_em,
      comandas_recusadas, resp_media_ms, resp_pior_ms, resp_lentas, lento_desde)
  values (v_tenant, v_id, left(p->>'nome', 60), left(p->>'papel', 20), left(p->>'usuario', 60), left(p->>'versao', 20),
      left(p->>'tela', 40), left(p->>'caixaId', 40), coalesce((p->>'caixaAberto')::boolean, false),
      greatest(0, least(coalesce((p->>'pendVendas')::int, 0), 100000)), greatest(0, least(coalesce((p->>'pendCaixa')::int, 0), 100000)),
      nullif(p->>'pendDesde', '')::timestamptz,
      greatest(0, least(coalesce((p->>'fichas')::int, 0), 100000)), nullif(p->>'fichasDesde', '')::timestamptz,
      left(p->>'ultimoErro', 300), coalesce((p->>'saindo')::boolean, false), now(),
      v_recusas, public.controle_int(p->>'respMediaMs', 0, 120000), public.controle_int(p->>'respPiorMs', 0, 120000),
      coalesce(public.controle_int(p->>'respLentas', 0, 1000), 0), v_lento)
  on conflict (tenant_id, aparelho_id) do update set
      nome = excluded.nome, papel = excluded.papel, usuario = excluded.usuario, versao = excluded.versao, tela = excluded.tela,
      caixa_id = excluded.caixa_id, caixa_aberto = excluded.caixa_aberto, pend_vendas = excluded.pend_vendas,
      pend_caixa = excluded.pend_caixa, pend_desde = excluded.pend_desde, fichas_falhas = excluded.fichas_falhas,
      fichas_desde = excluded.fichas_desde, ultimo_erro = excluded.ultimo_erro, saiu = excluded.saiu, visto_em = now(),
      comandas_recusadas = excluded.comandas_recusadas, resp_media_ms = excluded.resp_media_ms, resp_pior_ms = excluded.resp_pior_ms,
      resp_lentas = excluded.resp_lentas, lento_desde = excluded.lento_desde;
  -- Quedas de conexão anotadas no aparelho (no máximo 20 por sinal; a mesma queda reenviada não duplica).
  if jsonb_typeof(p->'quedas') = 'array' then
    for q in select value from jsonb_array_elements(p->'quedas') with ordinality as e(value, i) where i <= 20 loop
      ts := nullif(q->>'inicio', '')::timestamptz;
      if ts is not null and ts > now() - interval '7 days' then
        insert into public.quedas_conexao (tenant_id, aparelho_id, inicio, fim, pendencias_ao_voltar)
        values (v_tenant, v_id, ts, nullif(q->>'fim', '')::timestamptz, greatest(0, least(coalesce((q->>'pendencias')::int, 0), 100000)))
        on conflict (tenant_id, aparelho_id, inicio) do nothing;
      end if;
    end loop;
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;
revoke all on function public.aparelho_sinal(jsonb) from public, anon;
grant execute on function public.aparelho_sinal(jsonb) to authenticated;

create or replace function public.controle_achados()
returns table (tenant_id text, codigo text, chave text, gravidade text, detalhe jsonb)
language sql stable security definer set search_path to '' as $function$
  with mon as (
    select a.tenant_id from public.assinaturas a where a.situacao in ('isento', 'ativa', 'atrasada')
  ), func as (
    select f as tenant_id from public.controle_funcionando() f
  ), cx_aberto as (
    select m.tenant_id from mon m
     where exists (select 1 from public.app_data d where d.tenant_id = m.tenant_id and d.key = 'cantina2:cashSession' and d.value->>'status' = 'open')
        or exists (select 1 from public.cash_turnos t where t.tenant_id = m.tenant_id and t.turno->>'status' in ('open', 'travado_abertura', 'travado_fechamento'))
  ), sem_sinal as (
    -- Todos os aparelhos e agentes calados há > 3 min. Abre com o cliente funcionando (sinal na última hora); depois de
    -- aberto continua enquanto o caixa estiver aberto e durar menos de 12 h (sem internet a venda não chega).
    select c.tenant_id from cx_aberto c
     where not exists (select 1 from public.aparelhos_sinal s where s.tenant_id = c.tenant_id and s.visto_em > now() - interval '3 minutes')
       and not exists (select 1 from public.print_agents g where g.tenant_id = c.tenant_id and g.last_seen_at > now() - interval '3 minutes')
       and ((c.tenant_id in (select tenant_id from func)
             and exists (select 1 from public.aparelhos_sinal s where s.tenant_id = c.tenant_id and s.visto_em > now() - interval '60 minutes'))
            or exists (select 1 from public.controle_incidentes i where i.tenant_id = c.tenant_id and i.codigo = 'estabelecimento_sem_sinal'
                        and i.fechado_em is null and i.aberto_em > now() - interval '12 hours'))
  ), agente_vivo as (
    -- Agente "atual" de cada impressora: o visto por último entre os agentes que a viram nos últimos 7 dias.
    select distinct on (p.tenant_id, p.name) p.tenant_id, p.name, g.id as agent_id, g.last_seen_at
      from public.print_agent_printers p join public.print_agents g on g.id = p.agent_id
     where p.last_seen_at > now() - interval '7 days'
     order by p.tenant_id, p.name, g.last_seen_at desc nulls last
  ), recusas as (
    -- t-controle-saude: comandas que o garçom mandou e o servidor recusou, de aparelhos vistos há menos de 5 min.
    select s.tenant_id, s.nome, s.visto_em, e as item
      from public.aparelhos_sinal s join mon m on m.tenant_id = s.tenant_id
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s.comandas_recusadas) = 'array' then s.comandas_recusadas else '[]'::jsonb end) e
     where s.visto_em > now() - interval '5 minutes' and jsonb_typeof(e) = 'object'
  ), achados as (
    select f.tenant_id, 'estabelecimento_sem_sinal'::text, ''::text, 'critico'::text,
           jsonb_build_object('desde', (select max(s.visto_em) from public.aparelhos_sinal s where s.tenant_id = f.tenant_id))
      from sem_sinal f
    union all
    -- Vindos dos aparelhos: um incidente por cliente e código, com os nomes no detalhe. Vale o último sinal (até 12 h):
    -- aparelho que perdeu a internet com pendência continua com ela até avisar que enviou.
    select s.tenant_id, 'ficha_nao_enviada', '', 'critico',
           jsonb_build_object('aparelhos', jsonb_agg(public.controle_limpo(s.nome) order by s.fichas_desde), 'fichas', sum(s.fichas_falhas), 'desde', min(s.fichas_desde))
      from public.aparelhos_sinal s join func f on f.tenant_id = s.tenant_id
     where s.fichas_falhas > 0 and s.fichas_desde < now() - interval '1 minute' and s.visto_em > now() - interval '12 hours'
       and s.tenant_id not in (select tenant_id from sem_sinal)
     group by s.tenant_id
    union all
    select s.tenant_id, 'venda_nao_subiu', '', 'critico',
           jsonb_build_object('aparelhos', jsonb_agg(public.controle_limpo(s.nome) order by s.pend_desde), 'vendas', sum(s.pend_vendas), 'caixa', sum(s.pend_caixa), 'desde', min(s.pend_desde))
      from public.aparelhos_sinal s join func f on f.tenant_id = s.tenant_id
     where s.pend_vendas + s.pend_caixa > 0 and s.pend_desde < now() - interval '2 minutes' and s.visto_em > now() - interval '12 hours'
       and s.tenant_id not in (select tenant_id from sem_sinal)
     group by s.tenant_id
    union all
    -- Caixa calado: só o aparelho mais recente daquele caixa, que não saiu para a tela de PIN, com o caixa ainda aberto
    -- (por operador: o turno daquele caixa; modo antigo: o caixa único).
    select s.tenant_id, 'aparelho_sumiu', '', 'critico',
           jsonb_build_object('aparelhos', jsonb_agg(public.controle_limpo(s.nome) order by s.visto_em), 'desde', min(s.visto_em))
      from public.aparelhos_sinal s join func f on f.tenant_id = s.tenant_id
     where s.caixa_aberto and s.caixa_id is not null and not s.saiu
       and s.visto_em < now() - interval '3 minutes' and s.visto_em > now() - interval '12 hours'
       and not exists (select 1 from public.aparelhos_sinal o where o.tenant_id = s.tenant_id and o.caixa_id = s.caixa_id
                        and o.aparelho_id <> s.aparelho_id and o.visto_em > s.visto_em)
       and (exists (select 1 from public.cash_turnos t where t.tenant_id = s.tenant_id and t.caixa_id = s.caixa_id
                     and t.turno->>'status' in ('open', 'travado_abertura', 'travado_fechamento'))
            or (not exists (select 1 from public.cash_turnos t where t.tenant_id = s.tenant_id)
                and exists (select 1 from public.app_data d where d.tenant_id = s.tenant_id and d.key = 'cantina2:cashSession' and d.value->>'status' = 'open')))
       and s.tenant_id not in (select tenant_id from sem_sinal)
     group by s.tenant_id
    union all
    -- Agente calado: só se ele é o agente atual de alguma impressora (agente substituído não conta).
    select g.tenant_id, 'agente_sem_sinal', g.id::text, 'critico',
           jsonb_build_object('agente', public.controle_limpo(g.name), 'desde', g.last_seen_at)
      from public.print_agents g join func f on f.tenant_id = g.tenant_id
     where g.last_seen_at < now() - interval '3 minutes' and g.last_seen_at > now() - interval '24 hours'
       and exists (select 1 from agente_vivo v where v.agent_id = g.id)
       and g.tenant_id not in (select tenant_id from sem_sinal)
    union all
    -- Impressão parada: impressora com agente atual vivo (agente calado já tem o alerta dele) e jobs de até 6 h.
    select j.tenant_id, 'impressao_parada', j.printer_name, 'critico',
           jsonb_build_object('impressora', public.controle_limpo(j.printer_name), 'qtd', count(*), 'desde', min(j.created_at))
      from public.print_jobs j join func f on f.tenant_id = j.tenant_id
      join agente_vivo v on v.tenant_id = j.tenant_id and v.name = j.printer_name and v.last_seen_at > now() - interval '3 minutes'
     where j.status = 'pendente' and j.created_at < now() - interval '2 minutes' and j.created_at > now() - interval '6 hours'
     group by j.tenant_id, j.printer_name
    union all
    -- t-controle-saude: comanda que não chegou ao servidor (crítico). Some quando o aparelho manda a lista vazia.
    select r.tenant_id, 'comanda_nao_chegou', '', 'critico',
           jsonb_build_object('aparelhos', jsonb_agg(distinct public.controle_limpo(r.nome)), 'comandas', count(*),
                              'locais', coalesce(jsonb_agg(distinct public.controle_limpo(r.item->>'local')) filter (where coalesce(r.item->>'local', '') <> ''), '[]'::jsonb),
                              'quem', coalesce(jsonb_agg(distinct public.controle_limpo(r.item->>'quem')) filter (where coalesce(r.item->>'quem', '') <> ''), '[]'::jsonb),
                              'desde', min(public.controle_ts(r.item->>'at')))
      from recusas r
     where r.tenant_id not in (select tenant_id from sem_sinal)
     group by r.tenant_id
    union all
    -- t-controle-saude: sistema lento em 3 sinais seguidos (lento_desde fica no máximo 60 s antes do fim da 1ª janela
    -- lenta, então 150 s = o 3º sinal); crítico se dura 10 min. Sem média (aparelho parado) não conta.
    select s.tenant_id, 'sistema_lento', '',
           case when min(s.lento_desde) <= now() - interval '10 minutes' then 'critico' else 'atencao' end,
           jsonb_build_object('aparelhos', jsonb_agg(public.controle_limpo(s.nome) order by s.lento_desde), 'mediaMs', max(s.resp_media_ms),
                              'piorMs', max(s.resp_pior_ms), 'desde', min(s.lento_desde))
      from public.aparelhos_sinal s join mon m on m.tenant_id = s.tenant_id
     where s.visto_em > now() - interval '5 minutes' and s.lento_desde <= now() - interval '150 seconds' and s.resp_media_ms is not null
       and s.tenant_id not in (select tenant_id from sem_sinal)
     group by s.tenant_id
    union all
    select t.tenant_id, 'caixa_travado', t.caixa_id, 'atencao',
           jsonb_build_object('caixa', t.caixa_id, 'desde', t.turno->'pendencia'->>'at')
      from public.cash_turnos t join mon m on m.tenant_id = t.tenant_id
     where t.turno->>'status' like 'travado%'
       and coalesce(public.controle_ts(t.turno->'pendencia'->>'at'), now()) < now() - interval '10 minutes'
    union all
    select n.tenant_id, 'nfce_rejeitada', '', 'atencao',
           jsonb_build_object('qtd', count(*), 'motivo', (array_agg(n.motivo order by n.created_at desc))[1])
      from public.nfce_notas n join func f on f.tenant_id = n.tenant_id
     where n.ambiente = 1 and n.status in ('rejeitada', 'erro') and n.created_at > now() - interval '30 minutes'
     group by n.tenant_id
    union all
    select e.tenant_id, 'erros_tela', '', 'atencao', jsonb_build_object('qtd', count(*))
      from public.client_errors e join func f on f.tenant_id = e.tenant_id
     where e.at > now() - interval '10 minutes' and coalesce(e.source, '') <> 'aviso do topo'
     group by e.tenant_id having count(*) >= 5
  )
  select * from achados;
$function$;
revoke all on function public.controle_achados() from public, anon, authenticated;

-- Texto curto do WhatsApp (sem nome de cliente/sócio; nomes vindos do aparelho passam pelo controle_limpo).
create or replace function public.controle_texto(p_codigo text, p_det jsonb, p_negocio text, p_resolvido boolean, p_aberto_em timestamptz)
returns text language sql stable set search_path to '' as $function$
  select case when p_resolvido then '✅ ' else '🔴 ' end || coalesce(nullif(public.controle_limpo(p_negocio), ''), 'Estabelecimento') || ' — '
    || case when p_resolvido then 'resolvido: ' else '' end
    || case p_codigo
         when 'estabelecimento_sem_sinal' then 'nenhum aparelho dá sinal (provável queda de internet ou energia)'
         when 'ficha_nao_enviada' then coalesce(p_det->>'fichas', '1') || ' ficha(s) não foram para a impressora (' || coalesce(p_det->'aparelhos'->>0, 'aparelho') || ')'
         when 'impressao_parada' then 'impressora ' || coalesce(p_det->>'impressora', '') || ' parada (' || coalesce(p_det->>'qtd', '?') || ' ficha(s) esperando)'
         when 'agente_sem_sinal' then 'agente de impressão ' || coalesce(p_det->>'agente', '') || ' sem sinal'
         -- t-controle-saude: o critério é o mesmo; o nome diz o que é (comanda ou venda parada no aparelho).
         when 'venda_nao_subiu' then 'comanda/venda parada no aparelho (' || coalesce(p_det->'aparelhos'->>0, 'aparelho')
                                     || case when jsonb_array_length(coalesce(p_det->'aparelhos', '[]'::jsonb)) > 1
                                             then ' e mais ' || (jsonb_array_length(p_det->'aparelhos') - 1) else '' end || ')'
         when 'comanda_nao_chegou' then
           case when public.controle_num(p_det->>'comandas') > 1
                then public.controle_num(p_det->>'comandas')::int || ' comandas não chegaram ao servidor ('
                else 'comanda da ' || case when public.controle_limpo(p_det->'locais'->>0) ~* '^mesa' then '' else 'mesa ' end
                     || coalesce(nullif(public.controle_limpo(p_det->'locais'->>0), ''), '?') || ' não chegou ao servidor (' end
           || coalesce(nullif(public.controle_limpo(p_det->'quem'->>0), ''), 'garçom') || ', '
           || coalesce(nullif(public.controle_limpo(p_det->'aparelhos'->>0), ''), 'aparelho') || ')'
         when 'sistema_lento' then 'sistema lento (média ' || replace(round(public.controle_num(p_det->>'mediaMs') / 1000, 1)::text, '.', ',') || ' s, '
           || coalesce(nullif(public.controle_limpo(p_det->'aparelhos'->>0), ''), 'aparelho') || ')'
         when 'aparelho_sumiu' then coalesce(p_det->'aparelhos'->>0, 'caixa') || ' parou de dar sinal com o caixa aberto'
         else p_codigo
       end
    || case when p_resolvido then ' (durou ' || greatest(1, round(extract(epoch from (now() - p_aberto_em)) / 60))::int || ' min)'
            else '. commandah.com.br/?controle' end;
$function$;
revoke all on function public.controle_texto(text, jsonb, text, boolean, timestamptz) from public, anon, authenticated;

create or replace function public.controle_avaliar()
returns jsonb language plpgsql security definer set search_path to '' as $function$
declare
  v_abertos int := 0; v_fechados int := 0; v_avisos int := 0; n int;
begin
  -- Evita duas avaliações ao mesmo tempo (o índice único já impede duplicar; isto evita aviso em dobro).
  if not pg_try_advisory_xact_lock(hashtext('controle_avaliar')) then return jsonb_build_object('ocupado', true); end if;
  create temporary table if not exists _achados (tenant_id text, codigo text, chave text, gravidade text, detalhe jsonb) on commit drop;
  create temporary table if not exists _func (tenant_id text) on commit drop;
  truncate _achados; truncate _func;
  insert into _achados select * from public.controle_achados();
  insert into _func select * from public.controle_funcionando();

  -- 1. Presente: zera a ausência e atualiza o detalhe e a gravidade (sistema_lento sobe de atenção para crítico). Ausente: marca desde quando.
  update public.controle_incidentes i set ausente_desde = null, detalhe = a.detalhe, gravidade = a.gravidade -- t-controle-saude
    from _achados a where i.fechado_em is null and a.tenant_id = i.tenant_id and a.codigo = i.codigo and a.chave = i.chave;
  update public.controle_incidentes i set ausente_desde = now()
   where i.fechado_em is null and i.ausente_desde is null
     and not exists (select 1 from _achados a where a.tenant_id = i.tenant_id and a.codigo = i.codigo and a.chave = i.chave);

  -- 2. Fecha o que está ausente há 3 min. "Resolvido" só para crítico que avisou e cliente que segue funcionando
  --    (cliente que parou — caixa esquecido aberto de madrugada — fecha calado).
  with fechados as (
    update public.controle_incidentes i set fechado_em = now()
     where i.fechado_em is null and i.ausente_desde <= now() - interval '3 minutes'
    returning i.*
  ), av as (
    insert into public.controle_avisos (incidente_id, tipo, para, texto)
    select f.id, 'resolvido', o.whatsapp, public.controle_texto(f.codigo, f.detalhe, t.business_name, true, f.aberto_em)
      from fechados f join public.tenant_owners t on t.tenant_id = f.tenant_id
      cross join public.plataforma_operadores o
     where f.gravidade = 'critico' and f.avisos > 0 and o.ativo and o.whatsapp <> ''
       and f.tenant_id in (select tenant_id from _func)
    returning 1
  )
  select (select count(*) from fechados), (select count(*) from av) into v_fechados, n;
  v_avisos := v_avisos + n;

  -- 3. Abre os novos.
  insert into public.controle_incidentes (tenant_id, codigo, chave, gravidade, detalhe)
  select a.tenant_id, a.codigo, a.chave, a.gravidade, a.detalhe from _achados a
  on conflict (tenant_id, codigo, chave) where fechado_em is null do nothing;
  get diagnostics v_abertos = row_count;

  -- 4. Avisa os críticos presentes que nunca avisaram ou cujo último aviso tem 15 min (no máximo 8 vezes = 2 h).
  with devidos as (
    update public.controle_incidentes i set ultimo_aviso_em = now(), avisos = i.avisos + 1
     where i.fechado_em is null and i.ausente_desde is null and i.gravidade = 'critico' and i.avisos < 8
       and (i.ultimo_aviso_em is null or i.ultimo_aviso_em <= now() - interval '15 minutes')
    returning i.*
  ), av as (
    insert into public.controle_avisos (incidente_id, tipo, para, texto)
    select d.id, 'alerta', o.whatsapp, public.controle_texto(d.codigo, d.detalhe, t.business_name, false, d.aberto_em)
      from devidos d join public.tenant_owners t on t.tenant_id = d.tenant_id
      cross join public.plataforma_operadores o
     where o.ativo and o.whatsapp <> ''
    returning 1
  )
  select count(*) into n from av;
  v_avisos := v_avisos + n;

  return jsonb_build_object('abertos', v_abertos, 'fechados', v_fechados, 'avisos', v_avisos);
end;
$function$;
revoke all on function public.controle_avaliar() from public, anon, authenticated;
grant execute on function public.controle_avaliar() to service_role;

-- ---------- Resumo de todos os clientes (t-controle-saude: sem vendas; tempo de resposta dos aparelhos) ----------
create or replace function public.controle_resumo()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_clientes jsonb;
  v_lentos int;
  v_avisos jsonb;
begin
  if not public.eh_operador_plataforma() then raise exception 'sem permissao'; end if;

  with mon as (
    select a.tenant_id, coalesce(nullif(btrim(t.business_name), ''), 'Estabelecimento') as nome
      from public.assinaturas a join public.tenant_owners t on t.tenant_id = a.tenant_id
     where a.situacao in ('isento', 'ativa', 'atrasada')
  ), func as (
    select f as tenant_id from public.controle_funcionando() f
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'tenant', m.tenant_id,
      'nome', m.nome,
      'funcionando', m.tenant_id in (select tenant_id from func),
      'caixaAberto',
        exists (select 1 from public.app_data d where d.tenant_id = m.tenant_id and d.key = 'cantina2:cashSession' and d.value->>'status' = 'open')
        or exists (select 1 from public.cash_turnos t where t.tenant_id = m.tenant_id and t.turno->>'status' in ('open', 'travado_abertura', 'travado_fechamento')),
      'ultimaVenda', (select max(s.updated_at) from public.sales s where s.tenant_id = m.tenant_id and s.updated_at > now() - interval '7 days'),
      'incidentes', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'gravidade', i.gravidade, 'detalhe', i.detalhe,
                   'abertoEm', i.aberto_em, 'ultimoAvisoEm', i.ultimo_aviso_em, 'avisos', i.avisos, 'ausenteDesde', i.ausente_desde)
                 order by (i.gravidade = 'critico') desc, i.aberto_em)
          from public.controle_incidentes i where i.tenant_id = m.tenant_id and i.fechado_em is null), '[]'::jsonb),
      'aparelhos', coalesce((
        select jsonb_agg(jsonb_build_object('nome', s.nome, 'papel', s.papel, 'usuario', s.usuario, 'versao', s.versao,
                   'vistoEm', s.visto_em, 'saiu', s.saiu, 'caixa', s.caixa_id is not null, 'caixaAberto', s.caixa_aberto,
                   'pend', s.pend_vendas + s.pend_caixa, 'fichas', s.fichas_falhas,
                   'mediaMs', s.resp_media_ms, 'piorMs', s.resp_pior_ms, 'lento', coalesce(s.lento_desde <= now() - interval '2 minutes', false))
                 order by s.visto_em desc)
          from (select * from public.aparelhos_sinal x where x.tenant_id = m.tenant_id and x.visto_em > now() - interval '24 hours'
                 order by x.visto_em desc limit 50) s), '[]'::jsonb),
      'agentes', public.controle_agentes(m.tenant_id)
    ) order by m.nome), '[]'::jsonb)
    into v_clientes
    from mon m;

  select jsonb_build_object(
      'presos', count(*) filter (where a.enviado_em is null and a.criado_em < now() - interval '3 minutes' and a.criado_em > now() - interval '60 minutes'),
      'ultimoErro', (select left(x.erro, 160) from public.controle_avisos x where x.erro is not null and x.criado_em > now() - interval '60 minutes' order by x.criado_em desc limit 1),
      'ultimoEnvio', max(a.enviado_em))
    into v_avisos
    from public.controle_avisos a where a.criado_em > now() - interval '7 days';

  -- t-controle-saude: dois ou mais clientes lentos ao mesmo tempo = provável servidor.
  select count(distinct i.tenant_id) into v_lentos from public.controle_incidentes i
    join public.assinaturas a on a.tenant_id = i.tenant_id and a.situacao in ('isento', 'ativa', 'atrasada')
   where i.codigo = 'sistema_lento' and i.fechado_em is null;

  return jsonb_build_object('agora', now(), 'clientes', v_clientes, 'avisos', v_avisos, 'lentidaoGeral', v_lentos >= 2);
end;
$function$;
revoke all on function public.controle_resumo() from public, anon;
grant execute on function public.controle_resumo() to authenticated;


-- ---------- Detalhe de um cliente (t-controle-saude: sem vendas; tempo de resposta dos aparelhos) ----------
create or replace function public.controle_cliente(p_tenant text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_hoje timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_nome text;
begin
  if not public.eh_operador_plataforma() then raise exception 'sem permissao'; end if;
  select coalesce(nullif(btrim(t.business_name), ''), 'Estabelecimento') into v_nome
    from public.assinaturas a join public.tenant_owners t on t.tenant_id = a.tenant_id
   where a.tenant_id = p_tenant and a.situacao in ('isento', 'ativa', 'atrasada');
  if v_nome is null then raise exception 'cliente nao monitorado'; end if;

  return jsonb_build_object(
    'agora', now(),
    'tenant', p_tenant,
    'nome', v_nome,
    'funcionando', exists (select 1 from public.controle_funcionando() f where f = p_tenant),
    'caixaAberto',
      exists (select 1 from public.app_data d where d.tenant_id = p_tenant and d.key = 'cantina2:cashSession' and d.value->>'status' = 'open')
      or exists (select 1 from public.cash_turnos t where t.tenant_id = p_tenant and t.turno->>'status' in ('open', 'travado_abertura', 'travado_fechamento')),
    'abertas', (select jsonb_build_object('qtd', count(*), 'valor', coalesce(round(sum(public.controle_num(s.data->>'total')), 2), 0))
                  from public.sales s where s.tenant_id = p_tenant and s.status = 'open' and s.deleted_at is null),
    'incidentes', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'gravidade', i.gravidade, 'detalhe', i.detalhe,
                 'abertoEm', i.aberto_em, 'fechadoEm', i.fechado_em, 'ultimoAvisoEm', i.ultimo_aviso_em, 'avisos', i.avisos,
                 'ausenteDesde', i.ausente_desde)
               order by (i.fechado_em is null) desc, i.aberto_em desc)
        from (select * from public.controle_incidentes x
               where x.tenant_id = p_tenant and (x.fechado_em is null or x.fechado_em >= v_hoje or x.aberto_em >= v_hoje)
               order by x.aberto_em desc limit 50) i), '[]'::jsonb),
    'quedas', coalesce((
      select jsonb_agg(jsonb_build_object('aparelho', coalesce(s.nome, 'Aparelho'), 'inicio', q.inicio, 'fim', q.fim, 'pendencias', q.pendencias_ao_voltar)
               order by q.inicio desc)
        from (select * from public.quedas_conexao x where x.tenant_id = p_tenant and x.inicio >= v_hoje order by x.inicio desc limit 30) q
        left join public.aparelhos_sinal s on s.tenant_id = q.tenant_id and s.aparelho_id = q.aparelho_id), '[]'::jsonb),
    'aparelhos', coalesce((
      select jsonb_agg(jsonb_build_object('nome', s.nome, 'papel', s.papel, 'usuario', s.usuario, 'versao', s.versao,
                 'vistoEm', s.visto_em, 'saiu', s.saiu, 'caixa', s.caixa_id is not null, 'caixaAberto', s.caixa_aberto,
                 'pend', s.pend_vendas + s.pend_caixa, 'fichas', s.fichas_falhas, 'tela', s.tela,
                 'mediaMs', s.resp_media_ms, 'piorMs', s.resp_pior_ms, 'lento', coalesce(s.lento_desde <= now() - interval '2 minutes', false))
               order by s.visto_em desc)
        from (select * from public.aparelhos_sinal x where x.tenant_id = p_tenant and x.visto_em > now() - interval '24 hours'
               order by x.visto_em desc limit 50) s), '[]'::jsonb),
    'agentes', public.controle_agentes(p_tenant)
  );
end;
$function$;
revoke all on function public.controle_cliente(text) from public, anon;
grant execute on function public.controle_cliente(text) to authenticated;

-- Vendas fora do painel: ninguém mais usa estas funções.
drop function if exists public.controle_top(text, timestamptz, timestamptz, integer);
drop function if exists public.controle_horas(text, timestamptz, timestamptz);
drop function if exists public.controle_vendas(text, timestamptz, timestamptz);
