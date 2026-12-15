# Delivery fase 1, etapa 3: processador (venda, impressão, recebimento e cancelamento) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Pedido do app aceito vira venda de delivery do Commandah sozinho: vai para a cozinha e para a impressora, aparece no caixa para receber e, se o app cancelar, a venda é cancelada e o estoque volta.

**Architecture:** Novo `assets/js/operacao/delivery-processador.js`, no molde de `operacao/cardapio-pedidos.js`: qualquer aparelho com o caixa e o delivery liberados olha a fila a cada 15 s, pega o pedido por RPC atômica (`delivery_pedido_pegar`), cria a venda `type:'delivery'` **aberta**, manda os itens para a cozinha e as fichas para a impressora (mesma regra do cardápio digital) e liga a venda ao pedido (`delivery_pedido_ligar_venda`). O recebimento é a janela de pagamento normal do delivery (`openDeliveryPayment`), aberta pelo botão **Receber** da fila; pedido pago no app usa a forma **Pago no iFood** (criada sozinha). Cancelado ou recusado pelo app com venda aberta: a venda é cancelada e o estoque volta.

**Spec:** `docs/superpowers/specs/2026-12-15-delivery-fase1-design.md` (seção 3, Nota fiscal, Etapa 3).

## Rulings sobre o spec

1. **A venda fica aberta; quem fecha é o caixa** (botão Receber na fila abre a janela de pagamento normal). O spec fechava sozinho o pedido pago no app, mas fechar venda exige caixa aberto e operador (`finalizeSale`), e o aparelho que processa pode estar sem ninguém. Custo se errado: um clique a mais por pedido pago no app.
2. **Preço do app manda:** o item entra com o preço unitário do app (`total/qtd`), não o do cadastro; desconto do app (benefits) não entra na venda nesta etapa (vai na anotação). Taxa de entrega entra (`deliveryFee`) só na entrega da loja. Custo se errado: total da venda difere do repasse do app; o relatório de repasses é da fase 2.
3. **Vínculo de item:** `delivery_vinculos` (ext_codigo → produto) e, sem vínculo, o produto cujo Código PDV é igual ao código externo do app. Sem nenhum dos dois: item avulso (sem produto, sem baixa de estoque) com o nome e o preço do app. A tela de vincular é da etapa 4.
4. **Cozinha fechada não barra:** o app já aceitou, então o pedido vai para a cozinha mesmo assim (`cozinhaConfirmada`). Estoque insuficiente: a venda é criada e ligada com os itens não enviados e um aviso; o caixa resolve na comanda.
5. **NFC-e automática desligada para venda com `origem.plataforma`** (spec, Nota fiscal).
6. **Som de pedido novo e Reimprimir** ficam para a etapa 4 (dependem de `delivery_config`, que só a tela Configurar grava).

## Global Constraints

- Nada de escrita direta do front em `delivery_*`: só RPC.
- RPCs: `security definer`, `search_path=''`, tenant por `current_tenant_id()`, papel `owner|admin|caixa` (`current_staff_role()`), `grant execute ... to authenticated`, `revoke` de public/anon.
- Front: `singleFlight` não se aplica ao processador (trava própria `dlvProcOcupado`, como o cardápio); escape com `h`/`jsArg`; `node scripts/bump-version.js`; `check-app` e `check-load-order` verdes.
- Ajuda (`delivery-fila`) e NOVIDADES no mesmo PR.

## Review Focus

1. Dois aparelhos processando ao mesmo tempo: só um cria a venda (RPC atômica + `sale_id is null`).
2. Falha no meio (sem internet depois de criar a venda): o pedido não fica preso para sempre (`processando_em` vence em 2 min) e não gera duas vendas (a venda leva `origem.pedidoId`; antes de criar, procura venda com o mesmo `pedidoId`).
3. Cancelamento: só cancela venda ainda aberta; nunca mexe em venda fechada (paga).
4. Pedido de outro estabelecimento: RPC devolve nada.

---

### Task 1: Migration `20270110000000_delivery_etapa3.sql`

**Interfaces (Produces):**
- `delivery_pedidos.processando_em timestamptz`.
- `delivery_pedido_pegar(p_id uuid) returns setof public.delivery_pedidos`: `update ... set processando_em=now() where id=p_id and tenant_id=current_tenant_id() and sale_id is null and status in ('aceito','preparo','pronto','saiu','concluido') and (processando_em is null or processando_em < now()-interval '2 minutes') returning *`; papel fora de owner/admin/caixa → nada.
- `delivery_pedido_ligar_venda(p_id uuid, p_sale_id text, p_order_number int) returns boolean`: grava `sale_id`, `order_number`, `processando_em=null` só se do tenant e `sale_id is null`.
- [ ] Teste SQL `../auditoria-2026-11-03/db/t-delivery-etapa3.sql` (falha antes): pegar devolve 1 linha; pegar de novo logo depois devolve 0; outro tenant devolve 0; cozinha devolve 0; `novo` devolve 0; ligar grava e segunda ligação devolve false.
- [ ] Migration; teste verde; `test-isolamento` 0 falhas.
- [ ] Commit `feat(delivery): RPCs do processador (pegar pedido e ligar venda)`.

### Task 2: Processador (`operacao/delivery-processador.js`)

**Interfaces (Produces):**
- `dlvSouProcessador()`: nuvem, logado, `hasPerm('caixa')` e permissão `delivery`.
- `dlvLinhasDoPedido(p, vinculos, produtos)` (pura): `[{productId|null, name, price, qty, notes, estacao, avulso?}]` pelas Rulings 2 e 3; opções e obs do item viram `notes`.
- `dlvVendaDoPedido(p, orderNumber, agoraIso)` (pura): venda `type:'delivery'`, `status:'open'`, `customerName` "iFood #1234 · Nome", `address`, `deliveryReference`, `deliveryFee`, `deliveryStatus:'preparando'`, `notes`, `origem:{plataforma, extId, codigoCurto, pagoNoApp, pedidoId}`, `operatorName:'Delivery iFood'`.
- `dlvFormaApp(plataforma)`: garante em `state.paymentMethods` `{method:'app:<plat>', nome:'Pago no <Nome>', tipo:'outros', naVenda:true, noFiado:false, confere:'ninguem'}`.
- `dlvProcTick()`: pega até 5 pedidos sem venda e processa; depois cancela as vendas abertas de pedidos `cancelado`/`recusado`.
- Tag em `index.html` logo depois de `operacao/cardapio-pedidos.js`.
- [ ] Teste e2e `../auditoria-2026-11-03/e2e/t247-delivery-processador.js` (falha antes): pedido `aceito` com 1 item vinculado por Código PDV e 1 sem vínculo → venda aberta `type:'delivery'` com 2 itens, preço do app, ordem na cozinha, `sale_id`/`order_number` gravados; forma "Pago no iFood" existe; segundo tick não duplica; pedido `novo` não vira venda; pedido muda para `cancelado` → venda cancelada (`deliveryStatus:'cancelado'`) e estoque do item vinculado volta; venda já fechada não é cancelada; aparelho de garçom não processa.
- [ ] Implementar; t247 verde; t244–t246 verdes.
- [ ] Commit `feat(delivery): processador cria a venda, manda para a cozinha e cancela`.

### Task 3: Fila — Receber e NFC-e

- `dlvCarregar` lê também `sale_id, order_number`.
- Grupo novo **Concluído, falta receber** (pedido `concluido` com venda aberta neste aparelho), botão **Receber** → `openDeliveryPayment(sale_id)`; linha mostra o nº da venda (`#order_number`).
- `autoEmitNfce`: sai cedo se `sale.origem && sale.origem.plataforma`.
- [ ] t247 ganha: grupo e botão aparecem; clicar abre a janela de pagamento com "Pago no iFood"; t245 continua 19/19.
- [ ] Commit `feat(delivery): receber pela fila e NFC-e automática fora do delivery de app`.

### Task 4: Ajuda, NOVIDADES, HANDOFF

- Artigo `delivery-fila`: pedido aceito vira venda e sai na cozinha sozinho; Receber; pago no app = forma "Pago no iFood"; cancelado pelo app devolve o estoque; nota fiscal automática não sai para pedido de app.
- NOVIDADES `2026-12-15-delivery-venda`.
- HANDOFF item 0: etapa 3 e roteiro (migration + merge, com "sim").
- [ ] Commit `docs(delivery): ajuda, novidades e roteiro da etapa 3`.
