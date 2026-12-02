-- 02/12/2026 (pedido do dono): o caixa do clube é aberto e fechado por uma pessoa só, então ela precisa poder
-- abrir vários caixas. cash_turno_abrir passa a pular a regra "uma pessoa, um turno" quando o ajuste
-- settings.caixaVariosPorPessoa estiver ligado. Corpo copiado da definição em produção (02/12); só o bloco
-- do outro_turno mudou. Sem o ajuste, nada muda.

CREATE OR REPLACE FUNCTION public.cash_turno_abrir(p_caixa text, p_contado numeric, p_nota text, p_turno jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_tenant text := public.cash_turno_checar();
  v_me text := public.current_staff_id();
  v_row public.cash_turnos%rowtype;
  v_outro jsonb;
  v_history jsonb;
  v_abertos int;
  v_turno jsonb;
  v_dif numeric;
  v_nome text;
begin
  if coalesce(p_caixa, '') = '' or length(p_caixa) > 60 then
    raise exception 'caixa invalido';
  end if;
  if p_contado is not null and p_contado < 0 then
    raise exception 'contagem invalida';
  end if;
  if p_turno is null or jsonb_typeof(p_turno) <> 'object' or coalesce(p_turno->>'id', '') = '' then
    raise exception 'turno invalido';
  end if;
  if v_me is null then
    raise exception 'sem permissao para operar o caixa';
  end if;

  -- Uma pessoa, um turno: trava por (estabelecimento, pessoa) antes da linha do caixa,
  -- para duas aberturas da mesma pessoa em caixas diferentes não passarem juntas.
  perform pg_advisory_xact_lock(hashtextextended('cash_turno:' || v_tenant || ':' || v_me, 0));

  insert into public.cash_turnos (tenant_id, caixa_id) values (v_tenant, p_caixa)
  on conflict (tenant_id, caixa_id) do nothing;

  select * into v_row from public.cash_turnos
   where tenant_id = v_tenant and caixa_id = p_caixa
   for update;

  if v_row.turno is not null and coalesce(v_row.turno->>'status', '') <> 'closed' then
    return public.cash_turno_resp(false, v_row.turno, 'ja_aberto');
  end if;

  -- 02/12 (pedido do dono): com Configurações › Caixa por operador › "Uma pessoa pode abrir vários caixas"
  -- (settings.caixaVariosPorPessoa) ligado, a mesma pessoa abre o Caixa 1, o Caixa 2... ao mesmo tempo.
  -- Desligado (padrão), continua um turno por pessoa. Fechar, passar, sangria e recontagem já são por caixa.
  if not coalesce((select (value->>'caixaVariosPorPessoa')::boolean from public.app_data
                    where tenant_id = v_tenant and key = 'cantina2:settings'), false) then
    select turno into v_outro from public.cash_turnos
     where tenant_id = v_tenant and caixa_id <> p_caixa and turno is not null
       and turno->>'operatorId' = v_me
     limit 1;
    if v_outro is not null then
      return public.cash_turno_resp(false, v_outro, 'outro_turno');
    end if;
  end if;

  select value into v_history from public.app_data
   where tenant_id = v_tenant and key = 'cantina2:cashHistory';
  select count(*) into v_abertos from public.cash_turnos
   where tenant_id = v_tenant and caixa_id <> p_caixa and turno is not null;

  v_nome := coalesce(public.cash_turno_nome(v_tenant, v_me), nullif(p_turno->>'operatorName', ''));
  v_turno := (p_turno - 'pendencia' - 'primeiraAbertura' - 'liberacoes' - 'fechadoNoLugarDe' - 'aberturaSemContagem')
          || jsonb_build_object(
               'caixaId', p_caixa,
               'operatorId', v_me,
               'operatorName', v_nome,
               'openedAt', public.cash_turno_agora(),
               'openingNote', left(coalesce(p_nota, ''), 500),
               'displayId', (case when jsonb_typeof(v_history) = 'array' then jsonb_array_length(v_history) else 0 end) + v_abertos + 1,
               'liberacoes', '[]'::jsonb);

  if p_contado is null then
    -- 26/11 (troca sem contagem): só quando o caixa foi passado sem contagem e a opção continua desligada.
    if not (v_row.sem_contagem and not public.cash_contar_na_troca(v_tenant)) then
      raise exception 'contagem invalida';
    end if;
    v_turno := v_turno || jsonb_build_object('status', 'open', 'openingAmount', coalesce(v_row.ultima_contagem, 0), 'aberturaSemContagem', true);
  elsif v_row.ultima_contagem is null then
    -- Primeira abertura deste caixa: não há contagem anterior para comparar.
    v_turno := v_turno || jsonb_build_object('status', 'open', 'openingAmount', p_contado, 'primeiraAbertura', true);
  else
    v_dif := public.cash_turno_dif(p_contado, v_row.ultima_contagem);
    if v_dif = 0 then
      v_turno := v_turno || jsonb_build_object('status', 'open', 'openingAmount', p_contado);
    else
      v_turno := v_turno || jsonb_build_object(
        'status', 'travado_abertura',
        'openingAmount', null,
        'pendencia', jsonb_build_object(
          'id', gen_random_uuid()::text, 'tipo', 'abertura',
          'contouId', v_me, 'contouNome', v_nome,
          'esperado', v_row.ultima_contagem, 'contado', p_contado, 'diferenca', v_dif,
          'pedidoDono', false, 'at', public.cash_turno_agora()));
    end if;
  end if;

  update public.cash_turnos set turno = v_turno, updated_at = now()
   where tenant_id = v_tenant and caixa_id = p_caixa;

  return public.cash_turno_resp(true, v_turno, null);
end;
$function$;
