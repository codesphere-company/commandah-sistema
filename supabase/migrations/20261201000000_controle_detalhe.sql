-- Centro de controle da plataforma, etapa 3 (28/11/2026): resumos e detalhe do cliente. Desenho:
-- docs/superpowers/specs/2026-11-27-centro-de-controle-design.md (seção 5); plano docs/superpowers/plans/2026-11-28-centro-controle-etapa3.md.
--
-- controle_resumo() ganha, por cliente, as vendas de hoje por hora (24 números) e os 3 mais vendidos (nome e quantidade).
-- controle_cliente(tenant) é o detalhe: hoje × mesmo dia da semana passada (até a mesma hora e o dia inteiro, por
-- hora), 10 mais vendidos com valor, comandas abertas, incidentes do dia com duração, quedas de internet do dia,
-- aparelhos e agentes. Só operador da plataforma. Sem nome de cliente/sócio: só nomes de produtos, aparelhos e
-- colaboradores (LGPD).
-- Venda conta quando está fechada (status 'closed'), não cancelada, sem deleted_at, com closedAt no período (hora de
-- São Paulo). Item cancelado não conta; item por peso conta 1 unidade. Número em formato estranho conta 0.

-- Número de um texto do JSON sem derrubar a leitura (valor estranho = 0).
create or replace function public.controle_num(p text)
returns numeric language sql immutable set search_path to '' as $function$
  select case when p ~ '^-?[0-9]+(\.[0-9]+)?$' then p::numeric else 0 end;
$function$;
revoke all on function public.controle_num(text) from public, anon, authenticated;

-- Vendas fechadas de um cliente num período (closedAt em [p_ini, p_fim)).
create or replace function public.controle_vendas(p_tenant text, p_ini timestamptz, p_fim timestamptz)
returns table (closed_at timestamptz, total numeric, data jsonb)
language sql stable security definer set search_path to '' as $function$
  select v.closed_at, public.controle_num(s.data->>'total'), s.data
    from public.sales s
    cross join lateral (select public.controle_ts(s.data->>'closedAt') as closed_at) v
   where s.tenant_id = p_tenant and s.updated_at >= p_ini and s.deleted_at is null
     and s.status = 'closed' and coalesce(s.data->>'canceled', '') <> 'true'
     and v.closed_at >= p_ini and v.closed_at < p_fim;
$function$;
revoke all on function public.controle_vendas(text, timestamptz, timestamptz) from public, anon, authenticated;

-- Quantas vendas em cada hora (0 a 23, hora de São Paulo).
create or replace function public.controle_horas(p_tenant text, p_ini timestamptz, p_fim timestamptz)
returns integer[] language sql stable security definer set search_path to '' as $function$
  select array_agg(coalesce(c.n, 0)::int order by h.h)
    from generate_series(0, 23) h(h)
    left join (select extract(hour from v.closed_at at time zone 'America/Sao_Paulo')::int as h, count(*) as n
                 from public.controle_vendas(p_tenant, p_ini, p_fim) v group by 1) c on c.h = h.h;
$function$;
revoke all on function public.controle_horas(text, timestamptz, timestamptz) from public, anon, authenticated;

-- Produtos mais vendidos no período: nome, quantidade e valor.
create or replace function public.controle_top(p_tenant text, p_ini timestamptz, p_fim timestamptz, p_n integer)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('nome', t.nome, 'qtd', t.qtd, 'valor', t.valor) order by t.qtd desc, t.valor desc, t.nome), '[]'::jsonb)
    from (
      select left(coalesce(nullif(btrim(i->>'name'), ''), 'Item'), 60) as nome,
             sum(q.qtd) as qtd,
             round(sum(q.qtd * public.controle_num(i->>'price')), 2) as valor
        from public.controle_vendas(p_tenant, p_ini, p_fim) v
        cross join lateral jsonb_array_elements(case when jsonb_typeof(v.data->'items') = 'array' then v.data->'items' else '[]'::jsonb end) i
        cross join lateral (select case when jsonb_typeof(i->'weight') = 'object' then 1 else public.controle_num(i->>'qty') end as qtd) q
       where jsonb_typeof(i) = 'object' and coalesce(i->>'canceled', '') <> 'true'
       group by 1
       order by 2 desc, 3 desc, 1
       limit greatest(1, least(coalesce(p_n, 10), 20))
    ) t;
$function$;
revoke all on function public.controle_top(text, timestamptz, timestamptz, integer) from public, anon, authenticated;

-- ---------- Resumo de todos os clientes (etapa 2 + horas e top 3) ----------
create or replace function public.controle_resumo()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_hoje timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_fim timestamptz := v_hoje + interval '1 day';
  v_clientes jsonb;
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
      'hoje', (select jsonb_build_object('vendas', count(*), 'faturamento', coalesce(round(sum(v.total), 2), 0))
                 from public.controle_vendas(m.tenant_id, v_hoje, v_fim) v),
      'horas', public.controle_horas(m.tenant_id, v_hoje, v_fim),
      'top', public.controle_top(m.tenant_id, v_hoje, v_fim, 3),
      'incidentes', coalesce((
        select jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'gravidade', i.gravidade, 'detalhe', i.detalhe,
                   'abertoEm', i.aberto_em, 'ultimoAvisoEm', i.ultimo_aviso_em, 'avisos', i.avisos, 'ausenteDesde', i.ausente_desde)
                 order by (i.gravidade = 'critico') desc, i.aberto_em)
          from public.controle_incidentes i where i.tenant_id = m.tenant_id and i.fechado_em is null), '[]'::jsonb),
      'aparelhos', coalesce((
        select jsonb_agg(jsonb_build_object('nome', s.nome, 'papel', s.papel, 'usuario', s.usuario, 'versao', s.versao,
                   'vistoEm', s.visto_em, 'saiu', s.saiu, 'caixa', s.caixa_id is not null, 'caixaAberto', s.caixa_aberto,
                   'pend', s.pend_vendas + s.pend_caixa, 'fichas', s.fichas_falhas)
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

  return jsonb_build_object('agora', now(), 'clientes', v_clientes, 'avisos', v_avisos);
end;
$function$;
revoke all on function public.controle_resumo() from public, anon;
grant execute on function public.controle_resumo() to authenticated;

-- Agentes de impressão atuais de um cliente (o visto por último entre os que viram cada impressora nos últimos 7 dias).
create or replace function public.controle_agentes(p_tenant text)
returns jsonb language sql stable security definer set search_path to '' as $function$
  select coalesce(jsonb_agg(jsonb_build_object('nome', g.name, 'versao', g.version, 'vistoEm', g.last_seen_at) order by g.name), '[]'::jsonb)
    from public.print_agents g
   where g.tenant_id = p_tenant and g.last_seen_at > now() - interval '7 days'
     and exists (select 1 from (select distinct on (p.name) p.agent_id
                                  from public.print_agent_printers p join public.print_agents a2 on a2.id = p.agent_id
                                 where p.tenant_id = p_tenant and p.last_seen_at > now() - interval '7 days'
                                 order by p.name, a2.last_seen_at desc nulls last) v where v.agent_id = g.id);
$function$;
revoke all on function public.controle_agentes(text) from public, anon, authenticated;

-- ---------- Detalhe de um cliente ----------
create or replace function public.controle_cliente(p_tenant text)
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_hoje timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  v_antes timestamptz := v_hoje - interval '7 days';  -- mesmo dia da semana passada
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
    'hoje', (select jsonb_build_object('vendas', count(*), 'faturamento', coalesce(round(sum(v.total), 2), 0))
               from public.controle_vendas(p_tenant, v_hoje, v_hoje + interval '1 day') v),
    -- Semana passada até a mesma hora de agora (comparação justa no meio do dia).
    'antesAteAgora', (select jsonb_build_object('vendas', count(*), 'faturamento', coalesce(round(sum(v.total), 2), 0))
               from public.controle_vendas(p_tenant, v_antes, now() - interval '7 days') v),
    'horasHoje', public.controle_horas(p_tenant, v_hoje, v_hoje + interval '1 day'),
    'horasAntes', public.controle_horas(p_tenant, v_antes, v_hoje - interval '6 days'),
    'top', public.controle_top(p_tenant, v_hoje, v_hoje + interval '1 day', 10),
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
                 'pend', s.pend_vendas + s.pend_caixa, 'fichas', s.fichas_falhas, 'tela', s.tela)
               order by s.visto_em desc)
        from (select * from public.aparelhos_sinal x where x.tenant_id = p_tenant and x.visto_em > now() - interval '24 hours'
               order by x.visto_em desc limit 50) s), '[]'::jsonb),
    'agentes', public.controle_agentes(p_tenant)
  );
end;
$function$;
revoke all on function public.controle_cliente(text) from public, anon;
grant execute on function public.controle_cliente(text) to authenticated;
