-- Remove o Centro de controle do banco (02/12/2026, "pode apagar as tabelas" do dono). A tela, o sinal dos
-- aparelhos, os crons e o coletor da VPS já tinham saído (#445); o monitoramento agora é o Grafana Cloud.
--
-- SEM VOLTA: o histórico (quedas_conexao, incidentes, avisos) se perde. Para recriar a estrutura vazia, rodar de novo
-- 20261129000000, 20261130000000, 20261201000000, 20261202000000 e 20261209000000.
-- Sem CASCADE de propósito: se algo fora do Centro depender daqui, a migration para sem apagar nada.
-- Aparelho na versão antiga continua chamando aparelho_sinal: recebe 404 e segue (o sinal.js ignora o erro).
-- Os segredos controle_segredo e vps_segredo do vault ficam.

begin;
set local lock_timeout = '5s';

drop function if exists public.controle_avaliar();
drop function if exists public.controle_resumo();
drop function if exists public.controle_cliente(text);
drop function if exists public.controle_servidores();
drop function if exists public.controle_achados();
drop function if exists public.controle_texto(text, jsonb, text, boolean, timestamptz);
drop function if exists public.controle_avisos_pegar(integer);
drop function if exists public.controle_limpar();
drop function if exists public.controle_funcionando();
drop function if exists public.controle_agentes(text);
drop function if exists public.controle_ts(text);
drop function if exists public.controle_num(text);
drop function if exists public.controle_limpo(text);
drop function if exists public.controle_int(text, integer, integer);
drop function if exists public.aparelho_sinal(jsonb);
drop function if exists public.vps_sinal(text, jsonb);
drop function if exists public.plataforma_uso_agora();
drop function if exists public.plataforma_uso_foto();
drop function if exists public.eh_operador_plataforma();

drop table if exists public.controle_avisos;
drop table if exists public.controle_incidentes;
drop table if exists public.aparelhos_sinal;
drop table if exists public.quedas_conexao;
drop table if exists public.plataforma_uso_diario;
drop table if exists public.plataforma_limites;
drop table if exists public.plataforma_vps;
drop table if exists public.plataforma_operadores;

notify pgrst, 'reload schema';
commit;
