# Maquininhas — Etapa 1: cadastro + escolha no fechamento da venda + Conferência — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O dono cadastra maquininhas de qualquer marca, com taxa e prazo por tipo e por número de parcelas. No fechamento da venda (caixa e garçom), o caixa escolhe a maquininha e as parcelas. A taxa e o prazo daquela combinação ficam gravados no pagamento. A Conferência e a planilha mostram e filtram por maquininha.

**Architecture:**
- Um bloco `app_data` novo, `cantina2:maquininhas`, com uma migration que o põe na classe `catalogo` (todos leem, admin grava).
- Os helpers ficam em `core/maquininhas.js`, logo depois de `core/formas.js`. A tela do cadastro fica em `cadastros/maquininhas.js`.
- O pagamento ganha `maquininhaId`, `maquininhaNome` e `parcelas`. `comDadosDaForma` usa a taxa da maquininha quando o pagamento traz `maquininhaId`. O JSON de `payments` é livre em `close_sale`, então não precisa de mudança no servidor.

**Tech Stack:** JS sem build, Supabase/Postgres, bancada `../auditoria-2026-11-03`.

**Spec:** `docs/superpowers/specs/2026-11-30-maquininhas-design.md` (aprovado 30/11).

**Etapas:**
1. Esta etapa.
2. Parcial, fiado e pendência gravando a maquininha (migration em `member_debt_entries`).
3. Conferência do escritório no servidor.

**Fora desta etapa (de propósito):**
- Parcial da comanda (`cozinha.js:141`) e recebimento de fiado (`financeiro.js:114`) continuam com a taxa da forma até a etapa 2.
- A pendência paga junto com a venda já usa a taxa da maquininha escolhida (o pagamento é o mesmo), mas a coluna com o nome dela só nasce na etapa 2.

## Global Constraints

- Sem build, scripts clássicos e globais (CLAUDE.md). Arquivo novo vai com tag no `index.html` na ordem certa. Depois de mexer em `assets/`, rodar `node scripts/bump-version.js`, `node scripts/check-app.js` e `node scripts/check-load-order.js`.
- Escape com `h`/`jsArg`. Gravações passam por `singleFlight`. UI, comentários e commits em português; comentários citam `t-maq`.
- Limites iguais aos da etapa 1 do escritório. Taxa de 0 a 20% com 2 casas, aceitando "1,99", lida com `lerTaxaDigitada` (`core/formas.js`). Prazo inteiro de 0 a 120. CNPJ com 14 dígitos ou vazio.
- Tipos de forma que passam na maquininha, cada um com o seu bloco:
  - `debito` → `debito`;
  - `credito` → `credito` (à vista) ou `parcelado` (2–12);
  - `pix` → `pix`;
  - `vale_alimentacao` e `vale_refeicao` → `vale`.
  - Nunca passam: `pix_estatico`, dinheiro, fiado e todos os outros tipos.
- O retrato no pagamento é tirado na hora: `{ maquininhaId, maquininhaNome, parcelas, taxaPct, prazoDias }`, com `parcelas` 1 = à vista. Mudar ou desativar a maquininha não reescreve o passado.
- Sem nenhuma maquininha ativa para o tipo, o comportamento é o de hoje (`taxaDaForma`), sem escolha e sem `maquininhaId`.
- A maquininha é obrigatória quando existe alguma ativa para o tipo. Com só uma, ela já vem marcada.
- A chave da Conferência (`chaveDoPagamento`) não muda.
- Migration, deploy e merge só com "sim" do dono. **Ordem: migration antes do merge** (sem ela, o caixa e o garçom não leem o bloco).
- Worktree `.claude/worktrees/maquininhas`, branch `docs/maquininhas`. Bancada: `REPO=C:/Users/fabri/Documents/commandah/commandah-sistema/.claude/worktrees/maquininhas`.

## Review Focus

- Venda dividida em dois cartões de maquininhas diferentes: cada pagamento leva a sua maquininha e a sua taxa (Task 3).
- Maquininha desativada depois de usada continua aparecendo pelo nome na Conferência, e o filtro dela existe enquanto houver pagamento no período (Task 5).
- Crédito numa maquininha só com parcelado (sem à vista): o padrão é o menor parcelado e a taxa é a dele (Task 3).
- Garçom num celular de 390 px: a fila de maquininhas e de parcelas cabe sem rolagem lateral, e "Cobrar" fica travado até escolher (Task 4).
- Estabelecimento sem maquininha: caixa, garçom e Conferência ficam exatamente como hoje, sem coluna nem filtro novo vazios (Tasks 3, 4 e 5).

---

### Task 1: Banco e modelo — bloco `cantina2:maquininhas` e helpers

**Files:**
- Create: `supabase/migrations/20261208000000_maquininhas_chave.sql`. Recria `public.app_data_key_class(p_key)` copiando a definição mais recente (`20261103000000_auditoria_lote3.sql:216`) e acrescenta `when 'cantina2:maquininhas' then 'catalogo'`. Tem bloco de ROLLBACK.
- Modify: `assets/js/core/config.js`: chave `maquininhas:'cantina2:maquininhas'` no mapa da linha 13 e `maquininhas:[]` no estado inicial (linha ~284).
- Create: `assets/js/core/maquininhas.js` (tag logo depois de `core/formas.js`).
- Test: `../auditoria-2026-11-03/db/t-maquininhas-chave.js`, `../auditoria-2026-11-03/e2e/t118-maquininhas-modelo.js`

**Interfaces:**
- Produces:
  - `blocoDoTipo(tipo: string) -> 'debito'|'credito'|'pix'|'vale'|null`.
  - `maquininhasDoMetodo(method: string) -> Maquininha[]`: as ativas de `state.maquininhas` cujo bloco do tipo da forma (`formaPorMetodo(normalizarMetodo(method))`) está preenchido. Para crédito, vale `credito` ou `parcelado`.
  - `precisaMaquininha(method: string) -> boolean`: `maquininhasDoMetodo(method).length > 0`.
  - `opcoesDeParcelas(maq: Maquininha) -> number[]`: `1` se `credito` preenchido, mais os números 2–12 com taxa em `parcelado.taxas`, em ordem crescente.
  - `retratoMaquininha(method: string, maquininhaId: string, parcelas: number) -> {maquininhaId, maquininhaNome, parcelas, taxaPct, prazoDias} | null`. Devolve `null` se a maquininha não existe, está desativada, não faz o tipo ou não tem aquela parcela. Para tipo diferente de crédito, `parcelas` é sempre 1.
  - `rotuloMaquininha(p: {maquininhaNome?, parcelas?}) -> string`: `"Stone · 3x"` quando parcelas > 1; o nome sozinho; `"—"` sem nome.
  - Formato de `Maquininha`: o do spec (seção "1. Cadastro"), com `id` gerado por `uid()`.

- [ ] **Step 1: Escrever `db/t-maquininhas-chave.js`**:
  - `app_data_key_class('cantina2:maquininhas') = 'catalogo'`.
  - Como garçom (RLS real), ler a linha `cantina2:maquininhas` funciona. Gravar recusa.
  - Como admin, gravar funciona.
  - Repetir 3 chaves antigas (`cantina2:paymentMethods`, `cantina2:users`, `cantina2:quemLevou`) para provar que a função recriada não mudou nada.
- [ ] **Step 2: Escrever `e2e/t118-maquininhas-modelo.js`** (`page.evaluate`). Dados: `state.maquininhas = [Stone{debito 1.2/1, credito 3.1/30, parcelado{prazo 30, taxas{2:4.5, 3:5.2}}, pix 0.99/0}, Itau{credito null, parcelado{prazo 1, taxas{6:7.9}}}, Velha{ativa:false, debito 1/1}]`. Checagens:
  - `blocoDoTipo('vale_refeicao')==='vale'` e `blocoDoTipo('pix_estatico')===null`.
  - `maquininhasDoMetodo('debito')` tem só a Stone (a Velha está desativada). `maquininhasDoMetodo('credito')` tem Stone e Itau.
  - `opcoesDeParcelas(Stone)` = `[1,2,3]`; `opcoesDeParcelas(Itau)` = `[6]`.
  - `retratoMaquininha('credito', stone.id, 3)` = `{…, parcelas:3, taxaPct:5.2, prazoDias:30}`. `retratoMaquininha('debito', stone.id, 5)` volta com `parcelas:1`. `retratoMaquininha('credito', itau.id, 1)` → `null`. `retratoMaquininha('debito', velha.id, 1)` → `null`.
  - `precisaMaquininha('dinheiro')===false`. Com `state.maquininhas=[]`, `precisaMaquininha('credito')===false`.
  - `rotuloMaquininha({maquininhaNome:'Stone', parcelas:3})==='Stone · 3x'` e `rotuloMaquininha({})==='—'`.
- [ ] **Step 3: Rodar os dois e ver falhar.**
- [ ] **Step 4: Implementar** a migration, a chave e o estado em `config.js`, e `core/maquininhas.js`.
- [ ] **Step 5: Rodar e ver passar** (banco recém-montado com `db/up.sh`). Rodar também `t107-taxa-forma.js`.
- [ ] **Step 6: Commit** `git commit -m "Maquininhas: bloco cantina2:maquininhas e helpers (t-maq)"`

---

### Task 2: Tela Financeiro › Maquininhas

**Files:**
- Create: `assets/js/cadastros/maquininhas.js`
- Modify:
  - `assets/js/core/config.js:158`: item `{label:'Maquininhas', desc:'Taxas e prazos de cada maquininha de cartão.', icon:ICN.card, view:'maquininhas'}` logo depois de Formas de Pagamento, com a mesma permissão `pagamentos` do item vizinho;
  - lista de views da linha ~234;
  - `assets/js/core/navegacao.js:416` (render da view com a permissão `pagamentos`);
  - `index.html`: `<section id="view-maquininhas">` no padrão das outras views e a tag do script;
  - `assets/js/cadastros/formas-pagamento.js`: aviso na edição.
- Test: `../auditoria-2026-11-03/e2e/t119-maquininhas-tela.js`

**Interfaces:**
- Consumes: `lerTaxaDigitada`, `uid`, `save('maquininhas')`, `singleFlight`, `confirmarAcao`, `blocoDoTipo` e o formato da Task 1.
- Produces: `renderMaquininhas()`, `abrirEdicaoMaquininha(id|null)`, `maquininhaUsada(id) -> boolean` (algum pagamento em `state.sales` com aquele `maquininhaId`).

- [ ] **Step 1: Escrever `t119-maquininhas-tela.js`** (admin):
  - Financeiro mostra "Maquininhas". O garçom não vê o item.
  - "Nova maquininha":
    - nome "Stone";
    - liga Débito (taxa "1,2", prazo 1) e Crédito à vista ("3,1", 30);
    - liga Parcelado (prazo 30; 2x "4,5", 3x "5,2"; os outros números em branco);
    - Salvar.
    - Resultado: `state.maquininhas[0]` tem `debito.taxaPct===1.2`, `parcelado.taxas` = `{"2":4.5,"3":5.2}` (sem chaves vazias) e `pix===null`.
  - Taxa "25" mostra o aviso "A taxa vai de 0 a 20%." e nada é salvo. Prazo "200" mostra "O prazo vai de 0 a 120 dias.". CNPJ "123" mostra "CNPJ com 14 números.". Nome vazio mostra "Dê um nome à maquininha.".
  - Desativar: a lista mostra "Desativada" e `ativa===false`. Reativar volta.
  - Apagar uma maquininha nunca usada pede confirmação e some. Com uma venda gravada usando aquele `maquininhaId`, o botão Apagar não aparece e a dica diz "Já usada em vendas: desative em vez de apagar.".
  - Recarregar a página mantém o que foi salvo.
  - Formas de Pagamento › editar Crédito, com uma maquininha ativa que faz crédito: aparece "Com maquininha cadastrada, vale a taxa da maquininha." Sem maquininha, o aviso não aparece.
  - Sem rolagem lateral em 390 px.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
  - Lista: nome, situação e um resumo ("Débito 1,2% · Crédito 3,1% · 2x–3x").
  - Formulário: um bloco por tipo, cada um com a chave "Esta maquininha faz …". A grade do parcelado tem 11 linhas (2x–12x) e o campo de prazo do parcelado.
  - `logAction` em salvar, desativar e apagar.
- [ ] **Step 4: Rodar e ver passar.** Bump e checagens.
- [ ] **Step 5: Commit** `git commit -m "Maquininhas: tela de cadastro com débito, crédito, parcelado, Pix e vale (t-maq)"`

---

### Task 3: Escolha da maquininha no pagamento do caixa

**Files:**
- Modify: `assets/js/vendas/pagamento.js`:
  - `comDadosDaForma`, linhas 29–31;
  - `openPaymentModal`: grade de formas na linha ~81, `selectPayMethod` e `addCurrentPayment` (~185–193), o caminho do Confirmar (~187+) e a parte da pendência (`splitDebtFromPayments`/linha 324).
- Modify: CSS das `.pay-*` (arquivo onde está `.pay-method-grid`).
- Test: `../auditoria-2026-11-03/e2e/t120-maquininhas-pagamento.js`

**Interfaces:**
- Consumes: `precisaMaquininha`, `maquininhasDoMetodo`, `opcoesDeParcelas`, `retratoMaquininha` e `rotuloMaquininha` (Task 1).
- Produces:
  - Pagamento em `tempPayments`: `{method, amount, maquininhaId?, parcelas?}`.
  - `comDadosDaForma(p)`: se `p.maquininhaId`, usa `retratoMaquininha(p.method, p.maquininhaId, p.parcelas||1)` e espalha os 5 campos. Se o retrato vier `null`, ou se não houver `maquininhaId`, mantém a regra atual (taxa já gravada no parcial, senão `taxaDaForma`).
  - Pendência paga junto: `recordDebtPaidWithSale` passa, a cada parte, a taxa e o prazo do retrato quando a parte tem `maquininhaId`.

- [ ] **Step 1: Escrever `t120-maquininhas-pagamento.js`.** Dados de partida: Stone e Itau da Task 1 (Stone faz débito, crédito à vista e 2x–3x, Pix; Itau só 6x).
  - Balcão R$ 40, forma Crédito:
    - aparece "Maquininha: Stone · Itau";
    - "Adicionar" sem escolher dá o toast "Escolha a maquininha." e não adiciona;
    - escolher Stone mostra "À vista · 2x · 3x" com À vista marcado;
    - escolher 3x e confirmar grava `payments[0]` com `maquininhaNome:'Stone'`, `parcelas:3`, `taxaPct:5.2` e `prazoDias:30`.
  - Débito: só a Stone faz, então ela já vem marcada (sem toque) e o pagamento grava `maquininhaId` da Stone com `taxaPct:1.2`.
  - Crédito escolhendo Itau: as opções são só "6x", já marcada. Grava `parcelas:6` e `taxaPct:7.9`.
  - Venda dividida: R$ 20 em débito (Stone) mais R$ 20 em crédito 6x (Itau). São 2 pagamentos, cada um com a sua maquininha e a sua taxa. A lista de partes mostra "Stone" e "Itau · 6x".
  - Dinheiro e Pix CNPJ (`pix_estatico`) não mostram a escolha.
  - Sem maquininhas (`state.maquininhas=[]`): Crédito não mostra a escolha e grava `taxaPct` da forma (como hoje), sem `maquininhaId`.
  - Pendência paga junto, em crédito Stone 2x: o `member_debt_entries` gravado tem `taxa_pct=4.5`.
  - Desativar a Stone depois da venda: a venda gravada continua com `maquininhaNome:'Stone'` e `taxaPct:5.2`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
  - A escolha aparece numa linha abaixo da grade de formas, só quando `precisaMaquininha(currentMethod().method)`.
  - Trocar de forma limpa a escolha (a não ser que só exista uma maquininha).
  - O Confirmar que adiciona sozinho o restante passa pela mesma validação.
  - A lista de partes mostra `rotuloMaquininha` ao lado da forma.
- [ ] **Step 4: Rodar e ver passar.** Rodar também `t108-taxa-pagamento.js`, `t42-pix-estatico.js` e `t63*`/`t64*`, que não podem regredir.
- [ ] **Step 5: Commit** `git commit -m "Pagamento: escolha da maquininha e das parcelas, taxa da maquininha gravada (t-maq)"`

---

### Task 4: Escolha da maquininha no garçom

**Files:**
- Modify: `assets/js/operacao/garcom.js`:
  - `gcRenderCharge` (~330), `gcSelectPay` (~357);
  - `gcBuildPayment` (~409);
  - o Cobrar (~439): exige a maquininha quando `precisaMaquininha`;
  - `gcFlow` ganha `maquininhaId` e `parcelas`.
- Modify: CSS das `.gc-pay-*`.
- Test: `../auditoria-2026-11-03/e2e/t121-maquininhas-garcom.js`

**Interfaces:**
- Consumes: helpers da Task 1; `comDadosDaForma` da Task 3 (o garçom fecha por `finalizeSale` → `comDadosDaForma`).
- Produces: `gcBuildPayment` devolve `{method, amount, maquininhaId?, parcelas?, …}`.

- [ ] **Step 1: Escrever `t121-maquininhas-garcom.js`** (garçom no celular, 390×844):
  - Cobrar em Crédito mostra os botões Stone e Itau. "Cobrar" sem escolher dá o toast "Escolha a maquininha." e nada fecha.
  - Stone + 2x fecha a comanda, e a venda tem `parcelas:2` e `taxaPct:4.5`.
  - Débito já vem com a Stone marcada.
  - Sem maquininhas: o fluxo fica igual ao de hoje.
  - Sem rolagem lateral em 390 px. Botões com pelo menos 44 px de altura. Captura para conferência visual.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar.** Rodar também os testes de garçom existentes (`grep -l gcRenderCharge e2e/t*.js`).
- [ ] **Step 5: Commit** `git commit -m "Garçom: escolha da maquininha ao cobrar (t-maq)"`

---

### Task 5: Conferência e planilha com maquininha + publicação

**Files:**
- Modify: `assets/js/gestao/conferencia.js`:
  - linhas (`conferenciaLinhasDoPeriodo`): campos `maquininhaId`, `maquininha` (`rotuloMaquininha`) e `maquininhaNome`;
  - filtro (~73 e ~127–133): `confEstado.maquininha`;
  - tabela e rodapé;
  - `conferenciaPlanilha`.
- Modify: `assets/js/sistema/novidades.js`, `docs/HANDOFF.md`.
- Test: `../auditoria-2026-11-03/e2e/t122-maquininhas-conferencia.js`

**Interfaces:**
- Consumes: pagamentos com o retrato (Task 3), `rotuloMaquininha` (Task 1).
- Produces: filtro com os valores `''` (Todas), `'__sem'` (Sem maquininha) e `<maquininhaId>`. As opções saem das maquininhas que aparecem nas linhas do período, desativadas inclusive, pelo nome gravado.

- [ ] **Step 1: Escrever `t122-maquininhas-conferencia.js`.** Seed do período:
  - venda em crédito Stone 3x R$ 100 (taxa 5.2);
  - venda em débito Itau R$ 50;
  - venda antiga em crédito sem maquininha R$ 20;
  - um pagamento estornado em Stone;
  - Itau desativada depois da venda.

  Checagens:
  - A coluna "Maquininha" mostra "Stone · 3x", "Itau" e "—".
  - O filtro tem "Todas", "Stone", "Itau" (mesmo desativada) e "Sem maquininha".
  - Filtrar Stone mostra 1 linha, e o rodapé soma bruto R$ 100,00, taxa R$ 5,20 e líquido R$ 94,80. O estornado não aparece nem soma.
  - "Sem maquininha" mostra só a venda de R$ 20. "Todas" mostra o total geral como antes.
  - Combinar o filtro de maquininha com o de forma funciona.
  - `conferenciaPlanilha()[0]` inclui `'Maquininha'` e `'Parcelas'`, e a linha da Stone tem `'Stone'` e `3`.
  - Estabelecimento sem nenhuma maquininha em nenhuma linha: sem filtro e sem coluna de maquininha (a tela fica como hoje).
  - Sem "NaN"/"undefined".
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Se o rodapé de somas do filtrado ainda não existir na Conferência, criar uma linha "Total filtrado: bruto · taxa · líquido".
- [ ] **Step 4: Rodar e ver passar.** Depois a bateria: `t107`–`t110`, `t118`–`t122`, `db/t-maquininhas-chave.js`; bump, `check-app` e `check-load-order`.
- [ ] **Step 5: Novidade e HANDOFF.**
  - Novidade "Maquininhas": onde fica (Financeiro › Maquininhas; escolha no pagamento e no garçom; coluna e filtro na Conferência). Permissão `pagamentos` para o cadastro; a escolha aparece para todos.
  - HANDOFF: estado da etapa e a ordem de publicação.
- [ ] **Step 6: Commit, push, PR.**
  - **Publicar só com "sim":** migration `20261208000000` + repair (copiar o `.sql` para a pasta principal, rodar o repair e apagar a cópia), depois merge, depois conferir o site.
  - Depois disso, o dono cadastra a Itaú (Rede) e a Stone com as taxas do contrato.
