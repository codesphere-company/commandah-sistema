# Modelo da ficha por impressora — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada impressora pode ter a própria ficha (ou usar o Padrão), com tamanho da observação, preço na linha e separação de produtos configuráveis.

**Architecture:** `settings.ticketConfig` continua sendo o Padrão; `ticketConfig.porImpressora[chave]` guarda o modelo próprio. Uma função nova escolhe o modelo da impressora, e quem monta texto de impressão (ficha, comprovante, comanda) passa a impressora até `buildTicketText`. A tela de `impressao/ficha.js` ganha abas.

**Tech Stack:** JS clássico sem build (escopo global), Supabase `settings`.

**Spec:** `docs/superpowers/specs/2026-12-04-ficha-por-impressora-design.md`

## Global Constraints

- Nada muda numa impressora sem modelo próprio: com `porImpressora` vazio, o texto gerado é byte a byte igual ao de hoje.
- Chave da impressora: `chaveCorteImpressora(ip, osName)` (ficha.js).
- Valores novos e padrões: `tamanhoObs` e `tamanhoObsPedido` ∈ `normal|alto|grande`, padrão `normal`; `precoLinha` ∈ `nao|total|detalhe`, padrão `total`; `separarProdutos` booleano, padrão `false`.
- "Detalhado" = `10 x 8,00 = 80,00` (sem `×` na térmica: `stripAccentsForPrint` não conhece o caractere; usar `x`).
- `precoLinha` só vale onde hoje sai preço (`showPrices`).
- UI, comentários e commits em português; escape com `h`/`jsArg`; depois de mexer em `assets/js`: `node scripts/bump-version.js`.

## Review Focus

- Impressora apagada ou renomeada com modelo próprio salvo: a entrada sobra em `porImpressora`, mas não pode quebrar a tela (só aparecem abas de impressoras que existem).
- Duas impressoras com a mesma chave (mesmo IP): uma aba só, como no corte de hoje.
- Impressora sem IP e sem osName (chave vazia): sem aba e sempre no Padrão.
- Caixa que redireciona a ficha (`deviceCaixaPrinter`) imprime com o modelo da impressora de destino, não o da estação.
- Cupom da NFC-e e teste de impressão continuam com o corte certo da impressora personalizada.

---

### Task 1: Modelo por impressora na montagem da ficha

**Files:**
- Modify: `assets/js/impressao/ficha.js` (fichaConfig ~58, buildTicketLines ~119, corteDaImpressora ~225, ticketLinesToEscPos ~235, buildTicketText ~269)
- Modify: `assets/js/impressao/impressao-automatica.js:521` e `:591`
- Modify: `assets/js/vendas/comandas.js:841` e `:915`
- Test: `scripts/teste-ficha-impressora.js` (novo; node puro com `vm`, não entra no `index.html`)

**Interfaces:**
- Produces:
  - `fichaConfig(raw)` passa a devolver também `tamanhoObs`, `tamanhoObsPedido`, `precoLinha` e `separarProdutos`. Com `raw` = Padrão, devolve também `porImpressora` (objeto `{chave: raw}` cru, só chaves não vazias).
  - `fichaConfigDaImpressora(imp)` → modelo normalizado: `fichaConfig(porImpressora[chave])` se existir, senão `fichaConfig()`. `imp` nulo → `fichaConfig()`.
  - `buildTicketText(who, cota, local, estacao, items, orderNumber, columns, escPos, payLines, footer, imp)`: `imp` opcional no fim.
  - `buildTicketLines(..., cfg)` sem mudança de assinatura.

- [ ] **Step 1: teste que falha.** `scripts/teste-ficha-impressora.js` carrega `assets/js/impressao/ficha.js` num `vm` com stubs mínimos (`state={settings:{ticketConfig:{...}},impressoras:[],users:[],complementos:[],products:[]}`, `h`, `fmt` = `'R$ '+n.toFixed(2).replace('.',',')`, `itemQtyLabel` = `it=>it.qty+'x'`, `kitchenItemNote` = `it=>it.obs||''`, `kitchenItemExtras` = `()=>[]`, `obsPedidoDe` = `()=>''`, `opcoesJuntoDoNome` = `()=>null`, `estacaoLabel` = `x=>x`, `currentUser=null`, `stripAccentsForPrint` = identidade, `NUL_PLACEHOLDER='\x01'`). Asserções:
  1. Sem `porImpressora`, `buildTicketText(..., 48, true, null, '', impCozinha)` === `buildTicketText(..., 48, true)` (o mesmo de hoje).
  2. Com `porImpressora['10.0.0.5'] = { tamanhoObs:'grande' }` e `impCozinha={ip:'10.0.0.5'}`, a linha `OBS:` de `buildTicketLines` com `fichaConfigDaImpressora(impCozinha)` tem `size===2`; com outra impressora, `size===1`.
  3. `precoLinha:'detalhe'`, estação `caixa`, item `{qty:10, price:8}`: existe linha com valor `10 x R$ 8,00 = R$ 80,00`. `'nao'`: nenhuma linha de preço por item (o TOTAL continua). `'total'`: `R$ 80,00`.
  4. `separarProdutos:true` com 2 itens: há um `{sep:'-'}` entre eles.
  5. `corteDaImpressora(texto, '10.0.0.5', '')` com modelo próprio `corte:'bema'` termina em `'\x1Bm'`.
- [ ] **Step 2:** `node scripts/teste-ficha-impressora.js` → FAIL (`fichaConfigDaImpressora is not defined`).
- [ ] **Step 3: implementar em `ficha.js`.**
  - Em `fichaConfig`: os 4 campos com os padrões do Global Constraints. `porImpressora` só é lido do Padrão.
  - `buildTicketLines`: obs do item com `size`/`tall` de `c.tamanhoObs` (bold continua true), obs do pedido com `c.tamanhoObsPedido`; linha de preço segue `c.precoLinha`; `sep('-')` entre produtos se `c.separarProdutos`.
  - `buildTicketText(..., imp)`: `cfg = imp ? fichaConfigDaImpressora(imp) : undefined`, repassado a `buildTicketLines` e `ticketLinesToEscPos`. O fim do papel continua o do Padrão (`fichaFimDoPapel()`) para `corteDaImpressora` trocar.
  - `corteDaImpressora`: modelo próprio da chave → usa `{modo:próprio.corte, linhas:próprio.corteLinhas}` (campo novo `corteLinhas`, 0–15, padrão `FICHA_CORTE_LINHAS[corte]`); senão o `cortePorImpressora` de hoje. O "sem GS !" do modo `bema` continua.
- [ ] **Step 4: chamadores passam a impressora.** `impressao-automatica.js:521` passa `imp`; `:591` (prévia) usa `fichaConfigDaImpressora(imp)` como `cfg` quando houver; `comandas.js:841` passa `imp`; `comandas.js:915` (janela "Imprimir aqui") fica no Padrão.
- [ ] **Step 5:** `node scripts/teste-ficha-impressora.js` → PASS; `node scripts/check-app.js` e `node scripts/check-load-order.js` → sem erros.
- [ ] **Step 6: commit** `Ficha: modelo próprio por impressora na impressão`.

### Task 2: Tela com abas (Padrão + impressoras)

**Files:**
- Modify: `assets/js/impressao/ficha.js` (bloco "Tela: Configurações › Impressoras › Modelo da ficha", ~276–375)
- Modify: `assets/css/componentes.css` só se faltar estilo para as abas (reaproveitar abas existentes do sistema; procurar `role="tablist"` / `.tabs` antes)

**Interfaces:**
- Consumes: `fichaConfig`, `fichaConfigDaImpressora`, `chaveCorteImpressora`, `paperColumns`.
- Produces: estado da tela `fichaAba` (`''` = Padrão, ou chave da impressora); `fichaDraft` passa a ser `{ padrao, porImpressora }`.

- [ ] **Step 1:** abas no topo do bloco: `Padrão` + uma por impressora com chave não vazia (sem repetir chave, como `fichaCortesHtml`), subtítulo "usa o Padrão" ou "ficha própria". Trocar de aba não perde o rascunho.
- [ ] **Step 2:** aba de impressora no Padrão: aviso "Esta impressora usa o Padrão", botão **Personalizar esta impressora** (copia o Padrão para `porImpressora[chave]`) e o seletor de corte dela (o `cortePorImpressora` de hoje, só daquela impressora).
- [ ] **Step 3:** aba de impressora personalizada (e aba Padrão): o editor de hoje, mais os controles novos no bloco Produtos ("Tamanho da observação do item", "Tamanho da observação do pedido", "Preço na linha": Não mostrar / Total da linha / Detalhado (10 x 8,00 = 80,00), "Linha separando os produtos"). A compatibilidade e o corte ficam dentro da aba. Na impressora personalizada: **Copiar de** (select com Padrão e as outras personalizadas) e **Voltar a usar o Padrão** (pede confirmação com `openModal`, não `confirm()`).
- [ ] **Step 4:** a prévia usa o modelo da aba e a largura do papel da impressora (`paperColumns(imp)`); na aba Padrão continua o seletor 80/58 mm. O exemplo de comprovante ganha um item com `qty:10` para mostrar o preço na linha.
- [ ] **Step 5:** `saveTicketConfig` grava o Padrão + `porImpressora` (sem as chaves de impressoras que voltaram ao Padrão); `fichaReset` reseta só a aba aberta.
- [ ] **Step 6:** checks (`check-app`, `check-load-order`) e conferir no Chrome (localhost, tela Configurações › Impressoras): trocar de aba, personalizar, mudar o tamanho da obs, conferir a prévia, salvar, recarregar e ver que ficou.
- [ ] **Step 7: commit** `Ficha: tela com uma aba por impressora`.

### Task 3: Novidades, versão e PR

**Files:**
- Modify: `assets/js/sistema/novidades.js` (entrada nova no topo, `id:'2026-12-04-ficha-por-impressora'`, `onde:'Configurações › Impressoras › Modelo da ficha'`, `perms:['config-sistema']`)
- Modify: arquivos com `?v=` (via `node scripts/bump-version.js`)

- [ ] **Step 1:** entrada em NOVIDADES: "Ficha diferente para cada impressora" + "Observação maior e preço total na linha".
- [ ] **Step 2:** `node scripts/bump-version.js`, checks de novo.
- [ ] **Step 3:** commit, push, PR (sem merge; publicar só com ok do dono, às 03:00).
