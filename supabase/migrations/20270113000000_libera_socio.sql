-- =====================================================================
-- 16/12/2026 (pedido do dono): "Pode liberar sócio bloqueado" por colaborador.
-- Até aqui só administrador liberava o sócio (cota) bloqueado por pendência de fiado
-- (staff-auth release_debt, OP-14). O dono quer que alguns garçons, marcados um a um
-- no cadastro, também possam liberar, digitando o próprio PIN.
-- A marcação mora em tenant_staff (que nenhum papel da API lê ou grava direto, só a
-- Edge Function staff-auth), para o navegador não conseguir se dar esse poder.
-- Só vale para o perfil Garçom; trocar o perfil desmarca (staff-auth set_role e reset_pin).
-- Todos começam desmarcados (decisão do dono, 16/12).
-- =====================================================================
set lock_timeout = '5s';

alter table public.tenant_staff add column if not exists libera_socio boolean not null default false;

comment on column public.tenant_staff.libera_socio is
  'Pode liberar sócio bloqueado por pendência (staff-auth release_debt) com o próprio PIN. Administrador sempre pode.';
