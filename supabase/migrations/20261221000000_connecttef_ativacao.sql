-- =====================================================================
-- 03/12/2026 (t-ctef-ativar): ativação da maquininha da ConnectTEF por QR Code ("Vincular PDV" na maquininha).
-- O administrador pede o QR em Configurações › Recebimentos; a função "cobranca" guarda aqui a referência
-- (UUID gerado por nós) com o estabelecimento, o recebimento e a maquininha cadastrada. Quando a maquininha lê
-- o QR, a ConnectTEF manda o aviso smartpos.identificado com essa referência e o smartposId; a função liga a
-- maquininha ao código (pagamento_terminais) e marca a ativação como concluída.
-- Só o servidor lê e grava (service_role). Nada aqui é segredo.
--
-- ROLLBACK:
--   drop table if exists public.pagamento_ativacoes;
-- =====================================================================

create table if not exists public.pagamento_ativacoes (
  referencia     uuid        primary key,
  tenant_id      text        not null references public.tenant_owners (tenant_id) on delete cascade,
  conector_id    uuid        not null references public.pagamento_conectores (id) on delete cascade,
  maquininha_id  text        not null check (length(btrim(maquininha_id)) between 1 and 80),
  criada_em      timestamptz not null default now(),
  expira_em      timestamptz not null,
  codigo         text        check (codigo is null or length(btrim(codigo)) between 1 and 80),
  motivo         text        check (motivo is null or length(motivo) <= 200),
  concluida_em   timestamptz
);
create index if not exists pagamento_ativacoes_tenant on public.pagamento_ativacoes (tenant_id, criada_em desc);

alter table public.pagamento_ativacoes enable row level security;
revoke all on public.pagamento_ativacoes from public, anon, authenticated;
grant select, insert, update, delete on public.pagamento_ativacoes to service_role;
