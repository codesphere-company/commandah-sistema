# Auditoria de desempenho do banco — 04/12/2026

Escopo: consultas, índices, RLS, RPCs e polling do Commandah no Supabase `ezfoymdesmarpunmixbs` (plano Pro, servidor Small).
Método: **só leitura** em produção (`pg_stat_statements`, `pg_stat_user_tables`, `pg_stat_user_indexes`, `pg_policies`, `pg_proc`, `EXPLAIN ANALYZE` de SELECT). Nada foi gravado.
Janela medida: `pg_stat_statements` desde **02/12 00:46 UTC** (~2,5 dias, clube em produção). Total: 3.160 s de execução em 2,13 milhões de chamadas.

> Tamanhos abaixo são de JSON **sem compressão**. O egress real cobrado é menor quando a resposta vai com gzip, mas a proporção entre as opções vale igual.

## Resumo

O banco em si está folgado: tabelas pequenas (a maior de dados vivos é `app_data`, 14 MB, quase tudo backup), as consultas de polling usam índice e custam menos de 2 ms. O gasto está em três lugares:

1. **Tempo real (realtime.list_changes)**: 59% de todo o tempo de execução do banco.
2. **Polling que baixa blobs inteiros a cada 30 s** em cada aparelho (saldos dos sócios e lançamentos do caixa): ~2,7 GB/dia de JSON.
3. **Abertura do sistema** (`loadAll`) baixa tudo, inclusive **todas as vendas** desde o corte de 01/12, que crescem ~1 MB por dia.

## Top achados (com ganho estimado)

| # | Achado | Onde | Custo hoje | Proposta | Ganho estimado | Situação |
|---|---|---|---|---|---|---|
| 1 | `realtime.list_changes` é a consulta mais cara do banco: 371 mil chamadas, 5 ms e ~1.570 blocos cada, **1.870 s (59% do total)**. A publicação `supabase_realtime` tem `app_data` (desde o baseline) e `cardapio_pedidos`. Ninguém assina `app_data`; cada gravação de catálogo (~1 MB), estoque (~600 KB) e caixa passa pela decodificação do tempo real. | publicação `supabase_realtime`; único canal: `operacao/cardapio-pedidos.js:58` | CPU do banco | Tirar `app_data` da publicação (migration). | Menos trabalho por chamada de `list_changes` (não some: o canal do cardápio continua). Medir de novo em 2–3 dias. Para zerar: trocar o aviso do cardápio por polling (ver Propostas). | **No PR** (migration, precisa do "sim") |
| 2 | `members_list(p_so_com_saldo:=true)` a cada 30 s em cada aparelho (`MembersStore.refreshDebts`) devolve o **cadastro inteiro** de 281 sócios: ~228 KB por chamada, 21,5 mil chamadas, 12 ms cada (262 s). O código só usa `id`, `debt`, `debt_release`. | `core/dados-socios.js` (refreshDebts) ← `core/estabelecimento.js:149` | ~2,0 GB/dia de JSON | RPC nova `members_saldos()` (3 colunas, ~17 KB). Front chama a nova e, se ela não existir, volta para a antiga. | **~93% menos** (≈2,0 → 0,15 GB/dia); menos CPU de montar JSON | **No PR** (front seguro sozinho; ganho só depois da migration) |
| 3 | `cantina2:cashMovements` (~85 KB) é baixado inteiro a cada 30 s (5 s com caixa travado) por `refreshCashState`: ~22,4 mil chamadas `select value ... key=$2`. A versão da linha mal muda (213 gravações na vida). | `core/caixa-multiaparelho.js` (refreshCashState) | ~0,76 GB/dia de JSON | Perguntar antes só `version` (já existe, trigger `trg_app_data_bump_version`); baixar o valor só quando ela mudou. | **~99% menos** nesse ponto (≈0,76 GB → poucos MB/dia) | **No PR** (só front, vale na hora do merge) |
| 4 | Catálogo `cantina2:products` = **1,09 MB**, dos quais **526 KB são fotos em base64** (`image`). Cada gravação do catálogo (versão 1.130; ~290 gravações grandes em 2,5 dias) faz todo aparelho rebaixar o blob inteiro: 1.355 leituras (13,8 ms, 187 blocos cada). | `core/caixa-multiaparelho.js` (atualizarCatalogoSeMudou / lerProdutosDoServidor), `core/dados.js` | ~0,6 GB/dia + abertura | (a) reduzir/remover as fotos antigas do blob (pendência já anotada no HANDOFF, escrita em produção); (b) médio prazo: fotos fora do blob (Storage ou tabela, baixadas uma a uma como no cardápio público). | (a) **~50%** do tráfego do catálogo; (b) ~50% + abertura mais leve | Só proposta (escrita em produção / mudança média) |
| 5 | **Abertura (`loadAll`) baixa tudo**: ~170 aberturas/dia. Por abertura: sócios inteiros 1,3 MB (2 páginas), extrato de fiado 300 KB, catálogo 1,09 MB, `stockMovements` 600 KB (histórico que só cresce), **vendas 2,5 MB (todas desde 01/12, ~2,5 KB por venda, ~300 vendas/dia)**. | `core/dados.js` (carregarDados), `SalesStore.load` em `core/caixa-multiaparelho.js:101` | ~1 GB/dia e **cresce ~170 MB/dia a cada dia** de vendas | Carregar só vendas abertas + últimos N dias; relatórios buscam o período pedido por RPC. `stockMovements` paginado/por período. | Evita crescimento linear: em 30 dias a abertura passaria de ~20 MB | Só proposta (mudança grande, precisa decisão do dono) |
| 6 | `members_list()` no caminho do garçom sem caixa monta o registro com `jsonb_each(to_jsonb(m)) + jsonb_object_agg` (38 chaves por sócio para ficar com 13): 93 ms; média da RPC 190 ms em 842 chamadas (160 s). | função `members_list` | CPU | `jsonb_build_object` direto com as mesmas 13 colunas. Conferido em produção: **0 diferenças** (EXCEPT ALL). | 93 → **34 ms** (‑63%) | **No PR** (migration) |
| 7 | Índices repetidos: `idx_app_data_tenant_key` = restrição única `app_data_tenant_id_key_key`; `idx_orders_tenant (tenant_id)` é prefixo de 3 outros índices de `orders`. | — | escrita extra em cada gravação | `DROP INDEX` dos dois. | Pequeno (tabelas pequenas), menos trabalho por gravação de catálogo/pedido | **No PR** (migration) |
| 8 | RLS por linha: `payment_checks_select` e `tenant_isolated_sale_close_receipts` chamam `current_tenant_id()` sem `(select ...)`, uma vez por linha. Todas as outras políticas já usam a forma certa. | políticas | pequeno hoje | `ALTER POLICY` com `(select ...)`. Regra igual. | Pequeno; evita piorar com o volume | **No PR** (migration) |

## pg_stat_statements — as que mais gastam (desde 02/12)

| Tempo total | Chamadas | Média | Consulta | Quem chama |
|---|---|---|---|---|
| 1.870 s | 371.046 | 5,0 ms | `realtime.list_changes` | servidor Realtime do Supabase (publicação com `app_data` e `cardapio_pedidos`) |
| 262 s | 21.543 | 12,2 ms | `members_list(p_so_com_saldo)` | `MembersStore.refreshDebts` (30 s) |
| 160 s | 842 | 190 ms | `members_list()` | `MembersStore.load` na abertura (2 páginas de 1.000) |
| 134 s | 89.785 | 1,5 ms | `sales` delta `updated_at > $2` | `SalesStore.changes` (6 s, `startApp`) — usa `idx_sales_tenant_updated` |
| 118 s | 87.782 | 1,3 ms | `orders` delta `updated_at > $2` | `OrdersStore.changes` (6 s) — usa `idx_orders_tenant_updated` |
| 98 s | 21.567 | 4,5 ms | `cash_turnos_ler()` | `lerTurnosDoServidor` (polling do caixa por operador) |
| 64 s | 257.498 | 0,25 ms | `print_agent_fetch_pending` | agente de impressão (~1/s por PC) |
| 55 s | 22.409 | 2,5 ms | `app_data select value key=$2` | `refreshCashState` → `cashMovements` (30 s) |
| 44 s | 23.709 | 1,9 ms | `app_data select version key=$2` | `atualizarCatalogoSeMudou` (30 s) |
| 26 s | 501 | 51 ms | `sales` inteiro por `seq` | `SalesStore.load` (abertura) |
| 23 s | 434 | 52 ms | `app_data key = ANY($2)` | `storageApi.getMany` (abertura) |
| 21 s | 35.407 | 0,6 ms | `whatsapp_conversas nao_lidas > 0` | `waTickAvisos` (10 s) |
| 20 s | 11.191 | 1,8 ms | `print_agent_status()` | `checkPrintAgentStatus` (60 s) |
| 19 s | 1.355 | 13,8 ms | `app_data select value, version` (catálogo) | `lerProdutosDoServidor` (quando a versão muda) |
| 16 s | 874 | 17,8 ms | `stock_movements_append` | `pushStockMovements` |
| 13 s | 290 | 46 ms | `UPDATE app_data` (blob grande) | `pushProducts` / `storageApi.set` |
| 12 s | 16.245 | 0,7 ms | `cardapio_pedidos status='novo'` | `cardapioTickPedidos` (30 s) |

## EXPLAIN das 5 piores (fora o realtime)

1. **`members_list(p_so_com_saldo)`** — a consulta de dentro leva **1,2 ms** (Seq Scan em `members`, 64 blocos, 279 linhas de 1.619). Os 12 ms da média vêm de montar e serializar 279 linhas largas no PostgREST. Índice não resolve (tabela de 512 kB); o ganho está em devolver 3 colunas (`members_saldos`).
2. **`members_list()` (garçom sem caixa)** — Nested Loop com `Function Scan on jsonb_each` 1.613 vezes, **93 ms**, 1.217 blocos. Reescrito com `jsonb_build_object`: **34 ms**, 430 blocos, mesma saída.
3. **`sales` delta** — `Index Scan using idx_sales_tenant_updated`, 2 blocos, **0,09 ms**. Já está ótimo; o custo é só o número de chamadas (6 s por aparelho).
4. **`orders` delta** — `Index Scan using idx_orders_tenant_updated` + Incremental Sort em `id`, 11 blocos, **0,14 ms**. Já está ótimo.
5. **`sales` inteiro na abertura** — `Index Scan using idx_sales_tenant_seq`, 953 blocos para 1.000 linhas, 1,4 ms no banco; os 51 ms da média são a serialização de ~2,5 MB. O problema é o volume (cresce todo dia), não o plano.

## Tabelas, índices e FKs

- **Tamanho:** `app_data` 14 MB (41 linhas de backup somam 10 MB; nenhuma é lida pelo polling), `nfce_notas` 5,3 MB, `audit_log` 2,6 MB, `notas_entrada` 2,5 MB, `sales` 2,3 MB, `print_jobs` 2,3 MB. Todo o resto < 1 MB.
- **seq_scan alto** em `tenant_staff` (350 mil, 48 linhas), `print_agents` (573 mil, 4 linhas), `whatsapp_conversas` (36 mil, 277 linhas), `members` (4,7 mil): todas pequenas; o planejador escolhe seq scan certo. Sem ação.
- **`tenant_owners_pkey` com 1,45 milhão de buscas**: vem de `current_tenant_id()` / `current_staff_role()` chamadas em toda RPC e política (initPlan). Custo unitário desprezível.
- **Índices sem uso (idx_scan = 0)** que ficam: `idx_sales_tenant_open` (usado por `escritorio_conferencia` e anonimização), `idx_member_dependents_tenant`, `idx_print_agents_tenant`, `idx_print_agent_printers_tenant`, chaves únicas e PKs. São pequenos e servem quando houver mais estabelecimentos.
- **Repetidos (removidos na migration):** `idx_app_data_tenant_key`, `idx_orders_tenant`.
- **FKs sem índice:** `print_jobs.agent_id`, `members` ← `cardapio_codigos`, `cardapio_pedidos`, `whatsapp_envios`, `whatsapp_conversas`; `tenant_staff.tenant_id`, `cobranca_*`, `pagamento_*`. Só pesam ao apagar a linha pai (sócio, agente, estabelecimento), o que é raro. Não criei índice (custaria escrita em `print_jobs`, a tabela mais gravada); criar se apagar sócio/agente ficar lento.
- **RLS:** todas as políticas usam `(select current_tenant_id())`, menos `payment_checks` e `sale_close_receipts` (corrigidas). `tenant_owners.own_tenant_mapping` usa `auth.uid()` sem select, mas a tabela tem 1 linha.

## Polling e tempo real (por aparelho)

| Intervalo | O quê | Tráfego por volta | Situação |
|---|---|---|---|
| 1 s (decide 5/7/30 s) | `refreshCashState` (caixa por operador) | `cash_turnos_ler` + `cashMovements` 85 KB | cashMovements só com versão nova (**PR**) |
| 6 s | `orders` e `sales` alterados | só o que mudou | ok |
| 10 s | WhatsApp não lidas | poucas linhas | ok |
| 30 s | `refreshDebts` | 228 KB | 17 KB com `members_saldos` (**PR + migration**) |
| 30 s | versão do catálogo | ~100 B; 1,09 MB quando muda | reduzir fotos (proposta) |
| 30 s | cardápio digital (reserva) + canal realtime | pequeno | ok |
| 60 s | `print_agent_status` + fila travada | pequeno | ok |
| 2 min | versão nova do site | pequeno | ok |

## O que está no PR

- `supabase/migrations/20261223000000_desempenho_banco.sql` (itens 1, 2, 6, 7, 8). **Não aplicada.**
- `assets/js/core/dados-socios.js`: `refreshDebts` usa `members_saldos` e volta para `members_list` se a função não existir (`PGRST202`/`42883`). Pode ir ao ar antes ou depois da migration.
- `assets/js/core/caixa-multiaparelho.js`: `refreshCashState` lê `cashMovements` só quando `app_data.version` mudou desde a última leitura aplicada (versão presa ao estabelecimento; com lançamento local por subir, lê sempre, como antes).
- `index.html`: `?v=` novo (`bump-version.js`).

## Precisa do "sim" do dono

1. Aplicar a migration: `npx supabase db query --linked --yes -f supabase/migrations/20261223000000_desempenho_banco.sql < /dev/null` e `npx supabase migration repair --yes --status applied 20261223000000 --linked`. Ordem: pode ser antes ou depois do merge do front (o front tem volta).
2. Merge do PR (janela das 03:00; o robô `publicar-3h` recusa PR que mexe em `supabase/`, então: aplicar a migration na mão e fazer o merge com autorização).
3. Reduzir as fotos antigas do catálogo (escrita em `app_data`; pendência antiga do HANDOFF).
4. Decidir o recorte da carga de vendas na abertura (item 5) — mudança grande, precisa de plano.

## Propostas que ficaram de fora (não seguras/pequenas o bastante)

- **Vendas na abertura:** carregar só abertas + últimos 2–3 dias; relatórios e caixa buscam período por RPC. Maior ganho de médio prazo.
- **`stockMovements` (600 KB, só cresce):** paginar por data ou mover para tabela própria.
- **Fotos fora do blob do catálogo:** como o cardápio público já faz (foto binária com cache de 1 dia).
- **Cardápio digital sem realtime:** se o aviso na hora puder virar polling de 10–15 s só no aparelho processador, dá para tirar `cardapio_pedidos` da publicação e o `list_changes` para de rodar. Decisão do dono (27/11 ele quis aviso na hora).
- **`members_list` na abertura em 2 páginas (1,3 MB):** a tela de Clientes precisa do cadastro, mas o garçom e a cozinha não; carregar sob demanda por papel.
- **Backups em `app_data` (10 MB):** não pesam no polling, mas entram no backup diário e no TOAST; mover para Storage ou apagar os antigos (escrita).

## Riscos

- **Tirar `app_data` do realtime:** nenhum código assina `app_data` hoje (conferido por grep de `.channel(`/`postgres_changes`). Se alguma versão antiga do site, aberta num aparelho, assinasse, ela só perderia o aviso; não há perda de dado.
- **`members_saldos`:** mesmas regras de papel de `members_list`; devolve menos colunas. Se falhar por outro motivo que não "função não existe", o polling falha como já falhava antes (erro engolido em `estabelecimento.js`).
- **`cashMovements` por versão:** depende do trigger `trg_app_data_bump_version` (BEFORE UPDATE, conferido em produção). Gravação por INSERT (linha nova) não sobe a versão, mas a primeira leitura sempre baixa o valor. Aparelho com lançamento local por subir continua lendo sempre.
- **`members_list` reescrita:** saída conferida igual em produção; coluna nova continua vindo nula para o garçom.
- **DROP INDEX sem CONCURRENTLY:** trava curta (milissegundos) em `app_data` e `orders`; aplicar às 03:00 por garantia.
- **Ganho do realtime não garantido:** o custo do `list_changes` vem também de ele rodar ~1,7 vez por segundo enquanto houver canal; só tirar o canal do cardápio zera.

Bancada: não rodei a bancada Playwright (`../auditoria-2026-11-03`). Antes do merge: t21/t31/t62/t82 (caixa) e t84 (fiado bloqueado por refreshDebts).
