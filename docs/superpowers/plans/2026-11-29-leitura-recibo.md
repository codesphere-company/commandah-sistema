# Ler recibo na Compra sem nota — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Botão "Ler recibo" na Compra sem nota que lê o QR do cupom (SEFAZ-PR) ou a foto (Gemini grátis) e preenche os campos para a dona conferir.

**Architecture:** Edge Function nova `recibo-ler` (Deno) com duas ações (`sefaz`, `foto`), autenticação no padrão `caller()` da `notas-entrada`, limite diário numa tabela nova `recibo_leituras`. A tela (`gestao/notas-compra-sem-nota.js`) lê o QR no aparelho com `BarcodeDetector`, chama a função e preenche `compraSemNota` com selos de origem.

**Tech Stack:** JS sem build; Supabase Edge Functions (Deno/TS); Postgres; Gemini API (Google AI Studio, plano grátis); bancada `../auditoria-2026-11-03` (função real com APIs falsas).

**Spec:** `docs/superpowers/specs/2026-11-29-leitura-recibo-design.md`

## Global Constraints

- Sem build; scripts clássicos globais; `node scripts/bump-version.js` + `node scripts/check-app.js` + `node scripts/check-load-order.js` depois de mudar `assets/js`.
- Português em código, comentários, UI e commits; comentários citam `t-recibo` e o porquê; escape com `h`/`jsArg`; ações que gravam passam por `singleFlight`.
- Nada é salvo sem a dona confirmar; campo não lido fica vazio (exceção única: item sem quantidade entra com `qtd` 1 e selo "confira").
- `valor` do item = total da linha. Unidade mapeada para `CSN_UNIDADES`; desconhecida → `UN`.
- Secret `GEMINI_API_KEY` (já gravado). Modelo por env `GEMINI_MODEL`, padrão `gemini-3.5-flash-lite`. URL da API por env `GEMINI_API_URL` (padrão a oficial) para a bancada usar a falsa.
- SEFAZ: só host `fazenda.pr.gov.br` ou `www.fazenda.pr.gov.br`, `http`/`https`, caminho `/nfce/qrcode`, parâmetro `p`; timeout 10 s; base por env `SEFAZ_PR_BASE` só para a bancada.
- Limite padrão 60 leituras por IA por estabelecimento por dia (env `RECIBO_LIMITE_DIA`); conta toda chamada ao Gemini (falha e recusa inclusive); SEFAZ não conta.
- A função não guarda a imagem. Chave nunca no site, no chat nem no repo.
- Migration, deploy e merge só com "sim" do dono. NOVIDADES na publicação.
- Bancada sempre com `REPO=C:/Users/fabri/Documents/commandah/commandah-sistema/.claude/worktrees/escritorio`.

## Review Focus

- Foto grande (celular de 12 MP) não pode estourar: a versão para a IA é reduzida a 2000 px antes de enviar (teste na Task 2).
- Gemini devolve JSON fora do esquema, vazio ou com números como texto ("12,50"): a função normaliza ou responde `falha`, nunca quebra a tela (teste na Task 1).
- URL de QR maliciosa (outro host, `fazenda.pr.gov.br.evil.com`, `@`, porta) é recusada sem fetch (teste na Task 1).
- Colaborador de outro estabelecimento ou sem `contas`/`insumos` recebe 401/403 (teste na Task 1).
- Leitura chegando depois que a dona já digitou campos: a tela pergunta antes de sobrescrever o que ela digitou (teste na Task 2).

---

### Task 1: Função `recibo-ler` + tabela `recibo_leituras`

**Files:**
- Create: `supabase/migrations/20261204000000_recibo_leituras.sql`
- Create: `supabase/functions/recibo-ler/index.ts`
- Create: `supabase/functions/recibo-ler/sefaz.ts` (fetch + parser do HTML do DANFE NFC-e)
- Create: `supabase/functions/recibo-ler/gemini.ts` (chamada e normalização)
- Test (bancada, fora do repo): `e2e/t111-recibo-funcao.js`, `e2e/gemini-falsa.js`, `e2e/sefaz-falsa.js` (+ um HTML de exemplo de DANFE NFC-e montado à mão no formato do portal)

**Interfaces:**
- Produces (HTTP POST, corpo JSON, `Authorization: Bearer <jwt>`):
  - `{ acao:'sefaz', url:string }` → `{ origem:'sefaz', emitente:{nome,documento}, numero, serie, data:'AAAA-MM-DD', itens:[{nome,unidade,qtd,valor}], total, chave }` | `{ erro:'url_invalida'|'sem_itens' }`
  - `{ acao:'foto', imagem:'data:image/jpeg;base64,...' }` → `{ origem:'foto', tipo:'nfce'|'nfe'|'recibo'|'outro', emitente:{nome,documento}, numero, data, itens:[{nome,unidade,qtd,valor,unitario}], total, forma_pagamento, chave }` (campos não lidos = `null`) | `{ erro:'limite'|'falha'|'imagem_invalida' }`
  - 401 sem usuário válido; 403 sem `contas`/`insumos`.
  - Tabela `recibo_leituras(tenant_id text, dia date, quantidade int, primary key(tenant_id,dia))`, RLS ligada, sem grant a `anon`/`authenticated` (só service role); função SQL `recibo_leitura_contar(p_tenant text, p_limite int) returns boolean` (incrementa e diz se ainda cabe), `security definer`, `search_path ''`, execute só `service_role`.

- [ ] **Step 1: Confirmar a API do Gemini** na documentação oficial (aistudio.google.com/docs, referência da API): endpoint e corpo para imagem inline base64 + texto + resposta JSON com esquema, header `x-goog-api-key`. Registrar no relatório a URL lida e o formato escolhido. Escrever `gemini.ts` só contra o formato documentado.
- [ ] **Step 2: Escrever `t111-recibo-funcao.js`** (modelo: `e2e/t94-notas-entrada-funcao.js`, função real com APIs falsas), checagens:
  - sem token → 401; colaborador sem `contas` nem `insumos` → 403; dono de outro estabelecimento não lê (limite contado no tenant certo).
  - `sefaz` com HTML de exemplo → emitente, data, 3 itens com `valor` = total da linha, total; HTML sem itens → `sem_itens`; URLs `https://evil.com/nfce/qrcode?p=x`, `https://fazenda.pr.gov.br.evil.com/nfce/qrcode?p=x`, `https://user@fazenda.pr.gov.br/nfce/qrcode?p=x`, `https://fazenda.pr.gov.br:8443/nfce/qrcode?p=x`, `https://www.fazenda.pr.gov.br/outra?p=x` → `url_invalida` sem nenhuma requisição à SEFAZ falsa.
  - `foto` com Gemini falso devolvendo recibo válido → campos normalizados (`"12,50"` → 12.5; unidade "kg" → `KG`; "bandeja" → `UN`); Gemini devolvendo texto não-JSON, JSON vazio ou HTTP 429 → `{erro:'falha'}`; imagem não-JPEG/PNG ou > 8 MB → `imagem_invalida` (sem chamar o Gemini e sem contar).
  - Limite: com `RECIBO_LIMITE_DIA=2`, a 3ª leitura → `limite` e o Gemini falso recebeu só 2 chamadas; chamada com falha também conta.
  - A imagem não aparece em nenhuma tabela depois da leitura.
- [ ] **Step 3: Rodar e ver falhar** — `REPO=<worktree> bash db/up.sh > db/up.log 2>&1 </dev/null; FAKE_STAFF_AUTH=1 REPO=<worktree> node e2e/t111-recibo-funcao.js <worktree>`; Expected: FALHA (função inexistente).
- [ ] **Step 4: Implementar** migration, `index.ts` (CORS de `_shared/cors.ts`, `caller()` copiado do padrão da `notas-entrada` com `donoSessaoOk` e `tem_permissao`), `sefaz.ts` (allowlist por `new URL()`; parser tolerante; sem itens → `sem_itens`), `gemini.ts` (prompt: ler só o escrito, vazio quando não der, valores com ponto, data AAAA-MM-DD, classificar o tipo; normalização dos números e unidades).
- [ ] **Step 5: Rodar e ver passar**; rodar também `t94-notas-entrada-funcao.js` (o `_shared` não pode regredir).
- [ ] **Step 6: Commit** `git add supabase/migrations/20261204000000_recibo_leituras.sql supabase/functions/recibo-ler && git commit -m "Função recibo-ler: QR da SEFAZ-PR e foto pelo Gemini, com limite diário (t-recibo)"`

---

### Task 2: Botão "Ler recibo" na Compra sem nota

**Files:**
- Modify: `assets/js/gestao/notas-compra-sem-nota.js` (bloco "Foto do recibo" ~linhas 92–97, `csnReduzirFoto` ~132, novas funções)
- Modify: `assets/css/` (só se precisar de classe para os selos; seguir o padrão dos `.hub-pill`)
- Test (bancada): `e2e/t112-recibo-tela.js`

**Interfaces:**
- Consumes: respostas da Task 1 (via `supabaseClient.functions.invoke('recibo-ler', { body })`).
- Produces:
  - `csnLerRecibo(input)` — handler do `<input type="file" accept="image/*" capture="environment">` do botão "Ler recibo" (passa por `singleFlight`).
  - `csnLerQr(arquivo) -> Promise<string|null>` — `BarcodeDetector` (`qr_code`) na imagem original via `createImageBitmap`; sem API ou sem QR → `null`.
  - `csnReduzirFoto(arquivo, ladoMax=1280)` ganha o parâmetro opcional `ladoMax` (o anexo continua 1280; a IA recebe 2000).
  - `csnAplicarLeitura(r)` — preenche `compraSemNota` (fornecedor casado por documento com `csnFornecedores()`, senão `novo.nome/documento`), número, data, itens, e guarda `compraSemNota.origem = { campo: 'sefaz'|'foto'|'confira' }` para os selos.

- [ ] **Step 1: Escrever `t112-recibo-tela.js`** (função `recibo-ler` simulada na fakesupa ou pela função real com Gemini falso — escolher a que a bancada já suporta e dizer no relatório), checagens:
  - Botão "Ler recibo" visível para quem tem `insumos`; o input tem `capture="environment"`.
  - Resposta `sefaz` → fornecedor existente casado pelo CNPJ; itens preenchidos; selo "da SEFAZ" nos campos.
  - Resposta `foto` tipo `recibo` → selo "lido da foto — confira"; item sem `qtd` entra com 1 e selo "confira"; total lido ≠ soma dos itens → aviso com os dois valores.
  - Resposta `foto` tipo `nfe` → aviso "Isto é nota fiscal de mercadoria: use Importar XML" e nenhum campo alterado.
  - `erro:'limite'` e `erro:'falha'` → aviso "preencha à mão", foto continua anexada.
  - Campos já digitados pela dona → pergunta antes de sobrescrever; "Não" mantém o que ela digitou.
  - Foto de 4000×3000 → a imagem enviada à função tem lado maior ≤ 2000 px; o anexo ≤ 1280 px.
  - Sem `BarcodeDetector` (apagado no `page.evaluate`) → vai direto para `acao:'foto'`.
  - Nada é gravado em `notas_entrada` até apertar Salvar.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** as funções acima e o fluxo: QR de NFC-e do PR → `sefaz`; `sem_itens`/`url_invalida`/sem QR → `foto` (reduzida a 2000 px); a foto lida vira `compraSemNota.recibo` (versão 1280, `reciboMudou=true`).
- [ ] **Step 4: Rodar e ver passar**; rodar também `t98-compra-sem-nota-banco.js` e `t99-compra-sem-nota-tela.js` (sem regressão; se o t99 já falhar na `main` por causa da captura, mostrar a evidência).
- [ ] **Step 5: Commit** `git commit -am "Compra sem nota: botão Ler recibo com QR da SEFAZ e leitura da foto (t-recibo)"`

---

### Task 3: Novidade + HANDOFF

**Files:**
- Modify: `assets/js/sistema/novidades.js` (entrada `2026-11-29-ler-recibo` no topo; perms `contas`, `insumos`; onde: Produtos › Estoque e Financeiro › Notas de compra › Compra sem nota)
- Modify: `docs/HANDOFF.md` (estado: construído no branch `feat/leitura-recibo`, não publicado; publicação = migration `20261204000000` + repair `--remote` → deploy `recibo-ler --no-verify-jwt` → merge; SEFAZ confirmada só com o primeiro cupom real)

- [ ] **Step 1:** escrever a novidade e o HANDOFF; `node scripts/bump-version.js`, `check-app`, `check-load-order`.
- [ ] **Step 2:** rodar `t111`, `t112`, `t98`, `t99` uma vez.
- [ ] **Step 3: Commit** `git commit -am "Novidade e HANDOFF da leitura de recibo (t-recibo)"`. Não fazer push; publicação é do controlador com "sim".
