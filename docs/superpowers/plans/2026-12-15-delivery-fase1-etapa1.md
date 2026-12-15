# Delivery fase 1, etapa 1: banco, cores das empresas e tela da fila (plano)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar as tabelas do delivery e a tela Apps › Delivery no visual A, funcionando com pedidos de demonstração enquanto nenhuma plataforma está conectada.

**Architecture:** Migration nova com 5 tabelas (só leitura pelo front, escrita futura pela Edge Function). Arquivo novo `vendas/delivery-fila.js` com funções puras (agrupar, tempo, linha) e `renderDelivery()` que substitui a tela antiga. Sem plataforma ligada, a tela mostra os pedidos de exemplo da maquete com uma faixa "Demonstração".

**Tech Stack:** JS clássico sem build (escopo global), CSS com tokens, Postgres/Supabase (RLS), bancada Playwright em `../auditoria-2026-11-03/e2e`.

**Spec:** `docs/superpowers/specs/2026-12-15-delivery-fase1-design.md` (etapa 1). Maquete a copiar inteira: https://claude.ai/artifact/6zVNAW94REMWPxqcf7AYDG (aba A).

## Global Constraints

- Regras do `CLAUDE.md`: scripts clássicos, `h()`/`jsArg()` em todo dado, sem `style="..."` novo, sem `!important` novo, `node scripts/bump-version.js` após mexer em `assets/`.
- Skill `padrao-commandah`: só tokens; alvo de toque `--hit` (44 px); letra mínima 12 px; texto em português sem jargão.
- Cores das empresas (únicas cores fora dos tokens de status), iguais nos dois temas: `--c-plat-ifood:#EA1D2C` texto `#FFFFFF`; `--c-plat-99food:#FFDD00` texto `#111111`; `--c-plat-keeta:#3DD46E` texto `#111111`; `--c-plat-rappi:#FF441F` texto `#FFFFFF`.
- Grupos, nesta ordem: Aguardando aceite, Cliente pediu cancelamento, Em preparo, Pronto, Saiu para entrega.
- Status de `delivery_pedidos`: `novo`, `aceito`, `preparo`, `pronto`, `saiu`, `concluido`, `recusado`, `cancelado`.
- Prazo de aceite da plataforma: 5 min; rede de segurança padrão: 180 s (0 = desligada, de 60 a 240).
- Migration nova `supabase/migrations/20270108000000_delivery_fase1.sql`; não aplicar em produção sem o "sim" do dono.
- Ajuda (`ajuda/artigos.js`, `atualizado:'DD/MM/AAAA'`) e NOVIDADES no mesmo PR da tela.

## Review Focus

- Prazo de aceite já passado (pedido `novo` com `prazo_aceite` no passado): mostrar "0:00" em vermelho e o texto "prazo vencido", nunca tempo negativo.
- Pedido com item sem vínculo E pedido de cancelamento ao mesmo tempo: aparece só no grupo "Cliente pediu cancelamento", com o aviso de sem vínculo também.
- Nome de cliente ou item com HTML (`<b>`, aspas): sai escapado na linha e nos botões.
- Celular 390 px: nenhuma linha estoura a largura; botões ocupam a linha inteira.
- Venda antiga `type:'delivery'` ainda aberta (delivery manual de antes): continua acessível pelo grupo "Pedidos manuais antigos" com botão "Abrir", que chama `openDeliveryModal(id)`.

---

### Task 1: Banco do delivery

**Files:**
- Create: `supabase/migrations/20270108000000_delivery_fase1.sql`

**Interfaces:**
- Produces: tabelas `delivery_config`, `delivery_lojas`, `delivery_pedidos`, `delivery_eventos`, `delivery_vinculos` com os campos da seção "1. Banco" do spec; checks com os valores de status, `aceite in ('auto','manual')`, `rede_seg between 0 and 240` (0 ou ≥ 60), `vias between 1 and 3`, `sem_vinculo in ('aceitar','segurar')`, `plataforma in ('ifood','99food','keeta','rappi')`. Índices: `delivery_pedidos (tenant_id, criado_em desc)` e parcial `where status in ('novo','aceito','preparo','pronto','saiu')`.

- [ ] **Step 1:** Escrever a migration. RLS ligada nas 5 tabelas; `revoke all` de `public, anon, authenticated`; `grant select` + policy de leitura por estabelecimento só em `delivery_config`, `delivery_lojas`, `delivery_pedidos` e `delivery_vinculos`, copiando a forma da policy `print_jobs_select_por_papel` (papéis owner/admin/caixa; `delivery_pedidos` também cozinha). `delivery_eventos` sem leitura pelo front. Sem cron nesta etapa.
- [ ] **Step 2:** Rodar no banco local: `bash scripts/banco-teste/montar.sh` e depois `node scripts/test-isolamento.js`. Esperado: nenhuma FALHA; as tabelas novas aparecem na varredura.
- [ ] **Step 3:** Conferir à mão no banco local, como `authenticated` do estabelecimento A: `insert into delivery_pedidos ...` é recusado; `select` de pedido do estabelecimento B volta vazio.
- [ ] **Step 4:** Commit `feat(delivery): tabelas da fila de pedidos dos apps (etapa 1)`.

### Task 2: Cores das empresas e estilos da fila

**Files:**
- Modify: `assets/css/tokens.css` (bloco `:root`, depois de `--c-neutral-soft`)
- Modify: `assets/css/componentes.css` (fim do arquivo, seção `/* ===== DELIVERY (fila) ===== */`)

**Interfaces:**
- Produces: classes `.dlv-plat` + modificadores `.dlv-plat--ifood`, `--99food`, `--keeta`, `--rappi`; `.dlv-tempo` (+ `.dlv-tempo--urgente`); `.dlv-grupo--urgente` (borda `--c-danger` 2 px); `.dlv-aviso` (fundo `--c-warning-soft`, texto `--c-warning`); `.dlv-faixa-demo` (fundo `--c-info-soft`). Linha, grupo, cabeçalho e botões reaproveitam `ag-grupo`, `ag-gh`, `ag-row`, `ag-bt`, `ag-prim` do estilo C de `gestao/contas.js`.

- [ ] **Step 1:** Acrescentar os 4 tokens `--c-plat-*` e os 4 `--c-plat-*-texto` com os valores das Global Constraints, fora do bloco do tema escuro (iguais nos dois temas), com comentário `/* 15/12/2026: cor de cada empresa no nome (pedido do dono) */`.
- [ ] **Step 2:** Escrever as classes acima usando só tokens; medidas como na maquete A (bloco de tempo 84 px de largura, 72 px no celular).
- [ ] **Step 3:** Commit `feat(delivery): cores das empresas e estilos da fila`.

### Task 3: Funções puras da fila

**Files:**
- Create: `assets/js/vendas/delivery-fila.js` (marcador `/* ============ DELIVERY: FILA DOS APPS ============ */`)
- Modify: `index.html` (tag do arquivo novo logo depois de `vendas/delivery.js`, mesmo `?v=`)
- Test: `../auditoria-2026-11-03/e2e/t244-delivery-fila-puro.js` (node puro, carrega o arquivo com `vm` como os testes puros existentes)

**Interfaces:**
- Produces:
  - `DLV_GRUPOS`: array `[{id:'novo',nome:'Aguardando aceite'},{id:'cancel',nome:'Cliente pediu cancelamento'},{id:'preparo',nome:'Em preparo'},{id:'pronto',nome:'Pronto'},{id:'saiu',nome:'Saiu para entrega'}]`.
  - `dlvGrupoDe(p) -> 'novo'|'cancel'|'preparo'|'pronto'|'saiu'|null`: `cancel` quando `p.cancel_pedido_ate` está preenchido e o status é `aceito|preparo|pronto`; `aceito` cai em `preparo`; `concluido|recusado|cancelado` → `null`.
  - `dlvAgrupar(pedidos) -> [{id,nome,pedidos,total}]`: só grupos com pedido, na ordem de `DLV_GRUPOS`, `total` somado em centavos.
  - `dlvRelogio(ateIso, agoraMs) -> {texto:'m:ss', vencido:boolean}`: nunca negativo (`'0:00'`, `vencido:true`).
  - `DLV_PLATAFORMAS`: `{ifood:'iFood','99food':'99Food',keeta:'Keeta',rappi:'Rappi'}`.
  - `DLV_DEMO`: os 7 pedidos de exemplo da maquete, no formato das colunas de `delivery_pedidos` (`prazo_aceite` relativo a `Date.now()` na hora de montar).

- [ ] **Step 1: Teste que falha**

```js
check('cancelamento vence o grupo', dlvGrupoDe({status:'preparo', cancel_pedido_ate:'2026-12-15T12:00:00Z'}) === 'cancel');
check('cancelamento com item sem vínculo fica em cancel', dlvGrupoDe({status:'aceito', cancel_pedido_ate:'2026-12-15T12:00:00Z', itens:[{nome:'X', product_id:null}]}) === 'cancel');
check('aceito vai para em preparo', dlvGrupoDe({status:'aceito'}) === 'preparo');
check('concluído some da fila', dlvGrupoDe({status:'concluido'}) === null);
const g = dlvAgrupar([{status:'novo',total:61.8},{status:'novo',total:32.5},{status:'saiu',total:52}]);
check('ordem e totais', g.map(x=>x.id).join() === 'novo,saiu' && g[0].total === 94.3);
check('relógio', dlvRelogio('2026-12-15T12:02:14Z', Date.parse('2026-12-15T12:00:00Z')).texto === '2:14');
const v = dlvRelogio('2026-12-15T11:59:00Z', Date.parse('2026-12-15T12:00:00Z'));
check('prazo vencido não fica negativo', v.texto === '0:00' && v.vencido === true);
```

- [ ] **Step 2:** `node ../auditoria-2026-11-03/e2e/t244-delivery-fila-puro.js .` → FALHA (funções não existem).
- [ ] **Step 3:** Implementar as funções e constantes da seção Interfaces.
- [ ] **Step 4:** Rodar de novo → todos `ok`. Rodar `node scripts/check-app.js` e `node scripts/check-load-order.js` → sem erro.
- [ ] **Step 5:** Commit `feat(delivery): regras da fila (grupos, relógio, demonstração)`.

### Task 4: Tela Apps › Delivery (visual A)

**Files:**
- Modify: `assets/js/vendas/delivery-fila.js` (render)
- Modify: `assets/js/vendas/delivery.js` (remover a `renderDelivery` antiga, linhas 4–12; manter `openDeliveryModal` e o resto)
- Modify: `assets/js/core/config.js:121` (tirar `'Delivery'` de `MODULOS_EM_CONSTRUCAO`)
- Test: `../auditoria-2026-11-03/e2e/t245-delivery-fila-tela.js` (FAKE_STAFF_AUTH, capturas em `out-delivery-fila/`)

**Interfaces:**
- Consumes: Task 3 inteira; classes da Task 2; `ag-*` de `gestao/contas.js`.
- Produces: `renderDelivery()` (nome mantido: `core/navegacao.js:446` chama); `dlvCarregar() -> Promise<{lojas, pedidos, demo:boolean}>` (lê `delivery_lojas` e `delivery_pedidos` do dia; sem loja ligada → `demo:true` e `DLV_DEMO`); `dlvAcao(id, acao)` que nesta etapa só mostra `toast('Disponível quando uma plataforma estiver conectada.')`.

- [ ] **Step 1: Teste que falha** (t245, abrindo Apps › Delivery na bancada sem loja ligada):

```js
check('faixa de demonstração', await page.isVisible('.dlv-faixa-demo'));
check('5 grupos na ordem', (await page.$$eval('.ag-grupo h3', e => e.map(x => x.textContent))).join('|') === 'Aguardando aceite|Cliente pediu cancelamento|Em preparo|Pronto|Saiu para entrega');
check('iFood em vermelho', await page.$eval('.dlv-plat--ifood', e => getComputedStyle(e).backgroundColor) === 'rgb(234, 29, 44)');
check('aguardando com borda urgente', await page.isVisible('.dlv-grupo--urgente'));
check('nome escapado', !(await page.$('.ag-grupo b.injetado')));   // pedido demo extra com cliente '<b class="injetado">x</b>' injetado pelo teste
check('390 sem rolar de lado', await page.evaluate(() => document.documentElement.scrollWidth <= 390));  // após setViewportSize 390x844
check('manual antigo acessível', await page.isVisible('text=Pedidos manuais antigos'));  // com uma venda type:'delivery' aberta no state
```

- [ ] **Step 2:** `FAKE_STAFF_AUTH=1 node e2e/t245-delivery-fila-tela.js <repo>` → FALHA.
- [ ] **Step 3:** Implementar o render copiando a aba A da maquete inteira: cabeçalho "Delivery"; barra com as plataformas (pílula na cor + "ligado"), pílula do modo de aceite, botões "Pedidos do dia" e "Configurar" (este abre `toast` nesta etapa); 4 números do dia; grupos; linha com tempo, `#código · cliente`, itens, pílulas (plataforma, pagamento, quem entrega), aviso de sem vínculo, valor e botões da Global Constraint de cada grupo; grupo extra "Pedidos manuais antigos" no fim quando houver venda `type:'delivery'` aberta sem `origem`. Relógio dos grupos urgentes atualiza a cada 1 s só enquanto a tela está aberta (`setInterval` limpo ao sair da tela).
- [ ] **Step 4:** Rodar t245 → todos `ok`. Olhar as 4 capturas (1366 e 390, claro e escuro) ao lado da maquete A e de Contas a Receber: mesmo cabeçalho, mesma barra, mesmos grupos.
- [ ] **Step 5:** `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js` → sem erro. Commit `feat(delivery): fila de pedidos no visual A (demonstração)`.

### Task 5: Ajuda, NOVIDADES e PR

**Files:**
- Modify: `ajuda/artigos.js` (artigo `delivery-fila`, `atualizado:'15/12/2026'` ou a data do PR)
- Modify: `assets/js/sistema/novidades.js`

- [ ] **Step 1:** Artigo para quem opera: o que é a fila, os 5 grupos, o que cada botão faz, que a conexão com iFood, 99Food e Keeta está chegando e que hoje a tela mostra um exemplo. Caminho `[[Apps › Delivery]]`.
- [ ] **Step 2:** Entrada em NOVIDADES no mesmo tom.
- [ ] **Step 3:** `node scripts/bump-version.js` e checagens → sem erro. Commit `docs(delivery): ajuda e novidades da fila`.
- [ ] **Step 4:** Abrir o PR com o link da maquete e as capturas. Não fazer merge nem aplicar a migration sem o "sim" do dono.
