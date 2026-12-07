-- =====================================================================
-- 20261231000000 — painel da equipe: mudar plano e adicionais (07/12/2026)
-- =====================================================================
-- Plano dos R$ 7 mil/mês, passo 3 (dono, 06/12: "faz aqui"): a equipe muda plano, adicionais, situação,
-- vencimento e valor combinado de cada cliente pela ficha do painel, sem mexer no banco à mão.
--   * painel_salvar_assinatura(): só a equipe com verificação em duas etapas (exigir_equipe, como as outras do painel).
--     Cria a linha se o cliente não tiver assinatura. Cada mudança fica em assinaturas_historico (quem, quando, antes, depois).
--   * Mensalidade já aberta (pendente, a mais antiga, a que a ficha mostra): o valor só muda se a equipe marcar
--     "atualizar a mensalidade aberta". Situação isento ou cancelada: as abertas são canceladas.
--     Revisão (Sourcery, #555): o Pix do Mercado Pago continua pagável depois de apagado aqui, e o aviso recusa
--     valor menor ou mensalidade não pendente (dinheiro recebido sem baixa). Por isso mensalidade com Pix ainda
--     válido (24 h) NÃO é alterada nem cancelada: a resposta avisa e a equipe repete depois que o Pix vencer.
--   * Reativar (ativa/atrasada/suspensa) com uma mensalidade cancelada no mesmo vencimento reabre essa mensalidade
--     (a chave única tenant+vencimento impediria a rotina de abrir outra).
--   * Cliente com cartão recorrente (mp_assinatura_id): o painel ainda não muda o valor nem cancela no Mercado Pago,
--     então recusa mudar o valor ou isentar/cancelar (0 clientes no cartão em 07/12).
--   * Travas na mesma ordem de mensalidade_paga (mensalidades e depois assinaturas), para não dar deadlock.
--   * painel_clientes() ganha adicionais, valor combinado, valor da mensalidade, tolerância, forma, obs e a mensalidade aberta.
--   * painel_historico_assinatura(): as 20 últimas mudanças de um cliente.
-- =====================================================================
begin;

create table if not exists public.assinaturas_historico (
  id        bigint generated always as identity primary key,
  tenant_id text not null references public.tenant_owners(tenant_id) on delete cascade,
  por       uuid,
  em        timestamptz not null default now(),
  antes     jsonb,
  depois    jsonb not null
);
create index if not exists assinaturas_historico_tenant on public.assinaturas_historico (tenant_id, em desc);
alter table public.assinaturas_historico enable row level security;
revoke all on public.assinaturas_historico from public, anon, authenticated;

-- Retrato da assinatura para o histórico (só os campos que a equipe muda).
create or replace function public.assinatura_retrato(p_tenant text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('plano', a.plano, 'situacao', a.situacao, 'adicionais', to_jsonb(a.adicionais),
                            'vence_em', a.vence_em, 'valor_centavos', a.valor_centavos,
                            'tolerancia_dias', a.tolerancia_dias, 'obs', a.obs)
    from public.assinaturas a where a.tenant_id = p_tenant;
$$;

create or replace function public.painel_salvar_assinatura(
  p_tenant text, p_plano text, p_situacao text, p_adicionais text[], p_vence_em date,
  p_valor_centavos int, p_tolerancia_dias int, p_obs text, p_atualizar_aberta boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_antes jsonb; v_depois jsonb; v_plano_atual text; v_adic text[]; v_valor int; v_valor_antes int; v_cartao text;
  v_abertas int := 0; v_canceladas int := 0; v_com_pix int := 0; v_reabertas int := 0;
begin
  perform public.exigir_equipe();
  -- Trava o estabelecimento (serializa a primeira gravação, quando ainda não há linha em assinaturas).
  perform 1 from public.tenant_owners where tenant_id = p_tenant for update;
  if not found then raise exception 'estabelecimento não encontrado'; end if;
  perform 1 from public.mensalidades where tenant_id = p_tenant and situacao in ('pendente', 'cancelada') order by id for update;
  select a.plano, a.mp_assinatura_id into v_plano_atual, v_cartao from public.assinaturas a where a.tenant_id = p_tenant for update;
  -- Plano: os três da tabela; um plano antigo (isento, teste, pro, padrao) só pode ficar como está.
  if p_plano is null or (p_plano not in ('balcao', 'salao', 'clube') and p_plano is distinct from v_plano_atual) then
    raise exception 'plano inválido';
  end if;
  if p_situacao is null or p_situacao not in ('isento', 'teste', 'ativa', 'atrasada', 'suspensa', 'cancelada') then
    raise exception 'situação inválida';
  end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_adic from unnest(coalesce(p_adicionais, '{}')) x;
  if not v_adic <@ array['nfce', 'whatsapp', 'tef', 'caixa_extra']::text[] then raise exception 'adicional inválido'; end if;
  if p_valor_centavos is not null and (p_valor_centavos < 100 or p_valor_centavos > 10000000) then
    raise exception 'valor combinado inválido (de R$ 1,00 a R$ 100.000,00)';
  end if;
  if p_tolerancia_dias is null or p_tolerancia_dias < 0 or p_tolerancia_dias > 60 then raise exception 'tolerância de 0 a 60 dias'; end if;
  if char_length(coalesce(p_obs, '')) > 500 then raise exception 'observação muito longa (até 500 letras)'; end if;
  -- Sem vencimento a rotina não abre a mensalidade: para quem paga, o vencimento é obrigatório.
  if p_plano in ('balcao', 'padrao', 'salao', 'clube') and p_situacao in ('ativa', 'atrasada', 'suspensa') and p_vence_em is null then
    raise exception 'informe o vencimento da mensalidade';
  end if;

  v_antes := public.assinatura_retrato(p_tenant);
  v_valor_antes := public.assinatura_valor(p_tenant);
  insert into public.assinaturas (tenant_id, plano, situacao, adicionais, vence_em, valor_centavos, tolerancia_dias, obs, atualizado_em)
  values (p_tenant, p_plano, p_situacao, v_adic, p_vence_em, p_valor_centavos, p_tolerancia_dias, nullif(trim(coalesce(p_obs, '')), ''), now())
  on conflict (tenant_id) do update set
    plano = excluded.plano, situacao = excluded.situacao, adicionais = excluded.adicionais, vence_em = excluded.vence_em,
    valor_centavos = excluded.valor_centavos, tolerancia_dias = excluded.tolerancia_dias, obs = excluded.obs, atualizado_em = now();
  v_depois := public.assinatura_retrato(p_tenant);
  v_valor := public.assinatura_valor(p_tenant);
  if v_cartao is not null and (v_valor is distinct from v_valor_antes or p_situacao in ('isento', 'cancelada')) then
    raise exception 'cliente paga no cartão recorrente: mudar o valor ou isentar/cancelar ainda é feito no Mercado Pago (o painel não faz)';
  end if;

  if p_situacao in ('isento', 'cancelada') then
    with c as (update public.mensalidades set situacao = 'cancelada'
                where tenant_id = p_tenant and situacao = 'pendente'
                  and (pix_copia is null or pix_expira_em is null or pix_expira_em <= now()) returning 1)
    select count(*) into v_canceladas from c;
    select count(*) into v_com_pix from public.mensalidades where tenant_id = p_tenant and situacao = 'pendente';
  else
    if p_situacao in ('ativa', 'atrasada', 'suspensa') and p_vence_em is not null and coalesce(v_valor, 0) > 0 then
      with r as (update public.mensalidades
                    set situacao = 'pendente', valor_centavos = v_valor, pix_copia = null, pix_qr = null, pix_expira_em = null, mp_pagamento_id = null
                  where tenant_id = p_tenant and vence_em = p_vence_em and situacao = 'cancelada'
                    and not exists (select 1 from public.mensalidades x where x.tenant_id = p_tenant and x.situacao = 'pendente') returning 1)
      select count(*) into v_reabertas from r;
    end if;
    if p_atualizar_aberta and coalesce(v_valor, 0) > 0 then
      with alvo as (select m.id, coalesce(m.pix_copia is not null and m.pix_expira_em > now(), false) pix_vivo from public.mensalidades m
                     where m.tenant_id = p_tenant and m.situacao = 'pendente' order by m.vence_em limit 1),
           u as (update public.mensalidades m
                    set valor_centavos = v_valor, pix_copia = null, pix_qr = null, pix_expira_em = null, mp_pagamento_id = null
                   from alvo where m.id = alvo.id and not alvo.pix_vivo and m.valor_centavos <> v_valor returning 1)
      select (select count(*) from u), (select count(*) from alvo where pix_vivo and (select valor_centavos from public.mensalidades where id = alvo.id) <> v_valor)
        into v_abertas, v_com_pix;
    end if;
  end if;

  if v_antes is distinct from v_depois or v_abertas > 0 or v_canceladas > 0 or v_reabertas > 0 then
    insert into public.assinaturas_historico (tenant_id, por, antes, depois)
    values (p_tenant, auth.uid(), v_antes,
            v_depois || jsonb_build_object('mensalidade_atualizada', v_abertas > 0, 'mensalidade_cancelada', v_canceladas > 0,
                                           'mensalidade_reaberta', v_reabertas > 0));
  end if;
  return v_depois || jsonb_build_object('valor_mensal', v_valor, 'abertas_atualizadas', v_abertas, 'abertas_canceladas', v_canceladas,
                                        'abertas_com_pix', v_com_pix, 'reabertas', v_reabertas);
end;
$$;

create or replace function public.painel_historico_assinatura(p_tenant text)
returns table (em timestamptz, por_email text, antes jsonb, depois jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_equipe();
  return query select h.em, u.email::text, h.antes, h.depois
    from public.assinaturas_historico h left join auth.users u on u.id = h.por
   where h.tenant_id = p_tenant order by h.em desc limit 20;
end;
$$;

-- A lista ganha colunas: o tipo de retorno muda, então sai e volta.
drop function if exists public.painel_clientes();
create function public.painel_clientes()
returns table (tenant_id text, nome text, plano text, situacao text, vence_em date, entrada timestamptz,
               ultimo_uso timestamptz, vendas_30d bigint, implantacao jsonb, atendimento jsonb, primeiros_passos jsonb,
               responsavel text, telefone text, obs text,
               adicionais text[], valor_centavos int, valor_mensal int, tolerancia_dias int, forma text,
               assinatura_obs text, aberta jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.exigir_equipe();
  return query
    select t.tenant_id,
           coalesce(nullif(trim(s.value->>'clubName'), ''), t.business_name, t.tenant_id),
           a.plano, a.situacao, a.vence_em, t.created_at,
           (select max(v.updated_at) from public.sales v where v.tenant_id = t.tenant_id),
           (select count(*) from public.sales v where v.tenant_id = t.tenant_id and v.deleted_at is null
              and v.updated_at > now() - interval '30 days'),
           s.value->'implantacao', s.value->'atendimento', s.value->'primeirosPassos',
           k.responsavel, k.telefone, k.obs,
           a.adicionais, a.valor_centavos, public.assinatura_valor(t.tenant_id), a.tolerancia_dias, a.forma, a.obs,
           (select jsonb_build_object('id', m.id, 'vence_em', m.vence_em, 'valor_centavos', m.valor_centavos,
                                      'tem_pix', m.pix_copia is not null,
                                      'pix_ate', case when m.pix_copia is not null and m.pix_expira_em > now() then m.pix_expira_em end)
              from public.mensalidades m where m.tenant_id = t.tenant_id and m.situacao = 'pendente'
             order by m.vence_em limit 1)
      from public.tenant_owners t
      left join public.assinaturas a on a.tenant_id = t.tenant_id
      left join public.app_data s on s.tenant_id = t.tenant_id and s.key = 'cantina2:settings'
      left join public.clientes_contato k on k.tenant_id = t.tenant_id
     order by t.created_at;
end;
$$;

revoke all on function public.assinatura_retrato(text) from public, anon, authenticated;
revoke all on function public.painel_salvar_assinatura(text, text, text, text[], date, int, int, text, boolean),
  public.painel_historico_assinatura(text), public.painel_clientes() from public, anon;
grant execute on function public.painel_salvar_assinatura(text, text, text, text[], date, int, int, text, boolean),
  public.painel_historico_assinatura(text), public.painel_clientes() to authenticated;

commit;
