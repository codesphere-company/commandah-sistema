-- 11/12/2026 (dono, tela Erros do Sistema visual A): avisos do topo ("Aviso apareceu/sumiu", source 'aviso do topo')
-- eram 99% de client_errors (848 de 855 numa semana). Avisos com mais de 30 dias saem sozinhos, às 07:20 de Brasília
-- (10:20 UTC, junto das outras limpezas). Erros de verdade ficam. Desfazer: select cron.unschedule('limpar-avisos-tela');
select cron.schedule('limpar-avisos-tela', '20 10 * * *',
  $$delete from public.client_errors where source = 'aviso do topo' and at < now() - interval '30 days'$$);
delete from public.client_errors where source = 'aviso do topo' and at < now() - interval '30 days';
