-- 08/12/2026 (dono autorizou, item "limpeza do log" do plano de 05/12): cron.job_run_details guardava 7 dias e tinha
-- 14 mil linhas (15 MB, maior tabela do banco) por causa dos dois jobs de cobrança que rodam a cada minuto.
-- Passa a guardar 2 dias, no mesmo horário das limpezas (10:10 UTC = 07:10 de Brasília), e limpa uma vez agora.
-- Desfazer: rodar de novo a 20261225000000 com o horário '10 10 * * *'.
select cron.schedule('cron-limpar-log', '10 10 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
delete from cron.job_run_details where end_time < now() - interval '2 days';
