-- 05/12/2026 (dono): limpezas do banco às 07:00 de Brasília (10:00 UTC), escalonadas de 10 em 10 minutos.
select cron.alter_job(jobid, schedule := v.s)
from cron.job j join (values
  ('lgpd-expurgo-diario','0 10 * * *'),
  ('cron-limpar-log','10 10 * * *'),
  ('whatsapp-limpar-antigas','20 10 * * *'),
  ('whatsapp-limpar-envios','30 10 * * *'),
  ('cardapio-limpar-antigos','40 10 * * *')
) v(n,s) on v.n = j.jobname;
