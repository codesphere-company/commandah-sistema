-- Centro de controle da plataforma, etapa 2 (28/11/2026): a tela. Desenho: docs/superpowers/specs/2026-11-27-centro-de-controle-design.md
-- (seção 5) e plano docs/superpowers/plans/2026-11-28-centro-controle-etapa2.md.
--
-- controle_resumo() devolve, numa leitura só, o que a tela Centro de controle mostra de TODOS os clientes monitorados:
-- situação (caixa aberto, funcionando), incidentes abertos, aparelhos e agentes de impressão, números de hoje (vendas,
-- faturamento) e se os avisos de WhatsApp estão saindo. Só operador da plataforma (eh_operador_plataforma); cliente
-- recebe erro. Sem nome de cliente/sócio (LGPD): só nome do estabelecimento, de aparelhos, agentes e colaboradores.
-- A tela chama a cada 15 s com a aba visível; payload pequeno (números já somados, no máximo 50 aparelhos por cliente).

create or replace function public.controle_resumo()
returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare
  v_hoje timestamptz := date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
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
      'hoje', (
        select jsonb_build_object('vendas', count(*), 'faturamento', coalesce(round(sum(case when s.data->>'total' ~ '^-?[0-9]+(\.[0-9]+)?$' then (s.data->>'total')::numeric else 0 end), 2), 0))
          from public.sales s
         where s.tenant_id = m.tenant_id and s.updated_at >= v_hoje and s.deleted_at is null
           and s.status = 'closed' and coalesce(s.data->>'canceled', '') <> 'true'  -- texto: valor estranho não derruba a leitura
           and public.controle_ts(s.data->>'closedAt') >= v_hoje),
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
      'agentes', coalesce((
        -- Só o agente atual de alguma impressora (o visto por último entre os que a viram nos últimos 7 dias).
        select jsonb_agg(jsonb_build_object('nome', g.name, 'versao', g.version, 'vistoEm', g.last_seen_at) order by g.name)
          from public.print_agents g
         where g.tenant_id = m.tenant_id and g.last_seen_at > now() - interval '7 days'
           and exists (select 1 from (select distinct on (p.name) p.agent_id
                                        from public.print_agent_printers p join public.print_agents a2 on a2.id = p.agent_id
                                       where p.tenant_id = m.tenant_id and p.last_seen_at > now() - interval '7 days'
                                       order by p.name, a2.last_seen_at desc nulls last) v where v.agent_id = g.id)), '[]'::jsonb)
    ) order by m.nome), '[]'::jsonb)
    into v_clientes
    from mon m;

  -- Avisos de WhatsApp que deviam ter saído (mais de 3 min na fila, ainda válidos) e o último erro: a tela mostra
  -- "WhatsApp de alertas não está enviando" (instância desconectada, Evolution fora).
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

-- Operador só com a sessão completa da conta: dono com verificação em duas etapas ligada precisa do código (aal2),
-- como em current_tenant_id() (migration 20261115000000_dono_duas_etapas). Sem isso, uma sessão só de senha
-- leria o painel de todos os clientes.
create or replace function public.eh_operador_plataforma()
returns boolean language sql stable security definer set search_path to '' as $function$
  select public.dono_sessao_ok()
     and exists (select 1 from public.plataforma_operadores where auth_uid = auth.uid() and ativo);
$function$;
revoke all on function public.eh_operador_plataforma() from public, anon;
grant execute on function public.eh_operador_plataforma() to authenticated;
