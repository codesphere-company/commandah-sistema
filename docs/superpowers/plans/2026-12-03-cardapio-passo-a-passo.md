# Cardápio digital em passo a passo — plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** trocar o cardápio solto do QR por um passo a passo (mesa → quem é → cardápio → pagamento / conta em aberto) e fazer o pedido do cardápio lançar e imprimir exatamente como o do app do garçom.

**Architecture:** mesma página pública (`publico/cardapio.js`, sem build, ES5, sem módulo) e mesma Edge Function `cardapio`. O servidor ganha copos, levar junto e a ação `em_aberto`; o app ganha uma função comum de envio usada pelo garçom e pelo processador do cardápio.

**Tech Stack:** JS puro (scripts clássicos), Supabase Edge Function em Deno/TS, testes da bancada local `../auditoria-2026-11-03/e2e` (Node + Postgres local + Chrome sem janela, `fakesupa.js`).

**Spec:** `docs/superpowers/specs/2026-12-03-cardapio-passo-a-passo-design.md` (PR #470). Ler antes de cada tarefa.

## Global Constraints

- Nenhuma migration. Nenhuma mudança na meta CSP de `cardapio.html` (o leitor de QR é servido pelo próprio site: `script-src 'self'` já cobre).
- UI, comentários e commits em português; comentários citam "cardápio passo a passo (03/12)".
- `publico/cardapio.js` continua ES5 com `el()` (nunca `innerHTML` com dado do cliente).
- Pix, Débito e Crédito: desligados, etiqueta **"em breve"**. Textos fixos:
  - visitante (passo 4): "Pagamento pelo celular chega em breve. Por enquanto, chame o garçom e mostre esta tela."
  - dívida (passo 5): "Há uma conta em aberto. Acerte para pedir de novo." e "Pagamento pelo celular chega em breve. Chame o garçom para acertar."
- Preço **embaixo** da descrição (opção A).
- Copos: mesma regra de `productAsksCopos` (`assets/js/operacao/cozinha.js:283-292`); na folha começam em 1; inteiro 0–20.
- Pedido do cardápio: `requer: 3`, `CARDAPIO_PROCESSADOR_VERSAO = 3`.
- Depois de mexer em `assets/js`: `node scripts/bump-version.js`; `cardapio.html` troca `?v=` à mão para `20261203a`.
- Checagens: `node scripts/check-app.js` e `node scripts/check-load-order.js`.
- Branch: `feat/cardapio-passo-a-passo` (worktree em `.claude/worktrees/cardapio-passo`). Não mergear: publicação só às 03:00 ou com "sim" do dono.

## Review Focus

1. Sessão de sócio vencida (4 h) no meio do passo 3/4 — esperado: volta ao passo 2 sem perder a sacola. Teste na Tarefa 6.
2. QR lido na tela 1b de outro estabelecimento ou link qualquer — esperado: "Este QR não é de uma mesa daqui." e câmera continua. Teste na Tarefa 4.
3. Cota sem dívida mas com fiado já quitado por pagamento parcial em duas vezes — esperado: `em_aberto` devolve só o que resta (FIFO de `fiadoOpenDebts`). Teste na Tarefa 2.
4. Aparelho de caixa com versão 2 aberto quando chega pedido `requer:3` — esperado: não pega; o aparelho com versão 3 pega. Teste na Tarefa 3.
5. Produto bebida com tamanho e opções (ex. AGUA com/sem gás) — esperado: folha mostra opções e copos juntos; ficha sai com opção e "N copos". Teste na Tarefa 3 (ficha) e 5 (folha).

---

### Task 1: Servidor — copos e levar junto no pedido

**Files:**
- Modify: `supabase/functions/cardapio/montar.ts` (tipo `ProdutoPublico`, `montarCardapio`)
- Modify: `supabase/functions/cardapio/pedido.ts` (`ItemPedido`, `conferirItens`)
- Modify: `supabase/functions/cardapio/index.ts:150-156` (`acaoPedir`: passa `body.levarJunto`, grava `requer: 3`)
- Test: `../auditoria-2026-11-03/e2e/t146-cardapio-passo-funcao.js` (novo, no molde de `t87`/`t90`)

**Interfaces:**
- Produces: `ProdutoPublico.copos: boolean`; `pedeCopos(p: Obj): boolean` em `montar.ts` (cópia fiel de `productAsksCopos`/`productIsDrink`/`DRINK_RE`, com comentário apontando a origem); `conferirItens(cardapio, itens, levarJunto?: boolean)` devolve itens com `copos: number | null` e `junto: boolean`.

- [ ] **Step 1: Escrever `t146` (parte função) com os casos:**
  - `GET ?c=…&m=mesa12`: `pcoca` (estacao bar) tem `copos:true`; `pbat` `copos:false`; produto com `askCopos:'nao'` e nome "Cerveja" → `false`; `askCopos:'sim'` em "Pudim" → `true`.
  - `pedir` com `{produtoId:'pcoca', qtd:2, copos:3}` → linha em `cardapio_pedidos.itens` com `copos:3`, e `requer = 3`.
  - `copos:25` → erro "Quantidade de copos inválida em Coca-Cola lata."; `copos` em `pbat` → gravado `null` (ignorado).
  - `levarJunto:true` com bebida+comida → todos os itens `junto:true`; só bebida → `junto:false`.
- [ ] **Step 2:** `FAKE_STAFF_AUTH=1 node e2e/t146-cardapio-passo-funcao.js <worktree>` → FALHA nos casos acima.
- [ ] **Step 3:** implementar. `copos` ausente em produto que pede copos → `1`. `junto` só quando há bebida e comida no pedido (mesma regra de `cartHasDrinkAndFood`).
- [ ] **Step 4:** rodar `t146`, `t87`, `t90` → todos `ok`.
- [ ] **Step 5:** commit `Cardápio: copos e levar junto no pedido (servidor)`.

### Task 2: Servidor — conta em aberto

**Files:**
- Create: `supabase/functions/cardapio/aberto.ts` (puro, sem banco)
- Modify: `supabase/functions/cardapio/index.ts` (`acaoConfirmar` devolve `bloqueado`; nova `acao:'em_aberto'`)
- Test: `t146` (parte dívida)

**Interfaces:**
- Produces: `comandasEmAberto(lancamentos: Obj[], vendas: Obj[]): { total: number; comandas: ComandaAberta[] }` com `ComandaAberta = { numero: string; local: string; data: string; itens: { qtd: number; nome: string; total: number }[]; subtotal: number; servico: number; desconto: number; aberto: number }`. Regra = `fiadoOpenDebts` (`assets/js/gestao/financeiro.js:43-52`): não estornados, ordem por `at`, pagamento abate o fiado mais antigo, crédito sobra para o próximo fiado. Lançamento sem venda: entra como comanda com `itens: []` e `numero: ''` (nome = `reason`).
- Produces: `POST {acao:'confirmar'}` com fiado → `{ ok:true, sessao, nome, dependentes, bloqueado:true }` (sessão é emitida: a pessoa provou a cota). `POST {acao:'pedir'}` continua recusando.
- Produces: `POST {acao:'em_aberto', sessao}` → `{ ok:true, nome, cota, total, comandas }`; sessão inválida → `{ ok:false, sessao:'vencida' }`. Lê `member_debt_entries` do sócio e `sales.data` por `sale_id` (só do tenant). Itens cancelados (`canceled`) fora; linha = `qty`, `name`, `qty*price` arredondado.

- [ ] **Step 1: Casos em `t146`:**
  - fiado 79,20 (venda com 3 itens, serviço 7,20) → `confirmar` devolve `bloqueado:true`; `em_aberto` devolve 1 comanda, `aberto 79.2`, 3 itens, `servico 7.2`.
  - fiado 50 + fiado 30 + pagamento 60 → 1 comanda, a segunda, `aberto 20`.
  - pagamento estornado não abate.
  - `em_aberto` sem sessão → `sessao:'vencida'`; com sessão de outro tenant → `vencida`.
  - resposta não contém `cpf`, `phone`, `cost`.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `t146`, `t90` → `ok`.
- [ ] **Step 5:** commit `Cardápio: conta em aberto do sócio (servidor)`.

### Task 3: App — envio comum do garçom e do cardápio (impressão igual)

**Files:**
- Modify: `assets/js/operacao/garcom.js:530-556` (`gcConfirmOrder` passa a chamar a função comum)
- Modify: `assets/js/operacao/cozinha.js` (acrescentar a função comum junto de `applyLevarJunto`/`applyObsPedido`)
- Modify: `assets/js/operacao/cardapio-pedidos.js:74-125` (usar a função; `CARDAPIO_PROCESSADOR_VERSAO = 3`; copos em `cartAddLine`; obs vira `obsPedido`; `junto` vira levar junto)
- Test: `../auditoria-2026-11-03/e2e/t147-cardapio-impressao-igual.js` (novo); regressão `t90`, `t91`, `t92`, `npm run fluxos`

**Interfaces:**
- Produces (global): `async function enviarPedidoComanda(sale, items, opts)` com `opts = { who: string, cota: string, local: string, obsPedido: string, levarJunto: boolean, origem: string, doCardapio?: boolean }` → `Promise<boolean>` (false = cozinha recusou; nada gravado). Faz na ordem: `applyLevarJunto` → `applyObsPedido` → `sendItemsToKitchen(sale.id, items, who, origemLancamento, local)` → `sent=true` → `commitSaleChange` → agrupa por `estacao` → `resolvePrinterFor(estacao, origem)` → `printNovoPedidoTickets(who, cota, local, jobs, sale.orderNumber, doCardapio ? {doCardapio:true} : undefined)`. `origemLancamento` = `'cardapio'` quando `doCardapio`, senão `'comanda'`.
- Consumes: itens do pedido com `copos` e `junto` (Task 1).

- [ ] **Step 1: Escrever `t147`:** mesmo pedido (Batata frita + Coca-Cola lata, 2 copos, obs "sem sal", levar junto) feito (a) pelo garçom no app e (b) pelo cardápio processado no caixa. Comparar os `print_jobs` gerados: mesmas impressoras por estação, mesmo texto da ficha exceto a linha de quem lançou; ficha do bar tem "2 copos" e "SEGURAR"; ficha da cozinha tem "LEVAR JUNTO: 2x Coca-Cola lata" e "Obs. do pedido: sem sal". Caixa logado com colaborador `semImpressao` ainda imprime o pedido do cardápio.
- [ ] **Step 2:** rodar `t147` → FALHA (cardápio sem copos, obs no item, sem levar junto).
- [ ] **Step 3:** implementar a função e trocar os dois chamadores. `gcConfirmOrder` mantém `logAction`, `toast` e `gcRenderHome` fora da função.
- [ ] **Step 4:** caso de versão: pedido `requer:3` não é pego por `cardapio_pedido_pegar(id, 2)` e é pego com `3` (acrescentar em `t147`). Rodar `t147`, `t90`, `t91`, `t92`, `npm run fluxos` → `ok` (a parte do garçom em `fluxos` não pode mudar).
- [ ] **Step 5:** `node scripts/bump-version.js`, checagens, commit `Pedido do cardápio lança e imprime igual ao garçom`.

### Task 4: Página — passos 1 e 2 (mesa e quem é)

**Files:**
- Modify: `publico/cardapio.js` (substitui `boasVindas`; telas novas `telaMesa`, `telaCamera`, `telaQuemE`; reaproveita `telaCota`/código e `telaQuem`)
- Modify: `publico/cardapio.css`
- Create: `publico/jsqr-1.4.0.min.js` (cópia do jsQR 1.4.0, licença Apache-2.0 no topo; carregado por `<script>` criado só ao abrir a câmera sem `BarcodeDetector`)
- Test: `../auditoria-2026-11-03/e2e/t148-cardapio-passo-pagina.js` (novo, celular 390×844)

**Interfaces:**
- Produces: estado da página `quem = { tipo:'socio'|'visitante', nome: string, sessao?: object }` guardado em `sessionStorage` (`cardapio-quem`); sessão de sócio continua em `CHAVE_SESSAO`. Rotas do `ir()`: `'mesa'`, `'camera'`, `'quem'`, `'codigo'`, `'dependente'`, `'aberto'`, `'categorias'`, `'cat'`, `'escolha'`, `'sacola'`, `'pagamento'`, `'acompanhar'`.
- Consumes: `confirmar` → `bloqueado` (Task 2).

- [ ] **Step 1: Casos em `t148`:**
  - abrir `/cardapio?c=…&m=mesa12` → logo, "12" grande, "Você está na mesa 12?", botões Sim/Não.
  - mesa com nome sem número ("Varanda") → mostra "Varanda".
  - QR sem `m` → começa no passo 2.
  - Não → tela da câmera; com câmera negada (Chrome sem permissão) → "Use a câmera do celular para ler o QR da mesa."
  - função `lerQrTexto(texto)` (exposta para teste em `window.__cardapio`) com `https://commandah.com.br/cardapio?c=<mesmo>&m=mesa7` → troca para mesa 7 e volta ao passo 1; com outro `c` ou outro site → "Este QR não é de uma mesa daqui."
  - Sim → "Você é sócio?"; Não + nome vazio → Próximo desligado; Não + "João" → categorias.
  - Sim + cota + código (fake Evolution) → categorias; sócio com dependentes → "Quem está pedindo?" antes; sócio devendo → rota `'aberto'`.
  - sessão válida guardada na mesma mesa → abre direto nas categorias.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** implementar. Câmera: `navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}})`, `BarcodeDetector({formats:['qr_code']})` se existir, senão jsQR num `<canvas>` a cada 250 ms; parar a câmera ao sair da tela.
- [ ] **Step 4:** rodar `t148`, `t88` → `ok` (ajustar `t88` onde ele esperava a tela de boas-vindas antiga, sem mudar o que ele confere).
- [ ] **Step 5:** commit `Cardápio: passos mesa e quem é`.

### Task 5: Página — passo 3 (cardápio e sacola)

**Files:**
- Modify: `publico/cardapio.js` (`produtoCard`, `tocar`, `telaEscolha`, `telaCarrinho`)
- Modify: `publico/cardapio.css`
- Test: `t148` (parte cardápio)

**Interfaces:**
- Consumes: `ProdutoPublico.copos` (Task 1). Item da sacola ganha `copos: number | null`; envio do pedido manda `copos` por item e `levarJunto` no corpo.

- [ ] **Step 1: Casos em `t148`:**
  - card: foto à esquerda; nome, descrição e, embaixo, preço; tocar Batata frita 2× → bolinha "2"; barra "2 itens · Ir para pagamento · R$ 64,00".
  - tocar Coca-Cola lata → folha com "Quantos copos?" em 1; + → 2; Adicionar → sacola com 1 Coca, 2 copos.
  - AGUA (opção obrigatória, bebida) → folha com opção e copos; Adicionar desligado até escolher.
  - sacola com bebida e comida → caixinha "Trazer a bebida junto com a comida" (desmarcada); só bebida → não aparece.
  - produto por quilo → "Peça ao garçom", toque não soma.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** implementar (preço embaixo, quantidade à direita; folha de baixo reaproveita a lógica de grupos de `telaEscolha`).
- [ ] **Step 4:** `t148`, `t90` → `ok`.
- [ ] **Step 5:** commit `Cardápio: lista, sacola e copos`.

### Task 6: Página — passos 4 e 5 (pagamento e conta em aberto)

**Files:**
- Modify: `publico/cardapio.js` (telas `telaPagamento`, `telaAberto`; `telaQuem` antigo deixa de enviar o pedido)
- Modify: `publico/cardapio.css`
- Test: `t148` (parte pagamento/dívida)

**Interfaces:**
- Consumes: `acao:'em_aberto'` (Task 2), `acao:'pedir'` com `copos`/`levarJunto` (Task 1).

- [ ] **Step 1: Casos em `t148`:**
  - sócio: resumo com itens, serviço (se `settings` cobra) e total; "Marcar na cota NNNN" marcado; Pix/Débito/Crédito com "em breve" e desligados; "Retirar no balcão" presente; Enviar → tela de acompanhar e linha em `cardapio_pedidos`.
  - visitante: sem "Marcar na cota"; texto fixo do visitante; Enviar desligado; nenhuma linha nova em `cardapio_pedidos`.
  - sessão vencida ao enviar → volta ao passo 2 e a sacola continua (Review Focus 1).
  - sócio devendo: comanda em papel com número, mesa, data, itens, serviço e "EM ABERTO R$ 79,20"; duas comandas → uma embaixo da outra; botão "Pagar R$ 79,20" desligado; textos fixos da dívida; "Já acertei" consulta de novo e, sem dívida, vai às categorias.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `t148`, `t90`, `t98` → `ok`.
- [ ] **Step 5:** commit `Cardápio: pagamento e conta em aberto`.

### Task 7: Fechamento

**Files:**
- Modify: `assets/js/sistema/novidades.js` (entrada nova no topo: "Cardápio digital em passo a passo" — mesa, sócio ou visitante, lista com fotos, copos, conta em aberto; pagamento pelo celular em breve)
- Modify: `cardapio.html` (`?v=20261203a` nos dois arquivos)
- Modify: `docs/HANDOFF.md` (linha do que mudou e do que publicar junto: função `cardapio` + site)

- [ ] **Step 1:** `node scripts/bump-version.js`; `node scripts/check-app.js`; `node scripts/check-load-order.js` → sem erro.
- [ ] **Step 2:** capturas 390 px de cada passo (claro e escuro) em `out-t148/` e conferir com o rascunho aprovado.
- [ ] **Step 3:** rodar `t87`, `t88`, `t90`, `t91`, `t92`, `t98`, `t146`, `t147`, `t148`, `npm run fluxos` → todos `ok`.
- [ ] **Step 4:** commit, push, PR `Cardápio digital em passo a passo` (sem etiqueta `publicar-3h`; corpo lista: sem migration, redeploy da função `cardapio` junto do merge, aparelhos de caixa precisam recarregar). Não mergear.
