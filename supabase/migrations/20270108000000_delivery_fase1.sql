-- Delivery fase 1, etapa 1 (15/12/2026): tabelas da fila de pedidos dos apps (iFood, 99Food, Keeta, Rappi).
-- Design: docs/superpowers/specs/2026-12-15-delivery-fase1-design.md. O front só LÊ (policies abaixo);
-- quem grava é a Edge Function "delivery" (service role, etapa 2) ou RPC própria (etapa 3).

create table if not exists public.delivery_config (
  tenant_id    text primary key references public.tenant_owners(tenant_id) on delete cascade,
  aceite       text not null default 'auto' check (aceite in ('auto', 'manual')),
  -- rede de segurança do aceite manual, em segundos: 0 = desligada, senão de 60 a 240 (padrão 3 min)
  rede_seg     int  not null default 180 check (rede_seg = 0 or rede_seg between 60 and 240),
  impressora   text check (length(impressora) <= 120),
  vias         int  not null default 1 check (vias between 1 and 3),
  som          boolean not null default true,
  sem_vinculo  text not null default 'aceitar' check (sem_vinculo in ('aceitar', 'segurar')),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.delivery_lojas (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    text not null references public.tenant_owners(tenant_id) on delete cascade,
  plataforma   text not null check (plataforma in ('ifood', '99food', 'keeta', 'rappi')),
  merchant_id  text not null check (length(merchant_id) between 1 and 120),
  nome         text check (length(nome) <= 120),
  ligado       boolean not null default true,
  ambiente     text not null default 'producao' check (ambiente in ('producao', 'teste')),
  conectado_em timestamptz not null default now(),
  unique (plataforma, merchant_id)
);
create index if not exists idx_delivery_lojas_tenant on public.delivery_lojas (tenant_id);

create table if not exists public.delivery_pedidos (
  id                uuid primary key default gen_random_uuid(),
  tenant_id         text not null references public.tenant_owners(tenant_id) on delete cascade,
  plataforma        text not null check (plataforma in ('ifood', '99food', 'keeta', 'rappi')),
  ext_id            text not null check (length(ext_id) between 1 and 120),
  codigo_curto      text check (length(codigo_curto) <= 40),
  status            text not null default 'novo'
                    check (status in ('novo', 'aceito', 'preparo', 'pronto', 'saiu', 'concluido', 'recusado', 'cancelado')),
  cancel_pedido_ate timestamptz,          -- cliente pediu cancelamento: prazo da plataforma para responder
  cliente           jsonb not null default '{}'::jsonb,
  endereco          jsonb,
  entrega_por       text not null default 'plataforma' check (entrega_por in ('plataforma', 'loja')),
  pagamento         jsonb not null default '{}'::jsonb,
  itens             jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array'),
  total             numeric(10,2) not null default 0 check (total >= 0),
  taxa_entrega      numeric(10,2) not null default 0 check (taxa_entrega >= 0),
  desconto          numeric(10,2) not null default 0 check (desconto >= 0),
  obs               text check (length(obs) <= 500),
  prazo_aceite      timestamptz,
  aceito_em         timestamptz,
  aceito_por        text check (length(aceito_por) <= 120),
  pronto_em         timestamptz,          -- tempo de preparo (números do dia) e bloco de tempo do grupo Pronto
  saiu_em           timestamptz,
  sale_id           text,
  order_number      int,
  bruto             jsonb,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  unique (plataforma, ext_id)
);
create index if not exists idx_delivery_pedidos_dia on public.delivery_pedidos (tenant_id, criado_em desc);
create index if not exists idx_delivery_pedidos_abertos on public.delivery_pedidos (tenant_id, criado_em)
  where status in ('novo', 'aceito', 'preparo', 'pronto', 'saiu');

create table if not exists public.delivery_eventos (
  id           bigint generated always as identity primary key,
  plataforma   text not null check (plataforma in ('ifood', '99food', 'keeta', 'rappi')),
  evento_id    text not null,
  tenant_id    text references public.tenant_owners(tenant_id) on delete cascade,
  tipo         text,
  recebido_em  timestamptz not null default now(),
  processado   boolean not null default false,
  unique (plataforma, evento_id)
);

create table if not exists public.delivery_vinculos (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    text not null references public.tenant_owners(tenant_id) on delete cascade,
  plataforma   text not null check (plataforma in ('ifood', '99food', 'keeta', 'rappi')),
  ext_codigo   text not null check (length(ext_codigo) between 1 and 120),
  product_id   text not null,
  criado_em    timestamptz not null default now(),
  unique (tenant_id, plataforma, ext_codigo)
);

alter table public.delivery_config   enable row level security;
alter table public.delivery_lojas    enable row level security;
alter table public.delivery_pedidos  enable row level security;
alter table public.delivery_eventos  enable row level security;
alter table public.delivery_vinculos enable row level security;
revoke all on public.delivery_config, public.delivery_lojas, public.delivery_pedidos,
              public.delivery_eventos, public.delivery_vinculos from public, anon, authenticated;
grant select on public.delivery_config, public.delivery_lojas, public.delivery_pedidos,
                public.delivery_vinculos to authenticated;

-- Leitura por estabelecimento e papel, na forma de print_jobs_select_por_papel. A fila também é da cozinha.
drop policy if exists delivery_config_select on public.delivery_config;
create policy delivery_config_select on public.delivery_config for select to authenticated
  using (tenant_id = (select public.current_tenant_id())
         and (select public.current_staff_role()) in ('owner','admin','caixa'));
drop policy if exists delivery_lojas_select on public.delivery_lojas;
create policy delivery_lojas_select on public.delivery_lojas for select to authenticated
  using (tenant_id = (select public.current_tenant_id())
         and (select public.current_staff_role()) in ('owner','admin','caixa','cozinha'));
drop policy if exists delivery_pedidos_select on public.delivery_pedidos;
create policy delivery_pedidos_select on public.delivery_pedidos for select to authenticated
  using (tenant_id = (select public.current_tenant_id())
         and (select public.current_staff_role()) in ('owner','admin','caixa','cozinha'));
drop policy if exists delivery_vinculos_select on public.delivery_vinculos;
create policy delivery_vinculos_select on public.delivery_vinculos for select to authenticated
  using (tenant_id = (select public.current_tenant_id())
         and (select public.current_staff_role()) in ('owner','admin','caixa'));
-- delivery_eventos: sem policy = ninguém do front lê (só service role).
