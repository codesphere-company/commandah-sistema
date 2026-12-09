# Sistema em app.commandah.com.br: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o sistema abre em `https://app.commandah.com.br`, e cada aparelho que abrir `commandah.com.br` leva sozinho o que guarda no navegador e passa para o endereço novo.

**Architecture:** o mesmo Worker da Cloudflare atende os dois endereços. No antigo, `mudar-endereco.js` monta um pacote com todo o localStorage e as três bases do IndexedDB e o entrega por `postMessage` a `receber.html`, aberto num iframe escondido do endereço novo. Os dois são do mesmo site, então o navegador não separa o armazenamento. Só troca de endereço depois que as contagens conferem.

**Tech Stack:** JS puro em scripts clássicos (sem build), Cloudflare Workers com arquivos estáticos (`wrangler.jsonc`, `_headers`), Edge Functions em Deno, bancada Playwright em `../auditoria-2026-11-03/e2e`.

**Spec:** `docs/superpowers/specs/2026-12-09-app-subdominio-design.md`

## Global Constraints

- Endereço novo: `https://app.commandah.com.br`. Origens antigas: `https://commandah.com.br` e `https://www.commandah.com.br`.
- Continuam no endereço antigo, sem mudança: `/publico/*`, `cardapio.html`, `pagar.html`, `/ajuda/`. Nenhuma dessas páginas carrega `mudar-endereco.js`.
- `postMessage` sempre com origem exata, nunca `*`. O `receber.html` confere `event.origin` contra as duas origens antigas.
- Bases do IndexedDB levadas: `commandah-fila` (loja `pendentes`), `commandah-copias` (loja `copias`), `commandah-vendas` (loja `copias`), todas na versão 1.
- Chave que já existe no endereço novo não é sobrescrita.
- Marca no endereço antigo depois da mudança: `localStorage['commandah:mudouPara'] = 'app'`.
- Socorro: `?ficar` na URL do endereço antigo desliga tudo.
- Texto do log no endereço novo: `Aparelho mudou para app.commandah.com.br`.
- Regras do CLAUDE.md: scripts clássicos, `node scripts/bump-version.js` depois de mexer em `assets/`, checagens `check-app.js` e `check-load-order.js`, comentários em português citando a tarefa (`t-app`), Central de Ajuda e Novidades no mesmo PR da mudança visível.
- Mudança na meta CSP do `index.html` e deploy de Edge Function: só com ok do dono. Publicação: 07:00 ou com ok do dono.

## Review Focus

1. **Aparelho no meio de uma venda quando a mudança dispara:** nada pode trocar de página com janela aberta, carrinho com item não enviado ou pagamento na maquininha. A regra é `podeDerrubarAgora()`, e o teste `ocioso` está na Task 3.
2. **A mesma entrada da fila nos dois endereços**, mesmo estabelecimento e mesma chave: juntar dois pedaços de diferença é perigoso. Nesse caso o aparelho não muda e registra o erro. Isso desvia do "soma" do spec; o spec é atualizado na Task 2. O teste `fila-conflito` está na Task 2.
3. **Cópia grande no IndexedDB:** o pacote pode ter alguns MB. `postMessage` aguenta objetos estruturados. O teste `copia-grande`, com 5 MB, está na Task 3.
4. **Sessão do Supabase renovada no endereço antigo depois da entrega:** com a marca gravada, o redirecionamento acontece no `<head>`, antes do `boot.js`. O teste `marca-redireciona-antes` está na Task 3.
5. **Link com parâmetro** (`?escritorio`, `#...`): o endereço novo precisa receber o mesmo `search` e `hash`. O teste `escritorio-junto` está na Task 3.

---

### Task 1: endereço novo no ar, sem mudar nada para o clube (etapa 1)

**Files:**
- Modify: `wrangler.jsonc` (rota `{"pattern":"app.commandah.com.br","custom_domain":true}`)
- Modify: `supabase/functions/_shared/cors.ts:16` (`SITES_OFICIAIS` ganha `"https://app.commandah.com.br"`)
- Modify: `supabase/functions/mensalidade/index.ts:22` (`SITE = "https://app.commandah.com.br/"`)
- Modify: `.github/workflows/publicar-cloudflare.yml:57` (confere a versão também em `https://app.commandah.com.br/`)
- Modify: `assets/js/sistema/escritorio-dono.js:36,70`, `assets/js/sistema/escritorio.js:143`, `painel/painel.js:330` (textos "abra app.commandah.com.br")
- Modify: `CLAUDE.md` (endereço oficial do sistema)
- Modify: `infra/grafana/config.alloy` e `infra/grafana/painel-geral.json` (sonda também em `https://app.commandah.com.br/`)
- Test: rodar a bancada com `APP_URL=https://app.commandah.com.br/`

**Interfaces:**
- Produces: o sistema funciona em `https://app.commandah.com.br/`, e as funções aceitam essa origem.

- [ ] **Step 1: Rodar a bancada no endereço novo, antes de mudar o código**
Run: `cd ../auditoria-2026-11-03 && APP_URL=https://app.commandah.com.br/ timeout 580 node e2e/t2-fluxos.js ../wt-app-sub`
Expected: 29/29. A bancada intercepta o endereço, então já passa. Isso prova que o front não depende do nome do endereço.
- [ ] **Step 2: Fazer as mudanças dos arquivos listados**
- [ ] **Step 3: Teste das funções:** `deno test supabase/functions/_shared/` (se houver teste de `cors.ts`) ou `deno check supabase/functions/_shared/cors.ts supabase/functions/mensalidade/index.ts`. Expected: sem erro.
- [ ] **Step 4: Checagens:** `node scripts/bump-version.js && node scripts/check-app.js && node scripts/check-load-order.js`. Expected: `OK` nas duas checagens.
- [ ] **Step 5: Regressão:** `APP_URL=https://app.commandah.com.br/ FAKE_STAFF_AUTH=1 node e2e/t132-colaborador-acesso.js ../wt-app-sub` e `t2-fluxos.js` sem FAKE. Expected: 0 falhas.
- [ ] **Step 6: Commit e PR "etapa 1"**
```bash
git add wrangler.jsonc supabase/functions/_shared/cors.ts supabase/functions/mensalidade/index.ts .github/workflows/publicar-cloudflare.yml assets painel index.html CLAUDE.md
git commit -m "feat(endereco): sistema também em app.commandah.com.br (etapa 1)"
```
- [ ] **Step 7: Passos do dono e da publicação.** Fazer em ordem e conferir cada um antes do seguinte.
  1. O dono acrescenta `app.commandah.com.br` no widget do Turnstile.
  2. Com o "sim" do dono, Auth do Supabase: Site URL `https://app.commandah.com.br` e as duas origens antigas nas Redirect URLs.
  3. Com o "sim" do dono, deploy de todas as funções que usam `_shared/cors.ts`, mais a `mensalidade`.
  4. Merge do PR e conferência de `https://app.commandah.com.br/`: login por PIN, uma venda, impressão e WhatsApp.

### Task 2: página receptora `receber.html`

**Files:**
- Create: `receber.html`
- Modify: `_headers` (bloco `/receber.html`)
- Test: `../auditoria-2026-11-03/e2e/t211-mudanca-endereco.js` (criado aqui; a Task 3 acrescenta casos)

**Interfaces:**
- Consumes: mensagem `{ tipo:'commandah-mudanca', versao:1, local:{[chave]:string}, bases:{[nomeBase]:[[chave, valor], …]} }` vinda de uma das origens antigas.
- Produces: resposta para `event.origin`: `{ tipo:'commandah-mudanca-ok', local:Number, bases:{[nomeBase]:Number}, conflitos:[String] }`.
  - `local` e `bases` contam o recebido: o que foi gravado mais o que foi mantido porque já existia.
  - `conflitos` lista as chaves de `commandah-fila` que já existiam no novo.
  - Com conflito, **nada** é gravado: a gravação é tudo ou nada.
  - Quando grava, também grava `localStorage['commandah:chegouDe'] = new Date().toISOString()`.

- [ ] **Step 1: Teste que falha.** O `t211` serve o REPO nos dois endereços (rota extra em `page.ctx.route('https://app.commandah.com.br/**')`, igual à do harness). Abre `https://commandah.com.br/` e cria o iframe de `receber.html` à mão. Casos:
  - `receber-grava`: envia `local:{'commandah:caixaDoAparelho':'cx1','cantina2:theme':'light'}` e `bases:{'commandah-copias':[['t-a',{x:1}]]}`. A resposta tem `local===2`, `bases['commandah-copias']===1` e `conflitos` vazio. No endereço novo, `localStorage['commandah:caixaDoAparelho']==='cx1'`, a cópia existe e `commandah:chegouDe` está gravado.
  - `nao-sobrescreve`: com o novo já em `cantina2:theme='dark'`, depois do envio continua `'dark'` e `local===2`.
  - `fila-conflito`: o novo já tem `commandah-fila` com a chave `t-a:sales`. Enviar a mesma chave responde `conflitos:['t-a:sales']` e nada mais muda no novo.
  - `outra-origem`: uma página em `https://outro.test/` manda o pacote. Não há resposta e nada é gravado.
- [ ] **Step 2: Rodar.** `APP_URL=https://commandah.com.br/ node e2e/t211-mudanca-endereco.js ../wt-app-sub receber`. Expected: FALHA, porque a página não existe.
- [ ] **Step 3: Implementar `receber.html`.**
  - Página sem o app, só com `<script>` inline.
  - CSP na meta: `default-src 'none'; script-src 'sha256-<hash>'`. Hash do script com `openssl dgst -sha256 -binary | base64`.
  - Abre as bases com `indexedDB.open(nome, 1)` e cria a loja no `onupgradeneeded`, igual a `copia-local.js:16`.
- [ ] **Step 4: `_headers`.** Acrescentar:
```
/receber.html
  ! X-Frame-Options
  ! Content-Security-Policy
  Content-Security-Policy: frame-ancestors https://commandah.com.br https://www.commandah.com.br
```
  Teste `headers` no `t211`: lê o `_headers`. O bloco `/*` continua com `DENY` e `'none'`, e o bloco `/receber.html` existe com as três linhas.
- [ ] **Step 5: Rodar.** Mesmo comando. Expected: os 5 casos `ok`.
- [ ] **Step 6: Commit.** `git commit -m "feat(endereco): página receptora da mudança de endereço"`

### Task 3: mudança automática no endereço antigo

**Files:**
- Create: `assets/js/core/mudar-endereco.js` (tag logo depois de `core/fila-envio.js` no `index.html`)
- Modify: `index.html`, que ganha duas coisas:
  - um `<script>` inline no `<head>`, logo depois da linha 9 (desvio do github.io), com o redirecionamento cedo;
  - `frame-src https://app.commandah.com.br` na meta CSP, com ok do dono.
- Test: `t211-mudanca-endereco.js`, casos novos

**Interfaces:**
- Consumes: `FilaEnvio.haPendencia()` e `FilaEnvio.enviar()` (`core/fila-envio.js:131`), `podeDerrubarAgora()` (`core/avisos.js:511`), `logAction(texto)` (`gestao/logs.js:19`), `currentUser`, `reportClientError(message, source, line, col, stack)` (`core/navegacao.js:222`).
- Produces (globais):
  - `const MUDANCA = { DESTINO:'https://app.commandah.com.br', ORIGENS:['https://commandah.com.br','https://www.commandah.com.br'], BASES:{'commandah-fila':'pendentes','commandah-copias':'copias','commandah-vendas':'copias'}, TEMPO_MS:15000, INTERVALO_MS:30000 }`
  - `mudancaVale(): boolean`: está numa das origens antigas e sem `ficar` no `search`.
  - `async mudancaMontarPacote(): {tipo, versao, local, bases}`
  - `async mudancaEnviar(pacote): {tipo, local, bases, conflitos} | null`: `null` quando o tempo acaba.
  - `mudancaConfere(pacote, resposta): boolean`: contagens iguais e `conflitos` vazio.
  - `async mudancaTentar(): 'mudou' | 'esperando' | 'falhou'`: tem trava própria contra duas tentativas ao mesmo tempo.
  - `mudancaRegistrarChegada(): void`: roda no endereço novo. Com `commandah:chegouDe` e `currentUser`, chama `logAction('Aparelho mudou para app.commandah.com.br' + detalhe)` e apaga a marca. O `detalhe` é `' (Caixa 1)'` ou `' (TV)'`, conforme `commandah:caixaDoAparelho` e `commandah:monitorFixo`.
- Script do `<head>`: se a origem é antiga, não tem `ficar` e `localStorage['commandah:mudouPara']==='app'`, então `location.replace(MUDANCA.DESTINO + '/' + location.search + location.hash)`. Fica inline e duplica as constantes, porque roda antes de qualquer arquivo.

- [ ] **Step 1: Testes que falham** (casos novos no `t211`; com `MUDANCA.TEMPO_MS=1000` no teste):
  - `muda-completo`: entra com dono e PIN no antigo e grava `commandah:caixaDoAparelho='cx1'`, `commandah:monitorFixo='scz'` e uma cópia em `commandah-copias`. Depois de `await mudancaTentar()`:
    - a URL fica `https://app.commandah.com.br/`;
    - no novo, as duas chaves e a cópia estão iguais;
    - no antigo, `commandah:mudouPara==='app'`.
  - `fila-pendente-sem-internet`: com uma venda na fila e o Supabase bloqueado na rota, `mudancaTentar()` devolve `'esperando'` e a URL não muda. Com a rota liberada, a próxima tentativa devolve `'mudou'`.
  - `ocioso`: com `openModal('x','y')` aberto, devolve `'esperando'`.
  - `resposta-errada`: com `receber.html` trocado na rota por uma página que responde `local:0`, devolve `'falhou'`, a URL fica no antigo e não grava `mudouPara`.
  - `sem-resposta`: com `receber.html` trocado por página vazia, devolve `'falhou'` depois de cerca de 1 s.
  - `ficar`: em `https://commandah.com.br/?ficar`, `mudancaVale()===false` e nada muda.
  - `marca-redireciona-antes`: com `mudouPara=app` gravado, `goto` no antigo cai em `https://app.commandah.com.br/`. Nenhuma chamada a `ezfoymdesmarpunmixbs.supabase.co` sai com `Origin: https://commandah.com.br`.
  - `escritorio-junto`: com a marca, `https://commandah.com.br/?escritorio#x` cai em `https://app.commandah.com.br/?escritorio#x`.
  - `paginas-ficam`: `https://commandah.com.br/pagar.html` e `/cardapio.html` continuam no antigo, mesmo com a marca.
  - `chegada-no-log`: depois de `muda-completo` e do login no novo, `state.logs` tem `Aparelho mudou para app.commandah.com.br (Caixa 1)`.
  - `copia-grande`: uma cópia de 5 MB em `commandah-copias` chega inteira (o tamanho confere).
- [ ] **Step 2: Rodar.** `APP_URL=https://commandah.com.br/ node e2e/t211-mudanca-endereco.js ../wt-app-sub`. Expected: FALHA nos casos novos.
- [ ] **Step 3: Implementar `mudar-endereco.js`, o script do `<head>` e a CSP.**
  - No antigo: `setInterval(mudancaTentar, MUDANCA.INTERVALO_MS)`, mais uma tentativa 5 s depois de `afterLogin()`.
  - No novo: `mudancaRegistrarChegada()` no mesmo ciclo.
  - Ordem dentro de `mudancaTentar`:
    1. confere `mudancaVale` e `podeDerrubarAgora()`;
    2. se `FilaEnvio.haPendencia()`, chama `await FilaEnvio.enviar()` e devolve `'esperando'` se ainda houver pendência;
    3. monta, envia, confere;
    4. grava `mudouPara` e chama `location.replace`.
  - Falha chama `reportClientError('mudança de endereço: ' + motivo)`.
- [ ] **Step 4: Rodar.** Mesmo comando. Expected: todos `ok`.
- [ ] **Step 5: Regressão no antigo, com a mudança desligada pela rota de teste.** `t2-fluxos`, `t55` (sem FAKE), `t132`, `t26` e `t208` com `APP_URL=https://commandah.com.br/?ficar`. O harness precisa aceitar o `search`; se não aceitar, usar `localStorage` com `ficar`. Expected: 0 falhas.
- [ ] **Step 6: Commit.** `git commit -m "feat(endereco): aparelhos mudam sozinhos para app.commandah.com.br (etapa 2)"`

### Task 4: Ajuda, Novidades e PR da etapa 2

**Files:**
- Modify: `ajuda/artigos.js`: artigo "O sistema mudou de endereço", com `atualizado:'DD/MM/AAAA'`. Diz o que acontece, o que conferir e o `?ficar`.
- Modify: `ajuda/index.html` (`?v=`)
- Modify: `assets/js/sistema/novidades.js`: entrada no topo, `perms` vazio (vale para todos).

- [ ] **Step 1: Escrever os textos para quem opera:**
  - o endereço novo é app.commandah.com.br;
  - o aparelho muda sozinho;
  - se algo faltar, avisar o administrador.
- [ ] **Step 2: Checagens.** `bump-version.js`, `check-app.js` e `check-load-order.js`. Expected: `OK`.
- [ ] **Step 3: Rodar `t211` inteiro mais a regressão da Task 3.** Expected: 0 falhas.
- [ ] **Step 4: Commit e PR "etapa 2"**, com o pedido de ok para a CSP no corpo.
- [ ] **Step 5: Publicação às 07:00** com o painel de erros aberto. Depois, conferir no log quais aparelhos mudaram e se cada um ficou com caixa, TV e impressora.

### Fora deste plano

A etapa 3, com o site de vendas na raiz e a versão leve da mudança, depende do site de vendas. Ela vira um plano próprio, que exige confirmar antes que o envio da fila não duplica venda.
