-- 05/12/2026 (dono autorizou): cron.job_run_details crescia sem limite (dois jobs por minuto: ~2.900 linhas/dia,
-- 12 MB em 3 semanas). Limpeza diária às 07:20 UTC guardando 7 dias, e uma limpeza agora.
select cron.schedule('cron-limpar-log', '20 7 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);
delete from cron.job_run_details where end_time < now() - interval '7 days';
