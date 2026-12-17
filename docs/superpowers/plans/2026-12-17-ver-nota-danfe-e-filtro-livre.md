# Ver nota de compra (DANFE) e filtro livre no escritório — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** abrir qualquer nota de compra com XML como folha DANFE (tela cheia, Baixar XML / Baixar PDF) no sistema e no painel do escritório, e liberar o filtro De/Até do escritório para qualquer período, com as contas em aberto seguindo o vencimento.

**Architecture:** um arquivo novo `assets/js/fiscal/danfe.js` lê o XML com `DOMParser`, monta a folha e abre a camada; o PDF sai pela impressão do navegador (CSS `@media print` só com a folha). O sistema lê o XML de `notas_entrada` (RLS); o escritório usa a RPC que já existe `escritorio_compra_arquivo(p_tenant, p_nota)` (devolve `{ xml, recibo }`). **Sem migration.**

**Tech Stack:** JS clássico sem build (escopo global), CSS com tokens, bancada Playwright em `../auditoria-2026-11-03/e2e` (harness + seed + fakesupa).

**Spec:** `docs/superpowers/specs/2026-12-17-ver-nota-danfe-e-filtro-livre-design.md` (corrigir na Tarefa 5: a RPC nova não é necessária).

## Global Constraints
- Maquete aprovada: artboard B de https://claude.ai/artifact/AomW4YdS34j5XbFXMxa6Eb (barra `--navy` com "‹ Voltar", título "NF-e nº · fornecedor", Baixar XML secundário, Baixar PDF primário; folha branca A4 centralizada).
- Só tokens `var(--c-...)`/`--navy`; nada de cor fixa, exceto a folha (branco/preto do papel).
- Todo texto do XML passa por `h()`; nada de `innerHTML` com dado cru.
- Comentários citam `t-danfe` (17/12/2026) com o porquê.
- Depois de mexer em `assets/js`/`assets/css`: `node scripts/bump-version.js`; checar `node scripts/check-app.js` e `node scripts/check-load-order.js`.
- Ajuda (`ajuda/artigos.js`, `atualizado:'17/12/2026'`) e NOVIDADES no mesmo PR.
- Publicar (merge) só às 07:00 ou com "sim" do dono.

## Review Focus
1. XML de NFC-e (modelo 65), sem `dest`, sem `cobr`, sem `protNFe` (amostras `nfce65-sem-dest`, `nfe55-sem-cobr`, `nfe55-sem-protocolo`): a folha abre com "—" nos campos ausentes, sem erro.
2. XML quebrado (`quebrado.xml`) ou vazio: aviso "Não deu para ler esta nota." e Baixar XML continua funcionando.
3. Nota com muitos itens (60+): a folha cresce e a impressão pagina (cabeçalho da tabela repete), nada cortado.
4. Escritório troca de cliente enquanto o XML carrega: a resposta velha é descartada (mesmo padrão de `escVerArquivo`).
5. Período de 2 anos no filtro: aviso "Período longo, pode demorar." e leitura em lotes de 3 meses sem travar a tela; voltar para "Mês" cancela o aviso.

---

### Task 1: `fiscal/danfe.js` — ler XML, montar a folha, abrir e imprimir

**Files:**
- Create: `assets/js/fiscal/danfe.js` (marcador `/* ============ DANFE (VER NOTA) ============ */`)
- Modify: `index.html` (tag logo depois de `assets/js/fiscal/nfce-comanda.js`, antes de `gestao/notas-compra.js`)
- Modify: `assets/css/componentes.css` (bloco `.danfe-*` + `@media print`)
- Test: `../auditoria-2026-11-03/e2e/t250-danfe-ler.js`

**Interfaces:**
- Produces:
  - `danfeLer(xml: string) -> Nota | null` — `null` se não for NF-e/NFC-e válida. `Nota = { chave, modelo, numero, serie, emissao, natureza, tipo, protocolo, protocoloEm, emit:{nome,fantasia,cnpj,ie,fone,endereco}, dest:{nome,doc,ie,endereco}|null, dups:[{numero,vencimento,valor}], tot:{bc,icms,bcst,st,ipi,frete,seguro,desconto,outros,produtos,nota}, itens:[{codigo,nome,ncm,cst,cfop,un,qtd,unit,total,icms}], info }` (strings já sem namespace; números como Number; ausente = `''`/`0`/`[]`).
  - `danfeHtml(n: Nota) -> string` — só a folha (`<article class="danfe-folha">…</article>`), seções na ordem da maquete B.
  - `danfeAbrir(xml: string, opcoes?: { titulo?: string, nomeArquivo?: string }) -> void` — camada tela cheia `#danfeCamada` com barra (Voltar, título, Baixar XML, Baixar PDF); Esc e Voltar fecham; XML ilegível → `toast('Não deu para ler esta nota.')` e abre só a barra com Baixar XML.
  - `danfeBaixarXml(xml, nome)` e `danfeImprimir(titulo)` (troca `document.title` para `NFe-<numero>-<fornecedor>` durante `window.print()` e devolve depois).

- [ ] **Step 1: teste que falha** — `t250-danfe-ler.js` abre o app, lê as amostras de `notas-entrada/amostras/` e no `page.evaluate`:
  - `nfe55-duplicatas.xml`: `danfeLer(x).chave.length === 44`, `dups.length >= 2`, `itens.length > 0`, `tot.nota > 0`.
  - `nfe55-sem-cobr.xml`: `dups.length === 0`; `nfe55-sem-protocolo.xml`: `protocolo === ''`; `nfce65-sem-dest.xml`: `modelo === 65 && dest === null`.
  - `quebrado.xml` e `''`: `danfeLer(...) === null`.
  - `danfeHtml` de um XML com `<xProd>&lt;img src=x onerror=alert(1)&gt;</xProd>` não cria `<img>` (conta `querySelectorAll('img')` após inserir num div).
  - `danfeAbrir(x)` cria `#danfeCamada` com botões "Baixar XML" e "Baixar PDF"; `Escape` remove a camada.
  - Captura `danfe-1366.png` e `danfe-390.png`.
- [ ] **Step 2:** rodar `BENCH_PG_PORT=54389 FAKE_PORT=54489 REPO=<wt-ver-nota> node e2e/t250-danfe-ler.js` → FALHA (`danfeLer is not defined`).
- [ ] **Step 3:** implementar `danfe.js` + CSS + tag no `index.html`. Ler por `getElementsByTagNameNS('*', tag)` (XML com namespace da NF-e). `@media print`: esconder tudo menos `.danfe-folha`, `@page { size: A4; margin: 8mm }`, `thead { display: table-header-group }`. Celular: folha com rolagem horizontal dentro da camada.
- [ ] **Step 4:** rodar o teste → PASSA; `node scripts/check-app.js` e `node scripts/check-load-order.js` → ok.
- [ ] **Step 5:** commit `feat(danfe): ler XML da nota e montar a folha DANFE`.

### Task 2: Sistema — botão "Ver nota" na nota de compra

**Files:**
- Modify: `assets/js/gestao/notas-compra-nota.js` (`notaCompraHtml`, linha do `.ncn-cab` ~344; função nova `ncnVerNota(chave)`)
- Test: `../auditoria-2026-11-03/e2e/t251-ver-nota-sistema.js`

**Interfaces:**
- Consumes: `danfeAbrir(xml, { titulo, nomeArquivo })` (Task 1).
- Produces: `ncnVerNota(chave: string) -> Promise<void>` (global, `singleFlight('ncnVerNota', …)`).

- [ ] **Step 1: teste que falha** — seed de uma nota `brasilnfe` com o XML `nfe55-duplicatas.xml` e uma `sem_nota`; abrir Notas de compra, abrir a nota: botão `[data-ver-nota]` "Ver nota" visível no `.ncn-cab`; clicar abre `#danfeCamada` com o nome do emitente; na `sem_nota` o botão não existe. Sem rede (fakesupa devolve erro): `toast` com `NC_FORA_DO_AR`, sem camada.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** `ncnVerNota` lê `supabaseClient.from('notas_entrada').select('xml').eq('chave', chave).limit(1)` só no clique; título `NF-e <numero> · <fornecedor>`; botão só quando `n.origem !== 'sem_nota'`.
- [ ] **Step 4:** rodar → PASSA; t95 e t96 continuam verdes.
- [ ] **Step 5:** commit `feat(notas-compra): Ver nota abre a folha DANFE`.

### Task 3: Escritório — "Ver nota" na aba Compras

**Files:**
- Modify: `assets/js/sistema/escritorio.js` (célula Arquivo ~linha 781-784; função nova `escVerNota(nota)`)
- Test: `../auditoria-2026-11-03/e2e/t252-ver-nota-escritorio.js`

**Interfaces:**
- Consumes: `danfeAbrir` (Task 1); RPC existente `escritorio_compra_arquivo({ p_tenant, p_nota })` → `{ xml, recibo }`.
- Produces: `escVerNota(nota: string) -> Promise<void>` (`singleFlight('escArquivo', …)`, mesmo nome de trava de `escVerArquivo`).

- [ ] **Step 1: teste que falha** — escritório (membro aal2) com compra `temXml`: botão `[data-ver-nota]` "Ver nota" no lugar de "Ver XML"; clicar abre `#danfeCamada`; Baixar XML dentro baixa `NFe<chave>.xml`. Trocar de cliente antes da resposta (atrasar a RPC no fakesupa) → nenhuma camada abre. Equipe Commandah também abre.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** `escVerNota` copia o padrão de `escVerArquivo` (guarda `tenant`, descarta se mudou, `escSemPermissao` → `escritorioVoltarEntrada`, sem rede → `toast(ESC_SEM_REDE)`), depois `danfeAbrir(r.data.xml, { titulo:'NF-e · ' + fornecedor, nomeArquivo:'NFe' + chave })`. Remover o botão "Ver XML" (o download fica na camada); `escVerArquivo(…,'xml')` some se ninguém mais usar.
- [ ] **Step 4:** rodar → PASSA; t116 e t239 continuam verdes.
- [ ] **Step 5:** commit `feat(escritorio): Ver nota na aba Compras`.

### Task 4: Escritório — período livre e contas em aberto pelo vencimento

**Files:**
- Modify: `assets/js/sistema/escritorio.js` (`ESC_MAX_DIAS` l.265 e a checagem l.357; comentários l.261 e l.286; `escLerPeriodo` l.460-468; `escFiltrar` l.601; `escAbertasHtml` ~l.930-942)
- Test: `../auditoria-2026-11-03/e2e/t237-escritorio-filtro.js` (guardar cópia `.antes-t-danfe` antes de mexer)

**Interfaces:**
- Produces: `escLerEmLotes(meses: string[], ler: (m) => Promise<any>, lote = 3) -> Promise<any[]>` (mesma ordem de `meses`).

- [ ] **Step 1: testes que falham** (em t237):
  - De `2026-01-01` até `2026-12-31` aceito (antes: aviso 62 dias); aparece `Período longo, pode demorar.`; as contas pagas de jan e dez aparecem.
  - Período de 2 meses: sem aviso.
  - Com a chave Editar ligada, contas em aberto com vencimento fora do período somem; sem vencimento continuam; texto da ajuda vira `Contas ainda não pagas com vencimento no período (as sem vencimento aparecem sempre). Para dar baixa, toque em Editar e marque Pago.`; total do título soma só as visíveis.
  - Filtro Forma escolhido: em aberto com `forma` diferente some (sem forma continua).
- [ ] **Step 2:** rodar t237 → FALHA nos casos novos.
- [ ] **Step 3:** apagar `ESC_MAX_DIAS` e a checagem; período > 12 meses → `escFiltroAviso('Período longo, pode demorar.')` sem bloquear; `escLerPeriodo` usa `escLerEmLotes(meses, m => escLerMes(tenant, m, so))`; `escAbertasHtml(dados, filtro)` filtra por `vencimento` em `[de, ate]` e por forma.
- [ ] **Step 4:** rodar t237, t116, t236, t238, t239 → PASSAM.
- [ ] **Step 5:** commit `feat(escritorio): filtro de qualquer período e contas em aberto pelo vencimento`.

### Task 5: Ajuda, novidades, versão e spec

**Files:**
- Modify: `ajuda/artigos.js` (artigo de Notas de compra: "Ver nota e baixar o PDF"; artigo do escritório: Ver nota + filtro livre), `ajuda/index.html` (`?v=` se mexer em css/js da ajuda), `assets/js/sistema/novidades.js` (entrada 17/12, `onde:'Notas de compra'`, `perms:['insumos','contas']` (mesma permissão do menu Notas de compra)), `docs/superpowers/specs/2026-12-17-…-design.md` (tirar a RPC nova, citar `escritorio_compra_arquivo`), `index.html` via `node scripts/bump-version.js`.

- [ ] **Step 1:** escrever os textos (caminho `[[Produtos › Notas de compra]]`, passos curtos; PDF = "toque em Baixar PDF e escolha Salvar como PDF").
- [ ] **Step 2:** `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js` → ok; rodar t250, t251, t252, t237 de novo → PASSAM.
- [ ] **Step 3:** capturas 1366 e 390 da camada no sistema e no escritório, conferir com a maquete B.
- [ ] **Step 4:** commit `docs(ajuda): Ver nota e filtro livre do escritório`; abrir PR (rascunho) com as capturas.
