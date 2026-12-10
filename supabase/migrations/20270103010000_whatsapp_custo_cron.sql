-- =====================================================================
-- 20270103010000_whatsapp_custo_cron.sql — t-wameta, tarefa 5 (09/12/2026)
-- 1) whatsapp_custo_detalhe: gasto do mês por modelo e por dia (tela de custo do dono/administrador).
-- 2) Agendamento diário da conferência do custo: todo dia às 09:10 UTC (06:10 em Brasília; o pg_cron roda em UTC)
--    o banco chama a Edge Function whatsapp com { "action": "custo_conferir" } e o cabeçalho x-segredo. A função busca na Meta o
--    custo de ontem (dia de Brasília) de cada estabelecimento no motor Meta e grava whatsapp_custo_dia.valor_real, que passa a
--    valer no lugar da soma estimada daquele dia (whatsapp_custo_mes).
--
-- O segredo é o MESMO do cron das cobranças: Vault cobranca_segredo = secret COBRANCA_SEGREDO da função (já existem desde
-- 20261217020000_recebimentos_cron). Sem o segredo no Vault, o cabeçalho vai vazio e a função responde 401 (nada roda).
-- A função whatsapp precisa estar publicada com --no-verify-jwt (já está: o cron das cobranças a chama assim).
--
-- Banco local (bancada) não tem pg_cron/pg_net: só avisa, como a 20261128010000_notas_entrada_cron.
-- ROLLBACK (manual):
--   select cron.unschedule('whatsapp-custo-conferir');
--   drop function if exists public.whatsapp_custo_detalhe(text);
-- =====================================================================
create or replace function public.whatsapp_custo_detalhe(p_tenant text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_tz  constant text := 'America/Sao_Paulo';
  v_ini date := date_trunc('month', now() at time zone v_tz)::date;
  v_fim date := (date_trunc('month', now() at time zone v_tz) + interval '1 month')::date;
  v_modelo jsonb;
  v_dia    jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('modelo', x.modelo, 'qtd', x.qtd, 'gasto', x.gasto) order by x.gasto desc, x.modelo), '[]'::jsonb)
    into v_modelo
    from (select c.modelo, count(*)::int qtd, coalesce(sum(c.preco), 0) gasto
            from public.whatsapp_cobrancas_meta c
           where c.tenant_id = p_tenant
             and (c.criada_em at time zone v_tz)::date >= v_ini and (c.criada_em at time zone v_tz)::date < v_fim
           group by c.modelo) x;

  -- Por dia: o valor real da Meta, quando já conferido, vale no lugar do estimado.
  select coalesce(jsonb_agg(jsonb_build_object('dia', d.dia, 'estimado', d.estimado, 'real', d.real,
                                               'gasto', coalesce(d.real, d.estimado)) order by d.dia), '[]'::jsonb)
    into v_dia
    from (select coalesce(e.dia, r.dia) dia, coalesce(e.estimado, 0) estimado, r.valor_real real
            from (select (c.criada_em at time zone v_tz)::date dia, sum(c.preco) estimado
                    from public.whatsapp_cobrancas_meta c
                   where c.tenant_id = p_tenant
                     and (c.criada_em at time zone v_tz)::date >= v_ini and (c.criada_em at time zone v_tz)::date < v_fim
                   group by 1) e
            full join (select cd.dia, cd.valor_real from public.whatsapp_custo_dia cd
                        where cd.tenant_id = p_tenant and cd.dia >= v_ini and cd.dia < v_fim and cd.valor_real is not null) r on r.dia = e.dia) d;

  return jsonb_build_object('por_modelo', v_modelo, 'por_dia', v_dia);
end;
$$;

revoke all on function public.whatsapp_custo_detalhe(text) from public, anon, authenticated;
grant execute on function public.whatsapp_custo_detalhe(text) to service_role;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    -- cron.schedule com o mesmo nome troca o agendamento (rodar de novo não duplica).
    execute $q$select cron.schedule('whatsapp-custo-conferir', '10 9 * * *', $cmd$
      select net.http_post(
        url := 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/whatsapp',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-segredo', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cobranca_segredo'), '')),
        body := '{"action":"custo_conferir"}'::jsonb,
        timeout_milliseconds := 120000)
    $cmd$)$q$;
  else
    raise notice 'pg_cron/pg_net indisponivel: conferencia diaria do custo do WhatsApp nao agendada (banco local)';
  end if;
end
$$;
