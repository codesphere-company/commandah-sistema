# Estoque por produto — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A dona marca "Controlar estoque" num produto simples (ou em categorias inteiras), digita quanto tem, cada venda baixa 1 e o estoque pode ficar negativo sem travar a venda.

**Architecture:**
- Cada produto controlado ganha um insumo 1 para 1 em `cantina2:insumos`, com `produtoId` e `vendeSemEstoque:true`, ligado pela ficha `[{insumoId, qty:1}]`.
- O servidor deixa esses insumos ficarem negativos (`consume_insumos`). A gravação de valor absoluto vem por uma RPC nova (`ajustar_insumos`).
- Helpers em `cadastros/estoque-produto.js`; a tela de contagem em `cadastros/contagem-estoque.js`.

**Tech Stack:** JS sem build, Supabase/Postgres, bancada `../auditoria-2026-11-03`.

**Spec:** `docs/superpowers/specs/2026-11-30-estoque-produto-design.md` (aprovado 30/11).

## Global Constraints

- Scripts clássicos globais, sem build (CLAUDE.md). Arquivo novo vai com tag no `index.html` (depois de `cadastros/produtos.js`). Depois de mexer em `assets/`: `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- Escape com `h`/`jsArg`; gravações por `singleFlight`; UI, comentários e commits em português; comentários citam `t-estoque`.
- Entram só produtos **simples**: `productKind(p)==='produto'`, `!isWeighedProduct(p)`, sem `gradeId/sizes`, sem `comboProductIds`, e ficha vazia ou só o próprio insumo do produto.
- Venda **nunca** trava por insumo com `vendeSemEstoque`. Insumo sem a marca continua tudo ou nada.
- O número digitado (cadastro ou contagem) **vira** o estoque (valor absoluto), gravado como movimento "Ajuste de inventário".
- Aviso de negativo e baixo só em Produtos, Contagem e Insumos. Caixa, garçom e cardápio não ganham aviso.
- Migration nova: `supabase/migrations/20261210000000_estoque_produto.sql`, partindo da última `consume_insumos` (`20261108000000_perfil_garcom.sql:545`). Tem bloco de ROLLBACK.
- Publicação só com "sim": migration + repair, merge, **recarregar os aparelhos do clube**, só então ligar o controle.
- Worktree `.claude/worktrees/estoque-produto`, branch `docs/estoque-produto`. Testes: `REPO=<worktree>`, `FAKE_STAFF_AUTH=1` nos e2e.

## Review Focus

- Produto controlado com estoque 0 vendido no garçom, no Novo Pedido (comandas.js:430) e no cardápio digital: vende e fica −1, sem toast de estoque (Tasks 1 e 2).
- Comanda com um produto controlado (estoque 0) e um prato cujo insumo de receita falta: continua recusada pelo prato, e o produto controlado não baixa sozinho (tudo ou nada) (Task 1).
- Contagem salva enquanto outra venda baixa o mesmo produto: o estoque fica igual ao contado (Task 4).
- Desligar e religar o controle: reaproveita o mesmo insumo e não perde o histórico (Task 3).
- Produto renomeado: o insumo acompanha o nome (Task 3).

---

### Task 1: Servidor — negativo para `vendeSemEstoque` e ajuste absoluto

**Files:**
- Create: `supabase/migrations/20261210000000_estoque_produto.sql`
- Test: `../auditoria-2026-11-03/db/t-estoque-produto.js` (cabeçalho e helpers no padrão de `db/t-maquininhas-chave.js`: caixa e admin do `t-a`, transação desfeita por caso)

**Interfaces:**
- Produces:
  - `consume_insumos(p_consumptions jsonb) -> jsonb`, mesma assinatura e retorno. A 1ª passada não põe em `v_missing` o insumo com `(elem->>'vendeSemEstoque')::boolean = true`.
  - `ajustar_insumos(p_ajustes jsonb) -> jsonb`. `p_ajustes = {"<insumoId>": <número absoluto>, ...}`. Mesma permissão de `insumos_apply` (`public.cash_can_write()`). Trava a linha `cantina2:insumos` (`for update`), grava `stock` = valor, devolve `[{insumoId, before, after}]`. Erros: `sem permissao para ajustar insumos`, `ajuste invalido` (não objeto, valor não numérico, fora de −100000..1000000), `insumo inexistente: <id>`. Tudo ou nada.

- [ ] **Step 1: Escrever `db/t-estoque-produto.js`** com os casos:
  - `consume com vendeSemEstoque e estoque 0 → ok, stock -1, movimento before 0 after -1`;
  - `consume misto: insumo normal sem estoque + vendeSemEstoque → exceção 'estoque insuficiente para: <id normal>' e nenhum dos dois muda`;
  - `consume de insumo normal com estoque continua igual ao de hoje` (antes 5, consome 2, depois 3);
  - `ajustar_insumos como caixa: {a: 30, b: -2} → stocks 30 e -2, retorno com before/after`;
  - `ajustar_insumos com id que não existe → 'insumo inexistente' e nada muda`;
  - `ajustar_insumos com 'x' ou 2000000 → 'ajuste invalido'`;
  - `ajustar_insumos como cozinha → 'sem permissao para ajustar insumos'`;
  - `ajustar_insumos não toca outros campos do insumo` (nome, produtoId e vendeSemEstoque iguais).
- [ ] **Step 2: Rodar e ver falhar.** `REPO=<worktree> bash db/up.sh > db/up.log 2>&1 </dev/null && node db/t-estoque-produto.js`. Expected: falha em `function public.ajustar_insumos does not exist` e no caso do negativo.
- [ ] **Step 3: Escrever a migration.** `consume_insumos` copiada da última definição, com a condição nova; `ajustar_insumos` nova, `security definer set search_path to ''`, `revoke all ... from public, anon`, `grant execute ... to authenticated`.
- [ ] **Step 4: Rodar e ver passar.** Rodar também `node db/sqltest.js` e `node db/t-maquininhas-chave.js` (sem regressão).
- [ ] **Step 5: Commit** `git commit -m "Estoque por produto: consume_insumos aceita negativo para vendeSemEstoque; ajustar_insumos (t-estoque)"`

### Task 2: Aparelho — a venda não trava e o estoque aparece

**Files:**
- Create: `assets/js/cadastros/estoque-produto.js` (tag logo depois de `cadastros/produtos.js`)
- Modify:
  - `assets/js/operacao/cozinha.js:23` (`canFulfillItems`);
  - `assets/js/cadastros/produtos.js:17` (`productAvailable`) e as colunas "Estoque"/"Sit. Estoque" (linhas ~99–100 e a célula da tabela);
  - `assets/js/cadastros/insumos.js` (etiqueta "do produto" na linha do insumo; duplo clique abre o produto).
- Test: `../auditoria-2026-11-03/e2e/t124-estoque-produto-venda.js`

**Interfaces:**
- Produces (em `estoque-produto.js`):
  - `insumoDoProduto(p) -> Insumo|null`: insumo com `produtoId === p.id`.
  - `produtoControlado(p) -> boolean`: tem insumo do produto e a ficha é exatamente `[{insumoId: aquele, qty:1}]`.
  - `produtoPodeControlar(p) -> boolean`: a regra de "simples" das Global Constraints.
  - `estoqueDoProduto(p) -> number|null`: `stock` do insumo do produto quando controlado; senão `null`.
- `canFulfillItems`: insumo com `vendeSemEstoque` sempre atende.
- `productAvailable(p)`: produto controlado devolve `Infinity` (nunca "esgotado"). Coluna Estoque de Produtos usa `estoqueDoProduto` quando controlado: vermelho (`low-stock`) se < 0, etiqueta "Estoque baixo" se ≤ `minStock`.

- [ ] **Step 1: Escrever `t124`** (dados: produto `p13` com insumo `{id:'ins-p13', produtoId:'p13', vendeSemEstoque:true, stock:0}` e ficha `[{insumoId:'ins-p13', qty:1}]`):
  - `produtoControlado(p13) === true`; `estoqueDoProduto(p13) === 0`; `produtoPodeControlar` falso para produto com `gradeId`, com `comboProductIds`, por peso e com ficha de outro insumo;
  - balcão: vender 1 `p13` → fecha, `state.insumos` `ins-p13.stock === -1` e no banco também (`H.blob('cantina2:insumos')`);
  - garçom (390×844): `p13` não aparece com a marca de esgotado; lançar e enviar 1 → `stock === -2`, sem toast "Estoque insuficiente";
  - Novo Pedido: adicionar `p13` com estoque −2 não dá "Sem estoque de insumos para este produto.";
  - cardápio digital: `canFulfillItems([{productId:'p13', qty:3}]) === true`;
  - comanda com `p13` + prato cujo insumo de receita tem estoque 0 → envio recusado com "Estoque insuficiente…" e `ins-p13` não muda;
  - Produtos: a linha do `p13` mostra "-2" com classe `low-stock`; Insumos: a linha do `ins-p13` tem "do produto".
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar.** Regressão: `t11-ficha-categorias.js`, `t29-perfil-garcom.js`, `t120-maquininhas-pagamento.js` e algum e2e de venda por peso (`grep -l isWeighedProduct e2e/t*.js`). Bump e checagens.
- [ ] **Step 5: Commit** `git commit -m "Estoque por produto: venda nunca trava por produto controlado; estoque do produto na lista (t-estoque)"`

### Task 3: Cadastro do produto — chave "Controlar estoque deste produto"

**Files:**
- Modify: `assets/js/cadastros/fiscal-produto.js` (aba `data-pane="estoque"`, linha ~150, e o salvar, linhas ~160–195)
- Modify: `assets/js/cadastros/estoque-produto.js`
- Test: `../auditoria-2026-11-03/e2e/t125-estoque-produto-cadastro.js`

**Interfaces:**
- Consumes: helpers da Task 2; RPC `ajustar_insumos` (Task 1).
- Produces (em `estoque-produto.js`):
  - `ligarControleEstoque(p) -> Insumo`: reaproveita `insumoDoProduto(p)` ou cria `{id:uid(), name:p.name, unit:'un', stock:0, minStock:p.minStock||0, costPerUnit:Number(p.manualCost)||0, produtoId:p.id, vendeSemEstoque:true, active:true}`; põe a ficha `[{insumoId, qty:1}]` no produto; reativa o insumo se estava pausado. Só mexe em `state` (quem chama grava).
  - `desligarControleEstoque(p)`: tira a ficha; o insumo fica (com `produtoId`).
  - `sincronizarInsumoDoProduto(p)`: copia nome, `minStock` e custo do produto para o insumo.
  - `pausarInsumoDoProduto(produtoId)`: chamado ao apagar o produto; põe `active:false` no insumo do produto.
  - `ajustarEstoques(mapa: {[insumoId]: number}, motivo: string) -> Promise<boolean>`: chama `ajustar_insumos` (nuvem) ou grava direto (local); aplica o retorno em `state.insumos`, em `markInsumoServerStock` e em `state.stockMovements` (`type:'ajuste'`, `operation:'Ajuste de inventário'`, before/after, `motivo`, `by: currentUser.name`); `save('stockMovements')`; `logAction`.

- [ ] **Step 1: Escrever `t125`** (admin):
  - produto simples sem ficha: aba Estoque mostra a chave desligada; a dica de produto com tamanhos aparece e a chave fica desabilitada num produto com `gradeId`;
  - ligar, digitar Quantidade 48 e mínimo 12, Salvar → um insumo novo com `produtoId`, `vendeSemEstoque:true`, `stock:48`, `minStock:12`; ficha `[{insumoId, qty:1}]`; um movimento "Ajuste de inventário" de 0 para 48; o texto "O número digitado vira o estoque agora." aparece;
  - reabrir e mudar para 40 → `stock:40`, movimento 48 → 40;
  - renomear o produto → o insumo muda de nome;
  - desligar → ficha vazia, insumo continua com `stock:40`; religar → mesmo `id` de insumo e a ficha volta;
  - produto que já tem ficha de outro insumo: a chave não aparece;
  - apagar o produto controlado → o insumo continua, com `active:false` (histórico preservado);
  - recarregar a página mantém tudo.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Ordem ao salvar com a chave ligada: `ligarControleEstoque` + `sincronizarInsumoDoProduto` → `save('insumos')` → salvar o produto como hoje → se a quantidade mudou, `ajustarEstoques({[ins.id]: qtd}, 'Cadastro do produto')`. Falha no ajuste: toast "Produto salvo, mas a quantidade não foi gravada. Tente de novo." e o produto continua salvo.
- [ ] **Step 4: Rodar e ver passar.** Rodar também `t124`. Bump e checagens.
- [ ] **Step 5: Commit** `git commit -m "Estoque por produto: controlar estoque no cadastro do produto (t-estoque)"`

### Task 4: Contagem de estoque (por categoria)

**Files:**
- Create: `assets/js/cadastros/contagem-estoque.js` (tag depois de `estoque-produto.js`)
- Modify:
  - `assets/js/core/config.js:147`: no grupo "Insumos", item `{label:'Contagem de estoque', desc:'Quanto tem de cada produto; ligar o controle por categoria.', icon:ICN.layers, perm:'insumos', view:'contagem'}`;
  - `assets/js/core/navegacao.js` (render quando `activeView==='contagem'` e `allowed.includes('insumos')`);
  - `index.html` (`<div class="view" id="view-contagem"></div>` e a tag);
  - CSS no fim de `assets/css/ajustes.css` (`.cont-*`).
- Test: `../auditoria-2026-11-03/e2e/t126-contagem-estoque.js`

**Interfaces:**
- Consumes: `produtoPodeControlar`, `produtoControlado`, `estoqueDoProduto`, `ligarControleEstoque`, `ajustarEstoques` (Tasks 2 e 3).
- Produces: `renderContagemEstoque()`, `contagemControlarCategorias(cats: string[]) -> Promise<number>` (quantos produtos ligou), `contagemSalvar() -> Promise<boolean>`.

- [ ] **Step 1: Escrever `t126`** (seed: 3 produtos simples em "SORVETE", 1 com `gradeId` em "SORVETE", 2 simples em "REFRIGERANTE", 1 prato com ficha em "PORCOES"):
  - a tela lista as categorias com a contagem de produtos simples: "SORVETE (3)", "REFRIGERANTE (2)", "PORCOES (0)";
  - marcar SORVETE e "Controlar estoque destas categorias" → 3 produtos controlados com `stock:0`; o da grade e o prato não mudam; toast "3 produtos passaram a controlar estoque.";
  - a lista mostra os 3 com "No sistema 0"; digitar 30, 12 e deixar 1 vazio → botão "Salvar contagem (2 alterados)" → stocks 30, 12 e 0; 2 movimentos "Ajuste de inventário" com `motivo:'Contagem'`;
  - venda concorrente: entre abrir e salvar, vender 1 do produto que está com 30 contado (estoque no servidor 29) → salvar deixa 30;
  - falha simulada da RPC (rota 500) → toast de falha, nada muda, os números digitados continuam nos campos;
  - "Só negativos e baixos" mostra só o que tem estoque < 0 ou ≤ mínimo; a busca filtra por nome;
  - a linha "Vale o número contado, mesmo que tenha vendido durante a contagem." aparece;
  - o garçom não vê o item; sem rolagem lateral em 390 px; captura 1366 e 390.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Ligar por categoria: um `save('insumos')` e um `save('products')` para todos de uma vez.
- [ ] **Step 4: Rodar e ver passar.** Bateria `t124`–`t126`, `db/t-estoque-produto.js`. Medir o tamanho de `cantina2:insumos` com 572 produtos simulados (`select length(value::text)`); se passar de 150 000 bytes, parar e avisar o dono. Bump e checagens.
- [ ] **Step 5: Commit** `git commit -m "Estoque por produto: tela Contagem de estoque por categoria (t-estoque)"`

### Task 5: Novidade, HANDOFF, revisão final e publicação

- [ ] **Step 1:** Novidade "Estoque por produto" (`perms:['insumos','produtos']`): onde fica (Produtos › Contagem de estoque e aba Estoque do produto), vende mesmo sem estoque (fica negativo, em vermelho), o número digitado vira o estoque. HANDOFF com o estado e a ordem de publicação.
- [ ] **Step 2:** Uma revisão final do branch (subagente).
- [ ] **Step 3 (com "sim"):** migration `20261210000000` + repair → merge → pedir para recarregar os aparelhos do clube → só então a dona liga o controle.
- [ ] **Step 4:** Atualizar a memória `estoque-produto`.
