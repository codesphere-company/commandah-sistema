-- =====================================================================
-- 20261217020000_recebimentos_cron.sql — t-rec, etapa 1 (03/12/2026)
-- Verificação das cobranças pendentes (regra 4 do desenho: aviso, consulta com a tela aberta e verificação no
-- servidor). A cada minuto o banco chama a Edge Function cobranca com { "acao": "verificar" } e o cabeçalho
-- x-segredo. A função consulta no fornecedor as cobranças abertas há mais de 20 s (cobranca_pendentes) e
-- expira as vencidas. Sem cobrança aberta, o agendamento nem chama a função (nada de gasto à toa).
--
-- O segredo fica no Vault (nome cobranca_segredo) e tem de ser o MESMO do secret COBRANCA_SEGREDO da função.
-- Sem o segredo no Vault, o cabeçalho vai vazio e a função responde 401 (nada roda).
-- Passos na publicação (só com o "sim" do dono):
--   1. segredo novo: openssl rand -hex 32
--   2. npx supabase secrets set COBRANCA_SEGREDO=<segredo> --project-ref ezfoymdesmarpunmixbs
--   3. select vault.create_secret('<segredo>', 'cobranca_segredo', 'Segredo do cron da função cobranca');
--   4. deploy da função com --no-verify-jwt (o cron e os avisos dos fornecedores não mandam JWT).
--   NUNCA criar o secret COBRANCA_SIMULADO em produção.
--
-- Banco local (bancada) não tem pg_cron/pg_net: só avisa, como a 20261128010000_notas_entrada_cron.
-- ROLLBACK (manual):
--   select cron.unschedule('cobranca-verificar');
--   delete from vault.secrets where name = 'cobranca_segredo';
-- =====================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_cron with schema pg_catalog;
    create extension if not exists pg_net with schema extensions;
    -- cron.schedule com o mesmo nome troca o agendamento (rodar de novo não duplica).
    execute $q$select cron.schedule('cobranca-verificar', '* * * * *', $cmd$
      select net.http_post(
        url := 'https://ezfoymdesmarpunmixbs.supabase.co/functions/v1/cobranca',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-segredo', coalesce((select decrypted_secret from vault.decrypted_secrets where name = 'cobranca_segredo'), '')),
        body := '{"acao":"verificar"}'::jsonb,
        timeout_milliseconds := 50000)
      where exists (select 1 from public.cobrancas where situacao in ('criada','aguardando','desconhecida'))
    $cmd$)$q$;
  else
    raise notice 'pg_cron/pg_net indisponivel: verificacao das cobrancas nao agendada (banco local)';
  end if;
end
$$;
