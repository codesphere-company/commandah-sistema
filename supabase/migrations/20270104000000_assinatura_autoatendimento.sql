-- =====================================================================
-- 20270104000000 — Minha Assinatura: o cliente cuida da própria assinatura (11/12/2026)
-- =====================================================================
-- Pedido do dono (11/12): cancelar, subir/descer de plano, adicionais, histórico, cartão e dados para a nota.
-- Regras decididas pelo dono:
--   * Cancelar vale no fim do mês pago; depois fica só consulta (dados salvos). Mês não pago (atrasada/suspensa):
--     cancela na hora. Sem devolução. O cartão recorrente é cancelado pela função mensalidade (e pela rotina).
--   * Subir de plano (ou ligar adicional) libera na hora e cobra a diferença proporcional aos dias que faltam até o
--     vencimento: mensalidade tipo 'diferenca', com vencimento hoje, paga por Pix. Não anda o vencimento.
--   * Descer de plano (ou desligar adicional) vale no próximo vencimento (troca_em); sem devolução.
--   * Valor combinado (assinaturas.valor_centavos, fundador) não muda sozinho: o cliente fala com o Commandah.
-- Também:
--   * 'cancelada' passa a ser só consulta (como 'teste_vencido'): o gatilho recusa gravação do navegador.
--     Em 11/12 nenhum estabelecimento estava cancelado (só o clube isento e 1 teste).
--   * Cancelada pode escolher um plano de novo (assinatura_escolher_plano) e pagar para voltar.
--   * mensalidades ganha tipo ('mensal' | 'diferenca'); a chave única tenant+vencimento vale só para 'mensal'.
-- ROLLBACK no fim do arquivo.
-- =====================================================================
begin;

alter table public.assinaturas add column if not exists plano_proximo text;
alter table public.assinaturas add column if not exists adicionais_proximos text[];
alter table public.assinaturas add column if not exists troca_em date;
alter table public.assinaturas add column if not exists cancelar_em date;
alter table public.assinaturas add column if not exists cancelamento_motivo text;
alter table public.assinaturas add column if not exists dados_nota jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.assinaturas add constraint assinaturas_plano_proximo_valido check (plano_proximo is null or plano_proximo in ('balcao', 'salao', 'clube'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.assinaturas add constraint assinaturas_adicionais_proximos_validos
    check (adicionais_proximos is null or adicionais_proximos <@ array['nfce', 'whatsapp', 'tef', 'caixa_extra']::text[]);
exception when duplicate_object then null; end $$;

alter table public.mensalidades add column if not exists tipo text not null default 'mensal';
alter table public.mensalidades add column if not exists descricao text;
do $$ begin
  alter table public.mensalidades add constraint mensalidades_tipo_valido check (tipo in ('mensal', 'diferenca'));
exception when duplicate_object then null; end $$;
alter table public.mensalidades drop constraint if exists mensalidades_tenant_id_vence_em_key;
-- A cancelada não ocupa a data: quem volta a assinar no mesmo dia ganha mensalidade nova (revisão do #627).
create unique index if not exists mensalidades_mensal_unica on public.mensalidades (tenant_id, vence_em) where tipo = 'mensal' and situacao <> 'cancelada';
-- Um pagamento do Mercado Pago paga uma mensalidade só (a rotina reconfere os últimos pagamentos do cartão todo dia).
create unique index if not exists mensalidades_mp_paga_unica on public.mensalidades (mp_pagamento_id) where situacao = 'paga' and mp_pagamento_id is not null;

-- Preço de tabela de um plano + adicionais (mesma conta de assinatura_valor, sem o valor combinado).
create or replace function public.plano_preco(p_plano text, p_adic text[])
returns int language sql immutable set search_path = '' as $$
  select case p_plano when 'balcao' then 14900 when 'padrao' then 14900 when 'salao' then 29900 when 'clube' then 49900 else null end
    + case when 'nfce' = any(coalesce(p_adic, '{}')) and p_plano in ('balcao', 'padrao') then 7900 else 0 end
    + case when 'whatsapp' = any(coalesce(p_adic, '{}')) and p_plano <> 'clube' then 5900 else 0 end
    + case when 'tef' = any(coalesce(p_adic, '{}')) then 4900 else 0 end
    + case when 'caixa_extra' = any(coalesce(p_adic, '{}')) then 2900 else 0 end;
$$;
create or replace function public.plano_nivel(p_plano text)
returns int language sql immutable set search_path = '' as $$
  select case p_plano when 'balcao' then 0 when 'padrao' then 0 when 'salao' then 1 when 'clube' then 2 else null end;
$$;

-- Valor da mensalidade de um vencimento: a partir de troca_em vale o plano/adicionais agendados (descer de plano).
create or replace function public.assinatura_valor_em(p_tenant text, p_vence date)
returns int language sql stable security definer set search_path = '' as $$
  select case when a.troca_em is not null and p_vence >= a.troca_em
              then coalesce(a.valor_centavos, public.plano_preco(coalesce(a.plano_proximo, a.plano), coalesce(a.adicionais_proximos, a.adicionais)))
              else public.assinatura_valor(p_tenant) end
    from public.assinaturas a where a.tenant_id = p_tenant;
$$;

-- Abre a mensalidade do vencimento atual se ainda não existe (a função mensalidade chama antes de cobrar).
create or replace function public.mensalidade_garantir(p_tenant text)
returns void language plpgsql security definer set search_path = '' as $$
declare a public.assinaturas; v int;
begin
  -- Mesma ordem de travas do cancelar e do pagar (mensalidades, depois assinaturas): não cria conta para quem
  -- acabou de cancelar nem trava em deadlock (revisão do #627).
  perform 1 from public.mensalidades where tenant_id = p_tenant and situacao = 'pendente' order by id for update;
  select * into a from public.assinaturas where tenant_id = p_tenant for update;
  if not found or a.vence_em is null or a.plano not in ('balcao', 'padrao', 'salao', 'clube')
     or a.situacao not in ('ativa', 'atrasada', 'suspensa', 'teste', 'teste_vencido', 'cancelada') then return; end if;
  -- Cancelada só paga depois de escolher o plano de novo (assinatura_escolher_plano limpa cancelar_em).
  if a.situacao = 'cancelada' and a.cancelar_em is not null then return; end if;
  if a.situacao <> 'cancelada' and a.cancelar_em is not null and a.vence_em >= a.cancelar_em then return; end if;
  -- Mensalidade aberta sem Pix válido fica sempre com o valor de agora (o Pix vencido não segura preço velho).
  update public.mensalidades m set valor_centavos = public.assinatura_valor_em(p_tenant, m.vence_em), pix_copia = null, pix_qr = null, pix_expira_em = null
   where m.tenant_id = p_tenant and m.situacao = 'pendente' and m.tipo = 'mensal'
     and (m.pix_copia is null or m.pix_expira_em is null or m.pix_expira_em <= now())
     and coalesce(public.assinatura_valor_em(p_tenant, m.vence_em), 0) > 0
     and m.valor_centavos <> public.assinatura_valor_em(p_tenant, m.vence_em);
  v := public.assinatura_valor_em(p_tenant, a.vence_em);
  if coalesce(v, 0) <= 0 then return; end if;
  insert into public.mensalidades (tenant_id, vence_em, valor_centavos, tipo)
  values (p_tenant, a.vence_em, v, 'mensal')
  on conflict (tenant_id, vence_em) where tipo = 'mensal' and situacao <> 'cancelada' do nothing;
end;
$$;

-- Paga: igual a 20270102000000, mais: diferença não anda o vencimento; cancelada volta a ativa (pagou para voltar).
-- Revisão do #627: o mesmo pagamento não paga duas vezes; pagar o mês seguinte desfaz o cancelamento marcado
-- (pagou, continua); pagar a diferença atrasada tira a suspensão que era só por ela.
create or replace function public.mensalidade_paga(p_id bigint, p_mp_id text, p_forma text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare v_m public.mensalidades; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_mp_id is not null and exists (select 1 from public.mensalidades x where x.mp_pagamento_id = p_mp_id and x.situacao = 'paga' and x.id <> p_id) then
    return false;
  end if;
  update public.mensalidades set situacao = 'paga', mp_pagamento_id = p_mp_id, forma_paga = p_forma, pago_em = now(),
         pix_copia = null, pix_qr = null
   where id = p_id and situacao = 'pendente' returning * into v_m;
  if not found then return false; end if;
  if v_m.tipo = 'diferenca' then
    update public.assinaturas a set situacao = case when v_hoje > a.vence_em then 'atrasada' else 'ativa' end, atualizado_em = now()
     where a.tenant_id = v_m.tenant_id and a.situacao = 'suspensa' and a.vence_em is not null and v_hoje <= a.vence_em + a.tolerancia_dias
       and not exists (select 1 from public.mensalidades d where d.tenant_id = a.tenant_id and d.tipo = 'diferenca' and d.situacao = 'pendente'
                          and v_hoje > d.vence_em + a.tolerancia_dias);
    return true;
  end if;
  update public.assinaturas
     set vence_em = case when situacao in ('teste', 'teste_vencido', 'cancelada')
                         then ((now() at time zone 'America/Sao_Paulo')::date + interval '1 month')::date
                         else (greatest(coalesce(vence_em, v_m.vence_em), v_m.vence_em) + interval '1 month')::date end,
         situacao = case when situacao in ('atrasada', 'suspensa', 'teste', 'teste_vencido', 'cancelada') then 'ativa' else situacao end,
         cancelar_em = case when situacao = 'cancelada' or v_m.vence_em >= cancelar_em then null else cancelar_em end,
         cancelamento_motivo = case when situacao = 'cancelada' or v_m.vence_em >= cancelar_em then null else cancelamento_motivo end,
         atualizado_em = now()
   where tenant_id = v_m.tenant_id;
  return true;
end
$$;

-- Rotina diária: cancelamentos e trocas que chegaram, abre mensalidades, atrasa/suspende, vence o teste.
create or replace function public.mensalidades_rotina()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare v_abertas int := 0; v_atrasadas int := 0; v_suspensas int := 0; v_testes int := 0; v_canceladas int := 0; v_trocas int := 0;
        v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- Mesma ordem de travas de mensalidade_paga e do cancelar (mensalidades, depois assinaturas): sem deadlock.
  perform 1 from public.mensalidades where situacao = 'pendente' order by id for update;
  with c as (
    update public.assinaturas a set situacao = 'cancelada', plano_proximo = null, adicionais_proximos = null, troca_em = null, atualizado_em = now()
     where a.cancelar_em is not null and a.cancelar_em <= v_hoje and a.situacao in ('ativa', 'atrasada', 'suspensa') returning a.tenant_id)
  select count(*) into v_canceladas from c;
  -- Mensalidade aberta de quem já está cancelado sai (menos a que tem Pix ainda válido: o Mercado Pago aceitaria;
  -- se for paga, a assinatura volta). Quem escolheu o plano de novo (cancelar_em vazio) está pagando para voltar.
  update public.mensalidades m set situacao = 'cancelada'
    from public.assinaturas a
   where a.tenant_id = m.tenant_id and a.situacao = 'cancelada' and a.cancelar_em is not null and m.situacao = 'pendente' and m.tipo = 'mensal'
     and (m.pix_copia is null or m.pix_expira_em is null or m.pix_expira_em <= now());
  with t as (
    update public.assinaturas a
       set plano = coalesce(a.plano_proximo, a.plano), adicionais = coalesce(a.adicionais_proximos, a.adicionais),
           plano_proximo = null, adicionais_proximos = null, troca_em = null, atualizado_em = now()
     where a.troca_em is not null and a.troca_em <= v_hoje and a.situacao in ('ativa', 'atrasada', 'suspensa') returning 1)
  select count(*) into v_trocas from t;
  with novas as (
    insert into public.mensalidades (tenant_id, vence_em, valor_centavos, tipo)
    select a.tenant_id, a.vence_em, public.assinatura_valor_em(a.tenant_id, a.vence_em), 'mensal'
      from public.assinaturas a
     where a.plano in ('balcao', 'padrao', 'salao', 'clube') and a.situacao in ('ativa', 'atrasada', 'suspensa')
       and a.vence_em is not null and a.vence_em - 5 <= v_hoje
       and (a.cancelar_em is null or a.vence_em < a.cancelar_em)
       and coalesce(public.assinatura_valor_em(a.tenant_id, a.vence_em), 0) > 0
    on conflict (tenant_id, vence_em) where tipo = 'mensal' and situacao <> 'cancelada' do nothing returning 1)
  select count(*) into v_abertas from novas;
  -- Suspende quem passou da tolerância na mensalidade ou na diferença de plano não paga (subiu e não pagou).
  with s as (
    update public.assinaturas a set situacao = 'suspensa', atualizado_em = now()
     where a.plano in ('balcao', 'padrao', 'salao', 'clube') and a.situacao in ('ativa', 'atrasada')
       and ((a.vence_em is not null and v_hoje > a.vence_em + a.tolerancia_dias)
            or exists (select 1 from public.mensalidades d where d.tenant_id = a.tenant_id and d.tipo = 'diferenca' and d.situacao = 'pendente'
                          and v_hoje > d.vence_em + a.tolerancia_dias)) returning 1)
  select count(*) into v_suspensas from s;
  with t as (
    update public.assinaturas a set situacao = 'atrasada', atualizado_em = now()
     where a.plano in ('balcao', 'padrao', 'salao', 'clube') and a.situacao = 'ativa'
       and a.vence_em is not null and v_hoje > a.vence_em returning 1)
  select count(*) into v_atrasadas from t;
  with v as (
    update public.assinaturas a set situacao = 'teste_vencido', atualizado_em = now()
     where a.situacao = 'teste' and a.teste_ate is not null and a.teste_ate < v_hoje returning 1)
  select count(*) into v_testes from v;
  return jsonb_build_object('abertas', v_abertas, 'atrasadas', v_atrasadas, 'suspensas', v_suspensas, 'testes_vencidos', v_testes,
                            'canceladas', v_canceladas, 'trocas', v_trocas);
end
$$;

-- Cliente muda plano e adicionais. Sobe na hora (com diferença); desce no próximo vencimento.
create or replace function public.assinatura_mudar(p_plano text, p_adicionais text[])
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_tenant text := public.current_tenant_id(); a public.assinaturas; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  v_adic text[]; v_plano_agora text; v_adic_agora text[]; v_prox_plano text; v_prox_adic text[]; v_troca date;
  v0 int; v1 int; v_ciclo int; v_dif int := 0; v_antes jsonb; v_nome text;
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_plano is null or p_plano not in ('balcao', 'salao', 'clube') then raise exception 'Plano inválido.'; end if;
  select coalesce(array_agg(distinct x order by x), '{}') into v_adic from unnest(coalesce(p_adicionais, '{}')) x;
  if not v_adic <@ array['nfce', 'whatsapp', 'tef', 'caixa_extra']::text[] then raise exception 'Adicional inválido.'; end if;
  -- Mesma ordem de travas de mensalidade_paga (mensalidades, depois assinaturas).
  perform 1 from public.mensalidades where tenant_id = v_tenant and situacao = 'pendente' order by id for update;
  select * into a from public.assinaturas where tenant_id = v_tenant for update;
  if not found or a.plano not in ('balcao', 'padrao', 'salao', 'clube') then raise exception 'Este estabelecimento não tem mensalidade.'; end if;
  if a.situacao in ('teste', 'teste_vencido', 'cancelada') then raise exception 'Escolha o plano em Plano para começar a assinatura.'; end if;
  -- Vencida (atrasada) também não: a troca cairia num vencimento que já passou (revisão do #627).
  if a.situacao in ('suspensa', 'atrasada') then raise exception 'Pague a mensalidade em aberto antes de mudar o plano.'; end if;
  if a.situacao <> 'ativa' then raise exception 'A assinatura não pode ser mudada agora.'; end if;
  -- O caixa extra ainda não trava nada no sistema: não se vende por aqui (quem já tem pode manter ou desligar).
  if 'caixa_extra' = any(v_adic) and not ('caixa_extra' = any(coalesce(a.adicionais, '{}'))) then
    raise exception 'O caixa extra ainda não está à venda.';
  end if;
  if a.valor_centavos is not null then raise exception 'Seu valor é combinado com o Commandah. Para mudar o plano, fale com a gente.'; end if;
  if a.cancelar_em is not null then raise exception 'Desfaça o cancelamento antes de mudar o plano.'; end if;
  v_antes := public.assinatura_retrato(v_tenant) || jsonb_build_object('plano_proximo', a.plano_proximo, 'adicionais_proximos', to_jsonb(a.adicionais_proximos));
  -- O que sobe vale agora; o que desce fica para o próximo vencimento.
  v_plano_agora := case when public.plano_nivel(p_plano) > public.plano_nivel(a.plano) then p_plano
                        when a.plano = 'padrao' then 'balcao' else a.plano end;
  select coalesce(array_agg(distinct x order by x), '{}') into v_adic_agora from unnest(coalesce(a.adicionais, '{}') || v_adic) x;
  if v_plano_agora = p_plano and v_adic_agora = v_adic then v_prox_plano := null; v_prox_adic := null; v_troca := null;
  else v_prox_plano := p_plano; v_prox_adic := v_adic; v_troca := a.vence_em; end if;
  v0 := public.plano_preco(a.plano, a.adicionais);
  v1 := public.plano_preco(v_plano_agora, v_adic_agora);
  if v1 > v0 and a.vence_em is not null and a.vence_em > v_hoje then
    v_ciclo := a.vence_em - (a.vence_em - interval '1 month')::date;
    v_dif := round((v1 - v0)::numeric * (a.vence_em - v_hoje) / greatest(v_ciclo, 1));
  end if;
  update public.assinaturas set plano = v_plano_agora, adicionais = v_adic_agora, plano_proximo = v_prox_plano,
         adicionais_proximos = v_prox_adic, troca_em = v_troca, atualizado_em = now()
   where tenant_id = v_tenant;
  v_nome := case v_plano_agora when 'balcao' then 'Balcão' when 'salao' then 'Salão' else 'Clube' end;
  if v_dif >= 100 then
    insert into public.mensalidades (tenant_id, vence_em, valor_centavos, tipo, descricao)
    values (v_tenant, v_hoje, v_dif, 'diferenca', 'Diferença do plano ' || v_nome || ' (' || (a.vence_em - v_hoje) || ' dias até ' || to_char(a.vence_em, 'DD/MM') || ')');
  end if;
  -- A mensalidade do próximo vencimento já aberta passa ao valor novo (menos com Pix ainda válido).
  update public.mensalidades m set valor_centavos = public.assinatura_valor_em(v_tenant, m.vence_em), pix_copia = null, pix_qr = null,
         pix_expira_em = null, mp_pagamento_id = null
   where m.tenant_id = v_tenant and m.situacao = 'pendente' and m.tipo = 'mensal'
     and (m.pix_copia is null or m.pix_expira_em is null or m.pix_expira_em <= now())
     and m.valor_centavos <> public.assinatura_valor_em(v_tenant, m.vence_em);
  -- Pix válido com o preço antigo: o Mercado Pago aceitaria o valor velho. Não muda até ele vencer (desfaz tudo).
  if exists (select 1 from public.mensalidades m where m.tenant_id = v_tenant and m.situacao = 'pendente' and m.tipo = 'mensal'
              and m.pix_copia is not null and m.pix_expira_em > now()
              and m.valor_centavos <> public.assinatura_valor_em(v_tenant, m.vence_em)) then
    raise exception 'Já existe um Pix gerado para a mensalidade. Pague esse Pix ou espere ele vencer (até 24 horas) para mudar o plano.';
  end if;
  insert into public.assinaturas_historico (tenant_id, por, antes, depois)
  values (v_tenant, auth.uid(), v_antes, public.assinatura_retrato(v_tenant)
          || jsonb_build_object('origem', 'cliente', 'plano_proximo', v_prox_plano, 'adicionais_proximos', to_jsonb(v_prox_adic), 'diferenca_centavos', v_dif));
  return jsonb_build_object('plano', v_plano_agora, 'adicionais', to_jsonb(v_adic_agora), 'plano_proximo', v_prox_plano,
                            'adicionais_proximos', to_jsonb(v_prox_adic), 'troca_em', v_troca, 'diferenca_centavos', case when v_dif >= 100 then v_dif else 0 end);
end;
$$;

-- Cliente cancela: vale no fim do mês pago. Mês não pago: na hora.
create or replace function public.assinatura_cancelar(p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant text := public.current_tenant_id(); a public.assinaturas; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
        v_em date; v_agora boolean; v_motivo text := nullif(left(trim(coalesce(p_motivo, '')), 300), '');
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  perform 1 from public.mensalidades where tenant_id = v_tenant and situacao = 'pendente' order by id for update;
  select * into a from public.assinaturas where tenant_id = v_tenant for update;
  if not found or a.plano not in ('balcao', 'padrao', 'salao', 'clube') or a.situacao not in ('ativa', 'atrasada', 'suspensa') then
    raise exception 'Não há assinatura para cancelar.';
  end if;
  if a.cancelar_em is not null then raise exception 'O cancelamento já está marcado.'; end if;
  v_agora := not (a.situacao = 'ativa' and a.vence_em is not null and a.vence_em > v_hoje);
  v_em := case when v_agora then v_hoje else a.vence_em end;
  update public.assinaturas set cancelar_em = v_em, cancelamento_motivo = v_motivo, plano_proximo = null, adicionais_proximos = null, troca_em = null,
         situacao = case when v_agora then 'cancelada' else situacao end, atualizado_em = now()
   where tenant_id = v_tenant;
  update public.mensalidades set situacao = 'cancelada'
   where tenant_id = v_tenant and situacao = 'pendente' and tipo = 'mensal' and (v_agora or vence_em >= v_em)
     and (pix_copia is null or pix_expira_em is null or pix_expira_em <= now());
  insert into public.assinaturas_historico (tenant_id, por, antes, depois)
  values (v_tenant, auth.uid(), public.assinatura_retrato(v_tenant) || jsonb_build_object('situacao', a.situacao),
          public.assinatura_retrato(v_tenant) || jsonb_build_object('origem', 'cliente', 'cancelar_em', v_em, 'motivo', v_motivo));
  return jsonb_build_object('cancelar_em', v_em, 'na_hora', v_agora);
end;
$$;

-- Desfaz o cancelamento marcado (antes de chegar a data).
create or replace function public.assinatura_desfazer_cancelamento()
returns void language plpgsql security definer set search_path = '' as $$
declare v_tenant text := public.current_tenant_id(); a public.assinaturas;
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  perform 1 from public.mensalidades where tenant_id = v_tenant and situacao in ('pendente', 'cancelada') order by id for update;
  select * into a from public.assinaturas where tenant_id = v_tenant for update;
  if not found or a.cancelar_em is null or a.situacao = 'cancelada' then raise exception 'Não há cancelamento para desfazer.'; end if;
  update public.assinaturas set cancelar_em = null, cancelamento_motivo = null, atualizado_em = now() where tenant_id = v_tenant;
  update public.mensalidades set situacao = 'pendente', valor_centavos = public.assinatura_valor_em(v_tenant, vence_em),
         pix_copia = null, pix_qr = null, pix_expira_em = null, mp_pagamento_id = null
   where tenant_id = v_tenant and tipo = 'mensal' and situacao = 'cancelada' and vence_em = a.vence_em
     and id = (select max(x.id) from public.mensalidades x where x.tenant_id = v_tenant and x.tipo = 'mensal' and x.situacao = 'cancelada' and x.vence_em = a.vence_em)
     and not exists (select 1 from public.mensalidades x where x.tenant_id = v_tenant and x.tipo = 'mensal' and x.situacao in ('pendente', 'paga') and x.vence_em = a.vence_em);
  insert into public.assinaturas_historico (tenant_id, por, antes, depois)
  values (v_tenant, auth.uid(), jsonb_build_object('cancelar_em', a.cancelar_em), public.assinatura_retrato(v_tenant) || jsonb_build_object('origem', 'cliente', 'cancelamento_desfeito', true));
end;
$$;

-- Dados para a nota da mensalidade.
create or replace function public.assinatura_dados_nota(p_documento text, p_razao text, p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_tenant text := public.current_tenant_id(); v_doc text := regexp_replace(coalesce(p_documento, ''), '\D', '', 'g');
        v_razao text := regexp_replace(trim(coalesce(p_razao, '')), '\s+', ' ', 'g'); v_email text := lower(trim(coalesce(p_email, ''))); v jsonb;
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if char_length(v_doc) not in (11, 14) then raise exception 'Informe um CPF (11 números) ou CNPJ (14 números).'; end if;
  if char_length(v_razao) < 2 or char_length(v_razao) > 120 then raise exception 'Informe o nome ou a razão social (até 120 letras).'; end if;
  if char_length(v_email) > 120 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Informe um e-mail válido.'; end if;
  v := jsonb_build_object('documento', v_doc, 'razao', v_razao, 'email', v_email);
  update public.assinaturas set dados_nota = v, atualizado_em = now() where tenant_id = v_tenant;
  if not found then raise exception 'Este estabelecimento não tem assinatura.'; end if;
  return v;
end;
$$;

-- Histórico de pagamentos (sem os dados do Pix).
create or replace function public.minhas_mensalidades()
returns table (id bigint, tipo text, descricao text, vence_em date, valor_centavos int, situacao text, forma_paga text, pago_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare v_tenant text := public.current_tenant_id();
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query select m.id, m.tipo, m.descricao, m.vence_em, m.valor_centavos, m.situacao, m.forma_paga, m.pago_em
    from public.mensalidades m where m.tenant_id = v_tenant and m.situacao in ('paga', 'pendente')
   order by coalesce(m.pago_em, m.criada_em) desc, m.id desc limit 36;
end;
$$;

-- Escolher plano: igual a 20270102000000, mais a cancelada (voltar a assinar).
create or replace function public.assinatura_escolher_plano(p_plano text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_tenant text := public.current_tenant_id(); v_sit text; v_plano text;
begin
  if v_tenant is null or not public.is_admin_like() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_plano is null or p_plano not in ('balcao', 'salao', 'clube') then raise exception 'plano inválido'; end if;
  perform 1 from public.mensalidades where tenant_id = v_tenant and situacao = 'pendente' order by id for update;
  select situacao, plano into v_sit, v_plano from public.assinaturas where tenant_id = v_tenant for update;
  if v_sit is null or v_sit not in ('teste', 'teste_vencido', 'cancelada') then raise exception 'o plano só é escolhido aqui durante o teste ou para voltar a assinar'; end if;
  if p_plano is not distinct from v_plano and v_sit <> 'cancelada' then return; end if;
  if exists (select 1 from public.mensalidades m where m.tenant_id = v_tenant and m.situacao = 'pendente'
              and m.pix_copia is not null and m.pix_expira_em > now()) then
    raise exception 'Já existe um Pix gerado para o plano anterior. Pague ou espere ele vencer (até 30 minutos) para trocar.';
  end if;
  -- Cancelada que escolhe o plano: cancelar_em vazio marca "pagando para voltar" (rotina e mensalidade_garantir).
  update public.assinaturas set plano = p_plano, vence_em = (now() at time zone 'America/Sao_Paulo')::date,
         plano_proximo = null, adicionais_proximos = null, troca_em = null, cancelar_em = null, cancelamento_motivo = null, atualizado_em = now()
   where tenant_id = v_tenant;
  update public.mensalidades set valor_centavos = public.assinatura_valor(v_tenant), pix_copia = null, pix_qr = null,
         pix_expira_em = null, mp_pagamento_id = null
   where tenant_id = v_tenant and situacao = 'pendente' and tipo = 'mensal';
end;
$$;

-- Painel da equipe: igual a 20270102020000_painel_teste, mais (revisão do #627): a mudança da equipe limpa o que o
-- cliente agendou (troca de plano, cancelamento) e a "mensalidade aberta" do painel é só a mensal (não a diferença).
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
  if p_situacao is null or p_situacao not in ('isento', 'teste', 'teste_vencido', 'ativa', 'atrasada', 'suspensa', 'cancelada') then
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
    valor_centavos = excluded.valor_centavos, tolerancia_dias = excluded.tolerancia_dias, obs = excluded.obs, atualizado_em = now(),
    -- 11/12 (revisão do #627): mudou plano ou adicionais pelo painel, a troca agendada pelo cliente sai; mudou a
    -- situação (ou isentou), o cancelamento marcado sai. Senão a rotina desfaria a mudança da equipe depois.
    plano_proximo = case when excluded.plano is distinct from assinaturas.plano or excluded.adicionais is distinct from assinaturas.adicionais then null else assinaturas.plano_proximo end,
    adicionais_proximos = case when excluded.plano is distinct from assinaturas.plano or excluded.adicionais is distinct from assinaturas.adicionais then null else assinaturas.adicionais_proximos end,
    troca_em = case when excluded.plano is distinct from assinaturas.plano or excluded.adicionais is distinct from assinaturas.adicionais then null else assinaturas.troca_em end,
    cancelar_em = case when excluded.situacao is distinct from assinaturas.situacao or excluded.situacao = 'isento' then null else assinaturas.cancelar_em end,
    cancelamento_motivo = case when excluded.situacao is distinct from assinaturas.situacao or excluded.situacao = 'isento' then null else assinaturas.cancelamento_motivo end;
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
                  where tenant_id = p_tenant and vence_em = p_vence_em and situacao = 'cancelada' and tipo = 'mensal'
                    and id = (select max(y.id) from public.mensalidades y where y.tenant_id = p_tenant and y.vence_em = p_vence_em and y.situacao = 'cancelada' and y.tipo = 'mensal')
                    and not exists (select 1 from public.mensalidades x where x.tenant_id = p_tenant and x.situacao = 'pendente' and x.tipo = 'mensal') returning 1)
      select count(*) into v_reabertas from r;
    end if;
    if p_atualizar_aberta and coalesce(v_valor, 0) > 0 then
      with alvo as (select m.id, coalesce(m.pix_copia is not null and m.pix_expira_em > now(), false) pix_vivo from public.mensalidades m
                     where m.tenant_id = p_tenant and m.situacao = 'pendente' and m.tipo = 'mensal' order by m.vence_em limit 1),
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

create or replace function public.painel_clientes()
returns table (tenant_id text, nome text, plano text, situacao text, vence_em date, entrada timestamptz,
               ultimo_uso timestamptz, vendas_30d bigint, implantacao jsonb, atendimento jsonb, primeiros_passos jsonb,
               responsavel text, telefone text, obs text,
               adicionais text[], valor_centavos int, valor_mensal int, tolerancia_dias int, forma text,
               assinatura_obs text, aberta jsonb, teste_ate date)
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
              from public.mensalidades m where m.tenant_id = t.tenant_id and m.situacao = 'pendente' and m.tipo = 'mensal'
             order by m.vence_em limit 1),
           a.teste_ate
      from public.tenant_owners t
      left join public.assinaturas a on a.tenant_id = t.tenant_id
      left join public.app_data s on s.tenant_id = t.tenant_id and s.key = 'cantina2:settings'
      left join public.clientes_contato k on k.tenant_id = t.tenant_id
     order by t.created_at;
end;
$$;

-- 'cancelada' também é só consulta.
create or replace function public.tenant_pode_gravar(p_tenant text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.assinaturas a where a.tenant_id = p_tenant and a.situacao in ('teste_vencido', 'cancelada'));
$$;
create or replace function public.trava_teste_vencido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_tenant text := case when tg_op = 'DELETE' then old.tenant_id else new.tenant_id end;
begin
  if coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '') = 'authenticated'
     and not public.tenant_pode_gravar(v_tenant) then
    if exists (select 1 from public.assinaturas a where a.tenant_id = v_tenant and a.situacao = 'cancelada') then
      raise exception 'ASSINATURA_CANCELADA: a assinatura foi cancelada; escolha um plano para voltar' using errcode = 'P0001';
    end if;
    raise exception 'TESTE_VENCIDO: o teste grátis acabou; escolha um plano para continuar' using errcode = 'P0001';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- O navegador recebe também o que está agendado.
create or replace function public.meu_plano_info()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('plano', a.plano, 'situacao', a.situacao, 'adicionais', to_jsonb(coalesce(a.adicionais, '{}')),
                            'vence_em', a.vence_em, 'tolerancia_dias', a.tolerancia_dias, 'teste_ate', a.teste_ate,
                            'cancelar_em', a.cancelar_em, 'troca_em', a.troca_em, 'plano_proximo', a.plano_proximo)
    from public.assinaturas a where a.tenant_id = public.current_tenant_id();
$$;

revoke all on function public.plano_preco(text, text[]), public.plano_nivel(text) from public, anon;
grant execute on function public.plano_preco(text, text[]), public.plano_nivel(text) to authenticated, service_role;
revoke all on function public.assinatura_valor_em(text, date), public.mensalidade_garantir(text), public.mensalidade_paga(bigint, text, text),
  public.mensalidades_rotina() from public, anon, authenticated;
grant execute on function public.assinatura_valor_em(text, date), public.mensalidade_garantir(text), public.mensalidade_paga(bigint, text, text),
  public.mensalidades_rotina() to service_role;
revoke all on function public.assinatura_mudar(text, text[]), public.assinatura_cancelar(text), public.assinatura_desfazer_cancelamento(),
  public.assinatura_dados_nota(text, text, text), public.minhas_mensalidades(), public.assinatura_escolher_plano(text) from public, anon;
grant execute on function public.assinatura_mudar(text, text[]), public.assinatura_cancelar(text), public.assinatura_desfazer_cancelamento(),
  public.assinatura_dados_nota(text, text, text), public.minhas_mensalidades(), public.assinatura_escolher_plano(text) to authenticated;
revoke all on function public.trava_teste_vencido() from public, anon, authenticated;
revoke all on function public.tenant_pode_gravar(text) from public, anon;
grant execute on function public.tenant_pode_gravar(text) to authenticated, service_role;

commit;
-- ROLLBACK (front antes): recriar mensalidades_rotina, mensalidade_paga, assinatura_escolher_plano, meu_plano_info de
-- 20270102000000, tenant_pode_gravar/trava_teste_vencido de 20270102010000 e painel_salvar_assinatura/painel_clientes de
-- 20270102020000; drop das funções novas (plano_preco, plano_nivel,
-- assinatura_valor_em, mensalidade_garantir, assinatura_mudar, assinatura_cancelar, assinatura_desfazer_cancelamento,
-- assinatura_dados_nota, minhas_mensalidades); drop index mensalidades_mensal_unica e mensalidades_mp_paga_unica e
-- alter table mensalidades add constraint mensalidades_tenant_id_vence_em_key unique (tenant_id, vence_em) (só se não houver 'diferenca');
-- colunas novas podem ficar.
