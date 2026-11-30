# Escritório contábil — Etapa 1: Taxa da maquininha — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada forma de pagamento ganha taxa (%) e prazo (dias); a taxa e o prazo são gravados em cada pagamento (venda, parcial e recebimento de fiado); o DRE ganha "(-) Taxas de cartão"; a Conferência e as planilhas mostram taxa, líquido e data prevista.

**Architecture:** Front puro (scripts clássicos globais). Helpers novos em `core/formas.js`; o retrato da taxa entra onde o pagamento nasce (`comDadosDaForma` em `vendas/pagamento.js`, parcial em `operacao/cozinha.js`, fiado em `MembersStore.recordDebtEntry`). Uma migration acrescenta `taxa_pct` e `prazo_dias` em `member_debt_entries`.

**Tech Stack:** JS sem build, Supabase/Postgres, bancada `../auditoria-2026-11-03` (Postgres 18 local + `e2e/harness.js`).

**Spec:** `docs/superpowers/specs/2026-11-29-escritorio-contabil-design.md` (seção "3. Taxa da maquininha").

**Ordem do projeto (cada etapa com plano próprio, escrito quando a anterior for publicada):** 1) taxa da maquininha (este); 2) acesso do escritório + página só leitura; 3) marcações do escritório; 4) inventário do mês; 5) trava do mês.

## Global Constraints

- Sem build, sem npm no site; scripts clássicos, funções globais; nada vira módulo (CLAUDE.md).
- Depois de mudar `assets/js`: `node scripts/bump-version.js`; checar com `node scripts/check-app.js` e `node scripts/check-load-order.js`.
- Escape com `h`/`jsArg`; ações que gravam passam por `singleFlight`.
- Código, comentários, UI e commits em português; comentários citam a tarefa (`t-taxa`) e o porquê.
- Taxa e prazo são gravados **no pagamento, na hora**; mudar a forma depois não reescreve o passado. Pagamento antigo sem `taxaPct` conta como taxa 0.
- Campos de taxa aparecem em toda forma cujo tipo não é `dinheiro` nem `fiado`; `salario` não é forma e tem taxa 0.
- Limites: `taxaPct` de 0 a 20 (até 2 casas), `prazoDias` inteiro de 0 a 120. Ausente = 0 / 0.
- Migration, deploy e merge só com "sim" do dono. Entrada em `NOVIDADES` (`assets/js/sistema/novidades.js`) na publicação.
- Testes da bancada rodam contra o worktree: `REPO=C:/Users/fabri/Documents/commandah/commandah-sistema/.claude/worktrees/escritorio`.

## Review Focus

- Comanda com parcial pago antes da mudança da taxa e fechada depois: o parcial mantém a taxa da hora em que foi pago (teste na Task 2).
- Taxa digitada com vírgula ("1,99") deve gravar 1.99, e valor fora do limite deve ser recusado com aviso (teste na Task 1).
- Venda com troco em cartão (`cashChangeOut`) e pagamento estornado (`reversed`) não somam taxa (teste na Task 3).
- Venda antiga sem `taxaPct` aparece com taxa 0 e líquido = bruto, sem `NaN` na Conferência e no DRE (teste nas Tasks 3 e 4).
- Recebimento de fiado em cartão grava `taxa_pct` no banco e volta igual depois de recarregar (teste na Task 2).

---

### Task 1: Taxa e prazo na forma de pagamento

**Files:**
- Modify: `assets/js/core/formas.js` (helpers novos depois de `formaPorMetodo`)
- Modify: `assets/js/cadastros/formas-pagamento.js` (`gravarForma`, `abrirEdicaoForma`, salvar da edição ~linhas 61–140)
- Test: `../auditoria-2026-11-03/e2e/t107-taxa-forma.js`

**Interfaces:**
- Produces:
  - `formaTemTaxa(tipo: string) -> boolean` — `tipo` não é `dinheiro` nem `fiado`.
  - `taxaDaForma(method: string) -> { taxaPct: number, prazoDias: number }` — da forma atual (`formaPorMetodo`); método desconhecido, `salario`, `dinheiro`, `fiado` → `{0,0}`.
  - `valorDaTaxa(amount: number, taxaPct: number) -> number` — `arredondaCentavos(amount * taxaPct / 100)`; entradas inválidas → 0.
  - `lerTaxaDigitada(txt: string) -> number|null` — aceita "1,99"/"1.99"/""(→0); fora de 0–20 ou não numérico → `null`.
  - Itens de `state.paymentMethods` passam a carregar `taxaPct` e `prazoDias`.

- [ ] **Step 1: Escrever o teste `t107-taxa-forma.js`** (modelo do `t42-pix-estatico.js`: `H.up(); seed(); ownerLogin; pinLogin(S.ana)`), com estas checagens via `page.evaluate`:
  - `formaTemTaxa('credito')===true`, `formaTemTaxa('pix_estatico')===true`, `formaTemTaxa('dinheiro')===false`, `formaTemTaxa('fiado')===false`.
  - Com `state.paymentMethods=[{method:'credito',nome:'Crédito',tipo:'credito',naVenda:true,noFiado:true,confere:'admin',taxaPct:3.19,prazoDias:30}]`: `taxaDaForma('credito')` deep-equal `{taxaPct:3.19,prazoDias:30}`; `taxaDaForma('dinheiro')` → `{0,0}`; `taxaDaForma('salario')` → `{0,0}`; `taxaDaForma('forma:nao-existe')` → `{0,0}`.
  - `valorDaTaxa(100,3.19)===3.19`; `valorDaTaxa(33.33,1.99)===0.66`; `valorDaTaxa(NaN,2)===0`.
  - `lerTaxaDigitada('1,99')===1.99`; `lerTaxaDigitada('')===0`; `lerTaxaDigitada('25')===null`; `lerTaxaDigitada('abc')===null`; `lerTaxaDigitada('-1')===null`.
  - Tela: abrir Financeiro › Formas de Pagamento, editar "Crédito", campos `#formaTaxa` e `#formaPrazo` visíveis; editar "Dinheiro": os dois campos ausentes.
  - Salvar Crédito com `#formaTaxa`="2,49" e `#formaPrazo`="1" → `formaPorMetodo('credito')` tem `taxaPct===2.49` e `prazoDias===1`; com `#formaTaxa`="30" → aviso (toast contém "taxa") e nada muda.

- [ ] **Step 2: Rodar e ver falhar**
  Run: `cd ../auditoria-2026-11-03 && REPO=<worktree> node e2e/t107-taxa-forma.js`
  Expected: FALHA em `formaTemTaxa is not defined`.

- [ ] **Step 3: Implementar os 4 helpers em `core/formas.js`** e, em `formas-pagamento.js`: `gravarForma` copia `taxaPct`/`prazoDias`; `abrirEdicaoForma` mostra `<input id="formaTaxa" inputmode="decimal">` (rótulo "Taxa da maquininha (%)") e `<input id="formaPrazo" inputmode="numeric">` (rótulo "Cai na conta em (dias)") só quando `formaTemTaxa(tipo)`, e esconde/mostra ao trocar o tipo no select; o salvar usa `lerTaxaDigitada` (null → `toast('A taxa vai de 0 a 20%.')`) e prazo inteiro 0–120 (senão `toast('O prazo vai de 0 a 120 dias.')`); `logAction` registra a taxa.

- [ ] **Step 4: Rodar e ver passar** — mesmo comando; Expected: `tudo ok`.

- [ ] **Step 5: Commit**
  `git add assets/js/core/formas.js assets/js/cadastros/formas-pagamento.js && git commit -m "Formas de pagamento: taxa da maquininha e prazo (t-taxa)"` (teste fica na bancada, fora do repo).

---

### Task 2: Gravar taxa e prazo em cada pagamento

**Files:**
- Modify: `assets/js/vendas/pagamento.js:27-29` (`comDadosDaForma`)
- Modify: `assets/js/operacao/cozinha.js:141` (objeto `pay` do parcial)
- Modify: `assets/js/core/dados-socios.js:24-28,185-212` (`debtEntryFromRow`, `recordDebtEntry`)
- Modify: `assets/js/gestao/financeiro.js` (`openFiadoEntry`/gravação do pagamento de fiado ~linha 114: passa `taxaPct`/`prazoDias`)
- Modify: `assets/js/gestao/conferencia.js:85` (select de `member_debt_entries` inclui `taxa_pct,prazo_dias`)
- Create: `supabase/migrations/20261203000000_taxa_maquininha.sql`
- Test: `../auditoria-2026-11-03/e2e/t108-taxa-pagamento.js`

**Interfaces:**
- Consumes: `taxaDaForma(method)` (Task 1).
- Produces:
  - Pagamento de venda e parcial: `{ ..., taxaPct:number, prazoDias:number }`. Regra: se o pagamento já tem `taxaPct` numérico, mantém (parcial pago antes); senão usa `taxaDaForma(p.method)`.
  - `member_debt_entries.taxa_pct numeric(5,2) null`, `member_debt_entries.prazo_dias smallint null` (check `taxa_pct between 0 and 20`, `prazo_dias between 0 and 120`).
  - `debtEntryFromRow` devolve `taxaPct:Number(row.taxa_pct)||0, prazoDias:Number(row.prazo_dias)||0`; `recordDebtEntry(memberId,type,value,{...,taxaPct,prazoDias})` grava as colunas (modo nuvem) e os campos (modo local).

- [ ] **Step 1: Migration** `20261203000000_taxa_maquininha.sql`: `alter table public.member_debt_entries add column if not exists taxa_pct numeric(5,2), add column if not exists prazo_dias smallint;` + os dois `check` com nome (`member_debt_entries_taxa_pct_chk`, `..._prazo_dias_chk`), comentário com o porquê e bloco `-- ROLLBACK (manual)`.

- [ ] **Step 2: Escrever `t108-taxa-pagamento.js`** com:
  - Crédito com `taxaPct:2.5,prazoDias:30`; fechar uma venda de balcão de R$ 40 em crédito pela tela → a venda gravada (`state.sales`) tem `payments[0].taxaPct===2.5` e `prazoDias===30`.
  - Comanda: parcial de R$ 10 em crédito com taxa 2.5; trocar a taxa do crédito para 4; fechar o resto (R$ 20) em crédito → o pagamento `partial:true` tem `taxaPct===2.5`, o outro `4`.
  - Recebimento de fiado de R$ 15 em débito (débito `taxaPct:1.2,prazoDias:1`) → linha em `member_debt_entries` (consulta no Postgres local via `H.sql`/fakesupa) com `taxa_pct=1.20`, `prazo_dias=1`; depois de recarregar a página, `debtHistory` do sócio tem `taxaPct===1.2`.
  - Recebimento de fiado em dinheiro → `taxa_pct` 0 ou null, nunca erro.
  - Banco: `insert` com `taxa_pct=25` é recusado pelo check.

- [ ] **Step 3: Rodar e ver falhar** — `REPO=<worktree> bash db/up.sh > db/up.log 2>&1 </dev/null; REPO=<worktree> node e2e/t108-taxa-pagamento.js`; Expected: FALHA em `taxaPct` undefined.

- [ ] **Step 4: Implementar** `comDadosDaForma` (regra acima), `pay` do parcial com `...taxaDaForma(method)`, `recordDebtEntry`/`debtEntryFromRow`, a chamada de `financeiro.js` (só para `type==='payment'` e método diferente de `salario`) e o select da Conferência.

- [ ] **Step 5: Rodar e ver passar** — Expected: `tudo ok`. Rodar também `t42-pix-estatico.js`, `t63*` e `t64*` (não podem regredir).

- [ ] **Step 6: Commit** `git add supabase/migrations/20261203000000_taxa_maquininha.sql assets/js/vendas/pagamento.js assets/js/operacao/cozinha.js assets/js/core/dados-socios.js assets/js/gestao/financeiro.js assets/js/gestao/conferencia.js && git commit -m "Taxa e prazo gravados em cada pagamento: venda, parcial e fiado (t-taxa)"`

---

### Task 3: Conferência e planilhas com taxa, líquido e previsão

**Files:**
- Modify: `assets/js/gestao/conferencia.js` (`conferenciaLinhasDoPeriodo` 31–64, desenho da tabela 109–142, `conferenciaPlanilha` 70–77)
- Modify: `assets/js/gestao/relatorios.js:78` (aba "Vendas" da planilha do contador)
- Test: `../auditoria-2026-11-03/e2e/t109-taxa-conferencia.js`

**Interfaces:**
- Consumes: pagamentos com `taxaPct`/`prazoDias` (Task 2), `valorDaTaxa` (Task 1).
- Produces:
  - `liquidoDoPagamento(p: {amount|valor:number, taxaPct?:number}) -> { taxa:number, liquido:number }` em `core/formas.js` (taxa 0 quando ausente).
  - `dataPrevista(at: string, prazoDias: number) -> string` (aaaa-mm-dd local; `localDay` do `at` + dias corridos) em `core/formas.js`.
  - Cada linha da Conferência ganha `taxa`, `liquido`, `previsto`.

- [ ] **Step 1: Escrever `t109-taxa-conferencia.js`**:
  - `liquidoDoPagamento({amount:100,taxaPct:3.19})` → `{taxa:3.19,liquido:96.81}`; `liquidoDoPagamento({amount:50})` → `{taxa:0,liquido:50}`.
  - `dataPrevista('2026-12-30T15:00:00-03:00',2)==='2027-01-01'`; prazo 0 → o mesmo dia.
  - Conferência do período com: venda em crédito R$ 100 taxa 3.19 prazo 30; venda antiga em crédito R$ 20 sem `taxaPct`; pagamento `reversed` em crédito; troco em cartão (`cashChangeOut`) → a tabela mostra colunas "Taxa", "Líquido", "Cai em"; linha 1 com Taxa R$ 3,19 e Líquido R$ 96,81; linha antiga com Taxa R$ 0,00 e Líquido R$ 20,00; nenhuma célula com "NaN"; estornado e troco não aparecem.
  - Fiado recebido em débito (taxa 1.2) aparece com a taxa.
  - `conferenciaPlanilha()[0]` inclui `'Taxa'`, `'Líquido'`, `'Cai em'`.
  - Aba "Vendas" de `accountantSheets(de,ate)` ganha as colunas `'Taxas de cartão'` e `'Líquido'` (soma das taxas dos pagamentos da venda).

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** os 2 helpers, as colunas na Conferência (tela e planilha) e na aba "Vendas".
- [ ] **Step 4: Rodar e ver passar**, e de novo `t108`.
- [ ] **Step 5: Commit** `git commit -am "Conferência e planilha do contador com taxa, líquido e data prevista (t-taxa)"`

---

### Task 4: Linha "Taxas de cartão" no DRE + publicação

**Files:**
- Modify: `assets/js/gestao/relatorios.js:386-388` (`dreMonthData`, `renderDreReport`, `openDreMonthDetail`)
- Modify: `assets/js/sistema/novidades.js` (entrada de 29/11 ou do dia da publicação)
- Modify: `docs/HANDOFF.md` (estado e pendência)
- Test: `../auditoria-2026-11-03/e2e/t110-taxa-dre.js`

**Interfaces:**
- Consumes: `valorDaTaxa`, pagamentos com `taxaPct`, `debtHistory[].taxaPct` (Task 2).
- Produces: `dreMonthData(...)` devolve também `cardFees:number` = soma de `valorDaTaxa` dos pagamentos não estornados das vendas do mês + dos recebimentos de fiado (`type==='payment'`, não estornados) com `at` no mês; `result = revenue - costs - expenses - cardFees`.

- [ ] **Step 1: Escrever `t110-taxa-dre.js`**:
  - Mês com venda R$ 100 (crédito 3.19) e venda antiga R$ 50 sem taxa, fiado recebido R$ 10 em débito 1.2 → `dreMonthData(...).cardFees===3.31`; `result` = receita − custos − despesas − 3.31.
  - Tela do DRE tem a linha "(-) Taxas de cartão" com R$ 3,31 no mês; detalhe do mês lista as taxas.
  - Mês sem taxa: linha mostra R$ 0,00 (não some, não `NaN`).

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** `cardFees` e a linha entre "(-) Despesas Pagas" e "Resultado Líquido".
- [ ] **Step 4: Rodar e ver passar**; rodar `t107`–`t110`, `t63`, `t64`, `t42`; `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- [ ] **Step 5: Novidade + HANDOFF**: novidade "Taxa da maquininha" (onde: Financeiro › Formas de Pagamento, Relatórios › DRE, Conferência; perms `pagamentos`, `relatorios-gerencia`, `conferir-pagamentos`); HANDOFF com o estado.
- [ ] **Step 6: Commit e PR** `git commit -am "DRE com Taxas de cartão; novidade e HANDOFF (t-taxa)"`, push, PR. **Publicar só com "sim":** migration `20261203000000` + `migration repair` (script `.sh` para o dono rodar com `!`), depois merge; conferir o site no ar e pedir ao dono para preencher a taxa de Crédito, Débito e Pix (maquininha) com os valores da Rede.
