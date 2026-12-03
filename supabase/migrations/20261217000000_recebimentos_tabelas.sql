-- =====================================================================
-- 20261217000000_recebimentos_tabelas.sql — t-rec, etapa 1 (03/12/2026)
-- Recebimentos integrados sem depender do fornecedor (desenho aprovado em 03/12:
-- docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md).
--
-- Cada estabelecimento cadastra os próprios fornecedores (TEF house, Pix do banco, link de cartão)
-- em pagamento_conectores, escolhe qual atende cada uso (pagamento_usos) e liga cada maquininha
-- cadastrada ao código do terminal (pagamento_terminais). Cada cobrança e o que aconteceu com ela
-- ficam em cobrancas e cobranca_eventos.
--
-- Só o servidor grava (Edge Function "cobranca" com service_role e as funções da migration
-- 20261217010000). O site lê pelo RLS, só o próprio estabelecimento. Segredos dos fornecedores
-- ficam no Vault (segredos_id); nenhuma coluna daqui guarda senha nem número de cartão.
-- Valores em centavos.
--
-- ROLLBACK:
--   drop table if exists public.cobranca_eventos, public.cobrancas, public.pagamento_terminais,
--     public.pagamento_usos, public.pagamento_conectores;
-- =====================================================================

create table if not exists public.pagamento_conectores (
  id              uuid        primary key default gen_random_uuid(),
  tenant_id       text        not null references public.tenant_owners (tenant_id) on delete cascade,
  fornecedor      text        not null check (fornecedor ~ '^[a-z0-9_]{2,40}$'),
  apelido         text        not null check (length(btrim(apelido)) between 1 and 60),
  capacidades     text[]      not null check (cardinality(capacidades) > 0 and capacidades <@ array['pix','link_cartao','maquininha']),
  ambiente        text        not null check (ambiente in ('teste','producao')),
  situacao        text        not null default 'ativo' check (situacao in ('ativo','pausado')),
  dados_publicos  jsonb       not null default '{}'::jsonb,
  segredos_id     uuid,
  segredos_em     timestamptz,
  criado_em       timestamptz not null default now(),
  criado_por      text
);
create index if not exists pagamento_conectores_tenant on public.pagamento_conectores (tenant_id);

create table if not exists public.pagamento_usos (
  tenant_id    text not null references public.tenant_owners (tenant_id) on delete cascade,
  uso          text not null check (uso in ('pix','link_cartao','maquininha')),
  conector_id  uuid not null references public.pagamento_conectores (id) on delete cascade,
  primary key (tenant_id, uso)
);

create table if not exists public.pagamento_terminais (
  id             uuid primary key default gen_random_uuid(),
  tenant_id      text not null references public.tenant_owners (tenant_id) on delete cascade,
  maquininha_id  text not null,
  conector_id    uuid not null references public.pagamento_conectores (id) on delete cascade,
  codigo         text not null check (length(btrim(codigo)) between 1 and 80),
  unique (tenant_id, maquininha_id),
  unique (conector_id, codigo)
);

create table if not exists public.cobrancas (
  id                   uuid        primary key default gen_random_uuid(),
  tenant_id            text        not null references public.tenant_owners (tenant_id) on delete cascade,
  origem               text        not null check (origem in ('fiado','venda','cardapio')),
  origem_id            text        not null,
  valor_centavos       integer     not null check (valor_centavos > 0),
  capacidade           text        check (capacidade in ('pix','link_cartao','maquininha')),
  conector_id          uuid        references public.pagamento_conectores (id) on delete set null, -- conector removido: o histórico fica
  terminal_id          uuid        references public.pagamento_terminais (id) on delete set null,
  situacao             text        not null default 'criada'
                       check (situacao in ('criada','aguardando','paga','recusada','cancelada','expirada','devolvida','desconhecida')),
  chave                text        not null unique,
  referencia           text,
  token_publico        text        unique,
  expira_em            timestamptz,
  pago_em              timestamptz,
  valor_pago_centavos  integer,
  dados_autorizacao    jsonb       not null default '{}'::jsonb,
  conferir             text        check (conferir in ('valor_diferente','pago_apos_encerrar','encerrada_a_mao','devolvida')),
  conferido_em         timestamptz,
  conferido_por        text,
  criada_em            timestamptz not null default now(),
  criada_por           text,
  atualizada_em        timestamptz not null default now(),
  unique (conector_id, referencia)
);
create index if not exists cobrancas_tenant_data on public.cobrancas (tenant_id, criada_em desc);
create index if not exists cobrancas_abertas on public.cobrancas (situacao) where situacao in ('criada','aguardando','desconhecida');
create index if not exists cobrancas_conferir on public.cobrancas (tenant_id) where conferir is not null and conferido_em is null;
create index if not exists cobrancas_origem on public.cobrancas (tenant_id, origem, origem_id);

create table if not exists public.cobranca_eventos (
  id           bigint      generated always as identity primary key,
  tenant_id    text        not null references public.tenant_owners (tenant_id) on delete cascade,
  cobranca_id  uuid        not null references public.cobrancas (id) on delete cascade,
  tipo         text        not null check (tipo in ('criar','aviso','consulta','mudanca','cancelar','devolver','encerrar','erro')),
  situacao     text,
  detalhe      jsonb       not null default '{}'::jsonb,
  em           timestamptz not null default now()
);
create index if not exists cobranca_eventos_cobranca on public.cobranca_eventos (cobranca_id, em);

-- RLS: o site só lê, e só o próprio estabelecimento. Nenhuma policy de escrita.
do $$
declare t text;
begin
  foreach t in array array['pagamento_conectores','pagamento_usos','pagamento_terminais','cobrancas','cobranca_eventos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('create policy %I on public.%I for select to authenticated using (tenant_id = (select public.current_tenant_id()))', t || '_ler', t);
  end loop;
end
$$;
