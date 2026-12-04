-- 04/12/2026 — auditoria de desempenho do banco (docs/auditorias/2026-12-04-desempenho-banco.md).
-- Medido em produção (pg_stat_statements desde 02/12 00:46, ~2,5 dias). Cinco mudanças, todas pequenas:
--
-- 1. app_data sai da publicação do tempo real (supabase_realtime). Nenhum aparelho assina app_data (só
--    cardapio_pedidos tem canal, em operacao/cardapio-pedidos.js), mas cada gravação do catálogo (~1 MB),
--    do estoque (~600 KB) etc. era decodificada pelo realtime.list_changes, a consulta que mais gasta tempo
--    no banco (59% do tempo total: 1.870 s em 371 mil chamadas, ~1.570 blocos lidos por chamada).
--    cardapio_pedidos continua na publicação (o aviso do cardápio digital segue igual).
--
-- 2. members_saldos(): versão leve de members_list(p_so_com_saldo := true) para o polling de 30 s
--    (MembersStore.refreshDebts, core/dados-socios.js), que só usa id, debt e debt_release. A lista com saldo
--    devolvia o cadastro inteiro (~228 KB de JSON a cada 30 s em cada aparelho; 21,5 mil chamadas em 2,5 dias);
--    a leve devolve ~17 KB. Mesma regra de papel de members_list (owner, admin, caixa, garcom). O site novo
--    chama members_saldos e, se ela ainda não existir, volta para members_list (pode publicar em qualquer ordem).
--
-- 3. members_list(): no caminho do garçom sem caixa, o registro reduzido era montado com
--    jsonb_each(to_jsonb(m)) + jsonb_object_agg (38 chaves por sócio para ficar com 13). Agora é
--    jsonb_build_object direto com as mesmas 13 colunas: mesma saída (conferido com EXCEPT ALL em produção,
--    0 diferenças) em 34 ms em vez de 93 ms para 1.613 sócios. Coluna nova continua vindo nula para o garçom.
--
-- 4. Índices repetidos: idx_app_data_tenant_key é igual à restrição única app_data_tenant_id_key_key
--    (tenant_id, key); idx_orders_tenant (tenant_id) é prefixo de idx_orders_tenant_updated,
--    idx_orders_tenant_created e idx_orders_status. O planejador passa a usar os outros; cada gravação
--    mantém um índice a menos.
--    Sem CONCURRENTLY de propósito: o caminho de aplicar migration deste projeto (db query -f) manda o arquivo
--    inteiro numa transação implícita, e DROP/CREATE INDEX CONCURRENTLY não roda dentro de transação. As tabelas
--    são pequenas (app_data 72 kB de linhas fora o TOAST, orders 600 kB): a trava dura milissegundos.
--
-- 5. RLS: payment_checks e sale_close_receipts chamavam current_tenant_id() (e is_admin_like()) uma vez POR
--    LINHA. Com "(select ...)" o Postgres avalia uma vez por consulta (initPlan), como nas outras tabelas.
--    Regras iguais.
--
-- Desfazer (se precisar):
--   alter publication supabase_realtime add table public.app_data;
--   drop function if exists public.members_saldos();
--   create index if not exists idx_app_data_tenant_key on public.app_data (tenant_id, key);
--   create index if not exists idx_orders_tenant on public.orders (tenant_id);
--   members_list e as políticas: reaplicar 20261212000000_socios_lista_rapida.sql e os trechos das
--   migrations 20260831020000 / 20261111000000.

-- 1. Tempo real -----------------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication_tables
              where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'app_data') then
    alter publication supabase_realtime drop table public.app_data;
  end if;
end
$$;

-- 2. Saldos leves para o polling --------------------------------------------------------------------------
create or replace function public.members_saldos()
returns table (id text, debt numeric, debt_release jsonb)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin', 'caixa', 'garcom') then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  return query
    select m.id, m.debt, m.debt_release
      from public.members m
     where m.tenant_id = v_tenant
       and (m.debt <> 0 or m.debt_release is not null)
     order by m.id;
end;
$function$;

revoke all on function public.members_saldos() from public, anon;
grant execute on function public.members_saldos() to authenticated;

-- 3. members_list mais leve no caminho do garçom ----------------------------------------------------------
create or replace function public.members_list(p_id text default null, p_so_com_saldo boolean default false)
returns setof public.members
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_tenant text := public.current_tenant_id();
  v_papel text := public.current_staff_role();
  v_inteiro boolean;
begin
  if v_tenant is null or v_papel is null or v_papel not in ('owner', 'admin', 'caixa', 'garcom') then
    raise exception 'sem permissao' using errcode = '42501';
  end if;
  v_inteiro := public.lgpd_le_cadastro_inteiro();
  if v_inteiro then
    return query
      select m.* from public.members m
       where m.tenant_id = v_tenant
         and (p_id is null or m.id = p_id)
         and (not p_so_com_saldo or m.debt <> 0 or m.debt_release is not null)
       order by m.id;
  else
    return query
      select r.*
        from public.members m
        cross join lateral jsonb_populate_record(null::public.members,
               jsonb_build_object('id', m.id, 'tenant_id', m.tenant_id, 'name', m.name, 'code', m.code,
                                  'kind', m.kind, 'debt', m.debt, 'credit_limit', m.credit_limit,
                                  'active', m.active, 'archived', m.archived, 'debt_release', m.debt_release,
                                  'anonymized_at', m.anonymized_at, 'created_at', m.created_at,
                                  'updated_at', m.updated_at,
                                  'tags', '[]'::jsonb, 'points_history', '[]'::jsonb, 'points', 0,
                                  'marketing_opt_in', false)) r
       where m.tenant_id = v_tenant
         and (p_id is null or m.id = p_id)
         and (not p_so_com_saldo or m.debt <> 0 or m.debt_release is not null)
       order by m.id;
  end if;
end;
$function$;

-- 4. Índices repetidos ------------------------------------------------------------------------------------
drop index if exists public.idx_app_data_tenant_key;
drop index if exists public.idx_orders_tenant;

-- 5. RLS avaliada uma vez por consulta --------------------------------------------------------------------
alter policy payment_checks_select on public.payment_checks
  using (tenant_id = (select public.current_tenant_id()) and (select public.is_admin_like()));

alter policy tenant_isolated_sale_close_receipts on public.sale_close_receipts
  using (tenant_id = (select public.current_tenant_id()))
  with check (tenant_id = (select public.current_tenant_id()));
