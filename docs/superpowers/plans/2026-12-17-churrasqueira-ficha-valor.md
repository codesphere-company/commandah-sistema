# Churrasqueira: ficha com valor e cobrança por item — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O administrador lança o pedido da churrasqueira com "Imprimir com valor" (1 ficha com preços), e o garçom cobra no celular cada pessoa pelos itens que ela pegou, na maquininha, podendo pendurar o resto no sócio.

**Architecture:** Reaproveita a divisão por produto do caixa (`vendas/dividir-conta.js`): o miolo sem tela vira funções compartilhadas, a janela do caixa e a tela nova do garçom usam as mesmas. A ficha com valor é o comprovante da comanda (`printCaixaReceipt`) com cabeçalho do local invertido e só o que falta pagar. Pendurar no sócio reaproveita as regras de `confirmComandaItemTransfer`.

**Tech Stack:** JS clássico sem build (escopo global, `onclick` chamando funções globais), CSS com tokens, Supabase (RPC/Edge Function `staff-auth`), testes e2e Playwright da bancada `../auditoria-2026-11-03/e2e` (`harness.js`, `seed.js`).

**Spec:** `docs/superpowers/specs/2026-12-17-churrasqueira-ficha-valor-design.md` · Maquete B: https://claude.ai/artifact/FbBZE5sKZmkyBrR7smqooN

## Global Constraints

- Padrão visual: CLAUDE.md "Diretrizes de design e UI/UX" + skill `padrao-commandah`. Código copia a maquete B inteira (textos, ordem, rodapé).
- Tudo que se clica ≥ 44 px (`--hit`); botão Cobrar 56 px (`--hit-sale`). Sem `style="..."` novo, sem `!important` novo, só tokens.
- Textos da tela (exatos): título "O que esta pessoa paga?"; barra "Pago X de Y" + "Falta Z"; botões "Cobrar N itens · R$ X", "Marcar todos", "Pendurar no sócio"; rodapé da lista "Já pago: ..."; entrada na comanda "Cobrar por item"; chave do Novo pedido "Imprimir com valor"; marcação de colaborador "Pode pendurar na conta do sócio".
- Ficha com valor: local em fundo preto e letra branca (no modo `bema`, numa caixa, como a mesa da ficha Destaque); colunas QTD ITEM / UN. / TOTAL; "TOTAL", "N ITENS", "NÃO É DOCUMENTO FISCAL". Lista **tudo o que falta pagar** na comanda (decisão do dono 17/12). Serviço só se estiver ligado.
- Garçom cobra só Pix, crédito e débito (`gcPayMethods`, sem dinheiro e sem fiado).
- Ação que grava: `singleFlight`. Dado do usuário: `h()`/`jsArg()`.
- Depois de mexer em `assets/js`/`assets/css`: `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- Merge, migration em produção e deploy de Edge Function: só com "sim" do dono. Sistema publica 07:00 (robô).

## Review Focus

1. Dois garçons cobrando a mesma comanda ao mesmo tempo: o segundo não pode cobrar item já pago (conferência no servidor antes da maquininha). Teste na Task 2.
2. Maquininha aprova e a gravação do parcial falha (internet caiu): aviso "Pago na maquininha, mas ..." e cobrança fica para o administrador vincular; tocar de novo não cobra duas vezes. Teste na Task 2.
3. Item com quantidade 3 em que duas pessoas pagam 1 e 2: as unidades somam certo e a linha some só quando as 3 forem pagas. Teste na Task 1.
4. Pendurar quando já há parcial: só os itens não pagos vão para o sócio e a comanda da churrasqueira fecha com os parciais (uma NFC-e). Teste na Task 3.
5. Garçom sem a marcação não vê "Pendurar no sócio" e o servidor recusa se ele tentar. Teste na Task 3.

---

### Task 1: Miolo da divisão compartilhado

**Files:**
- Modify: `assets/js/vendas/dividir-conta.js`
- Test: `../auditoria-2026-11-03/e2e/t256-dividir-miolo.js`

**Interfaces:**
- Produces:
  - `dcUnidades(s) -> [{ key, nome, valor, peso:boolean, paga:boolean }]` — uma entrada por unidade a partir de `dcLinhas(s)` (item por peso = 1 entrada); `paga` vem de `pago` de `dcLinhas`.
  - `dcQtdDeUnidades(s, indices:number[]) -> { [key]: number }` — soma as unidades marcadas por `key`, no formato `qtd` que `dcValor` aceita.
  - `dividirReceberParte(saleId, { qtd, method, maq, quem, cobrar }) -> Promise<sale|null>` — o corpo atual de `dcReceber` a partir de "itens/conferirParte" (conferência no servidor, `cobrarValorNaMaquininha` quando `maq` tem terminal, `registrarParcial`, vínculo da cobrança). `cobrar` = função que manda à maquininha (padrão: a do caixa). Devolve a comanda nova ou `null`.

- [ ] **Step 1: Teste** `t256`: no caixa, comanda com 3× Cerveja 14,00 + 2× Espeto 18,00. Asserções: `dcUnidades(s).length===5`; `dcValor(s, dcQtdDeUnidades(s,[0,3]))===32`; depois de `dividirReceberParte(id,{qtd:{[cerveja]:1}, method:'pix'})`, `dcUnidades(s).filter(u=>u.paga).length===1`; pagar mais 2 cervejas em duas partes deixa as 3 unidades `paga` (Review Focus 3); a janela "Dividir por produto" do caixa continua recebendo uma parte (regressão).
- [ ] **Step 2:** `node e2e/t256-dividir-miolo.js ../wt-churras` → FALHA (`dcUnidades is not defined`).
- [ ] **Step 3:** Implementar as três funções em `dividir-conta.js`; `dcReceber` passa a chamar `dividirReceberParte` (comportamento igual: pergunta "Vai pedir mais alguma coisa?" fica em `dcReceber`).
- [ ] **Step 4:** Rodar `t256` → todos ok; rodar o teste antigo da divisão (`grep -l abrirDividirConta e2e/*.js`) → igual à main.
- [ ] **Step 5:** `bump-version`, checagens, commit `refactor(dividir): miolo da divisão por produto compartilhado`.

### Task 2: "Cobrar por item" no celular do garçom

**Files:**
- Create: `assets/js/operacao/garcom-cobrar-item.js` (tag em `index.html` logo depois de `garcom.js`)
- Modify: `assets/js/operacao/garcom.js` (botão em `gcRenderComanda`, ao lado de "Fechar conta")
- Modify: `assets/css/ajustes.css` (classes `gci-*`)
- Test: `../auditoria-2026-11-03/e2e/t257-garcom-cobrar-item.js`

**Interfaces:**
- Consumes: `dcUnidades`, `dcQtdDeUnidades`, `dcValor`, `dividirReceberParte` (Task 1); `gcCobrarNaMaquininha`, `gcPayMethods`, `gcGoCloseComanda`, `gcBarHtml` (garcom.js).
- Produces: `gcAbrirCobrarItem(saleId)`, `gcRenderCobrarItem()`, `gcCiMarcar(i)`, `gcCiMarcarTodos()`, `gcCiCobrar` (singleFlight). Estado: `gcCi = { saleId, marcadas:Set<number>, method }`.

- [ ] **Step 1: Sonda** (antes de codar): no `t257`, logado como garçom (`gabi`, 390×844, caixa aberto), chamar `registrarParcial(id,{amount:14,method:'pix'})`. Se gravar comanda **e** movimento de caixa: seguir. Se o banco recusar (RLS em `sales`/`cash_movements`): criar a RPC `garcom_parcial(p_sale_id, p_pay jsonb, p_mov_id, p_cash_session_id)` em migration nova (mesmo padrão de `garcom_paga_fiado`: confere papel e caixa aberto, grava parcial e movimento numa transação) e fazer `dividirReceberParte` usá-la quando `currentUser.role==='garcom'`. Migration aplicada só com "sim".
- [ ] **Step 2: Teste** `t257`: botão "Cobrar por item" aparece na comanda aberta; tela tem o título, 5 linhas para 3 cervejas + 2 espetos, caixas ≥ 44 px; marcar 1 cerveja + 1 espeto mostra "Cobrar 2 itens · R$ 32,00"; com maquininha simulada aprovando, a lista fica com 3 linhas e "Pago 32,00 de 78,00"; "Marcar todos" + cobrar fecha a comanda (status `closed`, `payments` com 2 entradas `partial:true`); **Review Focus 1:** outro aparelho paga a mesma cerveja antes → toque em Cobrar mostra "Um dos produtos já foi pago..." e a maquininha não é chamada; **Review Focus 2:** simulado aprova e a gravação falha → toast "Pago na maquininha, mas a parte não foi lançada..." e segundo toque não chama a maquininha de novo (mesma `chave`). Sem rolagem lateral em 360 px.
- [ ] **Step 3:** `node e2e/t257-garcom-cobrar-item.js ../wt-churras` → FALHA.
- [ ] **Step 4:** Implementar a tela copiando a maquete B (cabeçalho, barra de progresso, linhas `label`+checkbox, "Já pago: ...", rodapé com Cobrar 56 px e os dois botões). Cobrar: escolha da forma igual à `gcRenderCharge` (só `gcPayMethods`), depois `dividirReceberParte` com `cobrar` = `gcCobrarNaMaquininha` e `chave:'venda:'+saleId+':parte:'+<ids das unidades>`. Zerou: `toast('Tudo pago.')` e `gcGoCloseComanda()`.
- [ ] **Step 5:** `t257` todos ok; fotos 390×844 claro e escuro (`e2e/cap-garcom-cobrar-item.js`) comparadas com a maquete B.
- [ ] **Step 6:** bump, checagens, commit `feat(garcom): cobrar por item na maquininha`.

### Task 3: Pendurar no sócio

**Files:**
- Modify: `assets/js/cadastros/usuarios.js` (marcação `uPodePendurar`, igual à `uRecebeFiado`)
- Modify: `supabase/functions/staff-auth/index.ts` (ação `set_pode_pendurar`, igual à `set_recebe_fiado`)
- Create: migration `supabase/migrations/<data>_garcom_pendura_socio.sql` com RPC `garcom_pendura_socio(p_sale_id, p_member_id, p_keys text[])`
- Modify: `assets/js/vendas/localizar-produto.js` (extrair `moverItensParaSocio`)
- Modify: `assets/js/operacao/garcom-cobrar-item.js`
- Test: `../auditoria-2026-11-03/e2e/t258-garcom-pendurar.js`

**Interfaces:**
- Consumes: `comandaAbertaDoSocio`, `ensureMemberCanOpen`, `nextOrderNumber` (já existem).
- Produces: `moverItensParaSocio(saleId, memberId, keys:string[]) -> Promise<boolean>` (regras de "move" de `confirmComandaItemTransfer`, sem DOM; usado pelo computador. No garçom quem move é a RPC `garcom_pendura_socio`, com as mesmas regras); `gcAbrirPendurar()`, `gcPendurarEm(memberId)` (singleFlight). Campo do usuário: `podePendurar:boolean`.

- [ ] **Step 1: Teste** `t258`: garçom sem `podePendurar` não vê o botão, e chamar a RPC direto volta erro com "permissao" (**Review Focus 5**); com a marcação: comanda com parcial de 32,00 → "Pendurar no sócio" → busca por cota → os itens não pagos passam para a comanda aberta do sócio (ou uma nova), a da churrasqueira fecha com só os parciais em `payments` (**Review Focus 4**); sócio bloqueado não aparece na busca; administrador vê o botão sem marcação.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** RPC (confere `podePendurar` ou admin no servidor, move itens e fecha a origem numa transação), ação no `staff-auth`, marcação em Colaboradores com o texto "Pode pendurar na conta do sócio" e ajuda curta "No celular, o garçom passa o que falta pagar para a comanda de um sócio.", busca de sócio no garçom (nome ou cota, sem bloqueados), `confirmComandaItemTransfer` passa a usar `moverItensParaSocio` no modo "move" para sócio.
- [ ] **Step 4:** `t258` ok + `node scripts/test-isolamento.js` (migration nova) ok.
- [ ] **Step 5:** bump, checagens, commit `feat(garcom): pendurar o resto na conta do sócio`.

### Task 4: Imprimir com valor

**Files:**
- Modify: `assets/js/impressao/ficha.js` (`buildContaComValorLines`)
- Modify: `assets/js/vendas/comandas.js` (chave no Novo pedido, `imprimirContaComValor`, botão Imprimir da comanda)
- Test: `../auditoria-2026-11-03/e2e/t259-ficha-com-valor.js`

**Interfaces:**
- Produces: `buildContaComValorLines(local, who, cota, linhas, orderNumber, totais) -> lines` (mesmo formato de `buildTicketLines`, para `ticketLinesToHtml` e o texto ESC/POS); `imprimirContaComValor(saleId, imp) -> Promise<boolean>`; `npComValorLigado() -> boolean` (chave desligada a cada Novo pedido).

- [ ] **Step 1: Teste** `t259`: administrador, comanda com local "Churrasqueira 3", lança 3 cervejas + 2 espetos com "Imprimir com valor" ligado → abre "Onde imprimir a comanda?" marcando a última usada; o job em `print_jobs` tem: linha do local com `\x1DB\x01` (invertido) antes de "CHURRASQUEIRA 3", "3 CERVEJA 600  14,00  42,00", "TOTAL", "R$ 78,00", "5 ITENS", "NÃO É DOCUMENTO FISCAL", e não tem "SERVI" (serviço desligado); depois de um parcial de 14,00 a reimpressão traz só 2 cervejas, "Já pago" e "Falta"; impressora `bema` troca o invertido por caixa; "Não imprimir" na pergunta das fichas ainda sai a ficha com valor; garçom/caixa não veem a chave.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar. A chave fica junto de `fichaModoHtml()` (só administrador, `isAdminUser()`), ligada chama `imprimirContaComValor` depois de `printNovoPedidoTickets`, com a escolha de impressora de `imprimirComandaCompleta`. Linhas a partir de `dcLinhas(s)` só com `resta>0`.
- [ ] **Step 4:** `t259` ok; foto da ficha em `ticketLinesToHtml` comparada com a maquete B.
- [ ] **Step 5:** bump, checagens, commit `feat(impressao): ficha com valor da churrasqueira`.

### Task 5: Ajuda, Novidades e conferência final

**Files:**
- Modify: `ajuda/artigos.js` (artigo "Pedido de churrasqueira: ficha com valor e cobrança por item", `atualizado:'DD/MM/AAAA'` do dia), `ajuda/index.html` (`?v=` se mudar ajuda css/js)
- Modify: `assets/js/sistema/novidades.js`

- [ ] **Step 1:** Artigo com os passos: [[Comandas › Novo pedido]] ligar "Imprimir com valor"; no celular, "Cobrar por item"; "Pendurar no sócio" e a marcação em [[Configurações › Colaboradores]]. Entrada em NOVIDADES.
- [ ] **Step 2:** Rodar t256–t259 juntos + varredura `FAKE_STAFF_AUTH=1 node e2e/cap-varredura-ds.js ../wt-churras out-churras` sem estouro novo.
- [ ] **Step 3:** bump, checagens, commit `docs(ajuda): churrasqueira com ficha com valor e cobrança por item`; abrir PR (rascunho até o dono dar "sim" para migration, deploy do `staff-auth` e merge).
