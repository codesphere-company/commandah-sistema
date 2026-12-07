# Abertura mais leve — plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** da segunda abertura em diante, o aparelho baixa só o que mudou em configurações/cadastros (`app_data`), sócios e lançamentos de fiado.

**Architecture:** cópia por estabelecimento + visão (`visaoDoPapel`) no IndexedDB, num módulo novo `core/copia-local.js` (mesmo jeito do `core/vendas-cache.js`). `app_data` usa a coluna `version` que já existe; sócios e fiado ganham `updated_at` confiável (gatilho com hora do servidor) e leitura "desde". Qualquer erro ou contagem diferente = leitura completa, como hoje.

**Tech Stack:** JS clássico sem build (scripts globais, ordem em `index.html`), Supabase (Postgres + PostgREST + RPC), bancada `../auditoria-2026-11-03` (Playwright + fakesupa + Postgres local).

**Spec:** `docs/superpowers/specs/2026-12-07-abertura-leve-design.md`

## Global Constraints

- Sem npm/build no site; arquivo novo entra em `index.html` antes de `core/dados.js` e `core/caixa-multiaparelho.js`, com o mesmo `?v=`; depois `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- Código, comentários e textos em português; comentários citam "abertura leve (07/12)" com o porquê.
- Validade da cópia: 3 dias (`3*24*3600*1000`). Folga do cursor: 15 s. Formato `v:1`.
- `cantina2:users` nunca vai para a cópia.
- Banco sem as migrations (função antiga, coluna faltando) = leitura completa, sem erro na tela.
- Migration nova, nunca editar as aplicadas. Aplicar em produção só com o "sim" do dono.
- Bancada em paralelo: `BENCH_PG_PORT=54339 BENCH_PG_DATA=<scratchpad>/pgdata FAKE_PORT=54500 FAKE_STAFF_AUTH=1`.
- NOVIDADES (`assets/js/sistema/novidades.js`) + artigo em `ajuda/artigos.js` no mesmo PR.

## Review Focus

1. Sócio bloqueado/liberado em outro aparelho enquanto este estava fechado: depois da abertura com cópia, o bloqueio tem de bater com o servidor (t191 caso "fiado lançado fora").
2. Estorno de fiado feito em outro aparelho (só muda `reversed`): tem de chegar (t191 caso "estorno").
3. Mesmo aparelho usado por garçom e depois por admin: o admin não pode ver cadastro resumido do garçom (cópias por visão; t191 caso "outra visão").
4. Hora do celular errada: nada depende do relógio do aparelho para o cursor (cursor sempre vem de `updated_at` do servidor; t189 confere o gatilho).
5. Tela que mostra o histórico de estoque logo depois da abertura (relatório Entradas e Saídas, Histórico de Estoque, contagens em Insumos): tem de mostrar o histórico do servidor (t190 caso "histórico").

---

### Task 1: Banco — `updated_at` confiável e leitura "desde"

**Files:**
- Create: `supabase/migrations/20270101000000_abertura_leve.sql`
- Test: `../auditoria-2026-11-03/e2e/t189-abertura-banco.js`

**Interfaces:**
- Produces:
  - `members.updated_at` = `now()` em todo `update` (gatilho `trg_members_updated_at`, `before update`).
  - `member_debt_entries.updated_at timestamptz not null default now()`, gatilho `trg_member_debt_entries_updated_at` (`before update`, grava `now()`), backfill `greatest(created_at, coalesce(reversed_at, created_at), at)`, índice `(tenant_id, updated_at)`.
  - `members_list(p_id text default null, p_so_com_saldo boolean default false, p_desde timestamptz default null) returns setof public.members` — mesmo corpo da versão de `20261223000000_desempenho_banco.sql` + `and (p_desde is null or m.updated_at > p_desde)` nos dois ramos. Apagar a assinatura antiga de 2 parâmetros antes (`drop function public.members_list(text, boolean)`) e refazer os grants iguais aos atuais (conferir a migration original).
  - `members_total() returns bigint` — mesma checagem de tenant/papel da `members_list`, `count(*)` de `members` do tenant; `security definer`, `set search_path to ''`, grant para `authenticated`.

- [ ] **Step 1: Teste que falha** — `t189-abertura-banco.js` (molde do t186: `H.up(); seed();` e aplica a migration lendo o arquivo):
  - `update members set name='X' where id='m1'` com `updated_at` antigo → `updated_at` > hora antes do update.
  - insert em `member_debt_entries` → `updated_at` preenchido; `update ... set reversed=true` → `updated_at` cresce.
  - Como staff admin (`set local role authenticated` + claims do jeito que t186/t1xx fazem): `members_list(null,false, now() - interval '1 minute')` devolve só `m1` depois de mudar só `m1`; sem `p_desde` devolve os 3.
  - `members_total()` = 3; como cozinha → erro `sem permissao`.
  - `members_list(null, true)` (chamada antiga com 2 argumentos) continua funcionando.
- [ ] **Step 2:** rodar `node e2e/t189-abertura-banco.js <worktree>` → FALHA (arquivo de migration não existe).
- [ ] **Step 3:** escrever a migration.
- [ ] **Step 4:** rodar t189 → tudo ok. Rodar também `bash db/up.sh` com `REPO=<worktree>` (todas as migrations aplicam do zero).
- [ ] **Step 5:** commit `Banco: updated_at do servidor em sócios e fiado, members_list com p_desde`.

### Task 2: Módulo da cópia local + `app_data` por versão + estoque fora da abertura

**Files:**
- Create: `assets/js/core/copia-local.js`
- Modify: `index.html` (tag nova antes de `core/dados.js`), `assets/js/core/config.js:624` (`getMany`), `assets/js/core/dados.js:20-70` (`carregarDados`), leitores de `state.stockMovements` que **mostram** histórico (auditar: `gestao/relatorios.js`, `cadastros/insumos.js` `stockMovementList`/contagens, `cadastros/estoque-produto.js`, `gestao/notas-compra-nota.js`); quem só faz `unshift` + `save` não muda.
- Test: `../auditoria-2026-11-03/e2e/t190-abertura-cadastros.js`

**Interfaces:**
- Produces (global `CopiaLocal`):
  - `CopiaLocal.ler(item: string): Promise<object|null>` — item da chave `${tenantId}|${visao}|${item}`; null se não houver, `v!==1`, ou `salvoEm` > 3 dias.
  - `CopiaLocal.gravar(item: string, dados: object): void` — grava `{v:1, salvoEm, ...dados}` com atraso de 2 s (junta gravações).
  - `CopiaLocal.definirDono(tenantId: string, visao: string): void` — chamado em `carregarDados` depois de saber a visão; sem dono, `ler` devolve null e `gravar` não faz nada.
  - `CopiaLocal.apagarTudo(): Promise<void>`.
  - Banco IndexedDB próprio `commandah-copias` (não mexe no `commandah-vendas`). Sem IndexedDB = `ler` null, `gravar` nada.
  - `storageApi.getVersions(keys: string[]): Promise<{[key]: number}>` — `select key, version`.
  - Item `app_data` na cópia: `{ chaves: { [key]: { version, value } } }`.
- Consumes: `visaoDaSessao()` (core/dados.js), `atualizarMovimentosDoServidor()` (core/dados.js).

- [ ] **Step 1: Teste que falha** — `t190-abertura-cadastros.js`:
  - login admin, abrir (cópia criada); `page.reload()`; contar respostas de `app_data`: a 2ª abertura não traz `value` de `cantina2:products` (resposta < 2 KB no total de `app_data` fora `cantina2:users`).
  - mudar preço de um produto direto no banco (`update app_data set value=... where key='cantina2:products'`, a versão sobe pelo gatilho) → reload → `state.products` tem o preço novo.
  - `cantina2:users` nunca aparece no IndexedDB `commandah-copias` (ler pelo `page.evaluate`).
  - cópia com `salvoEm` de 4 dias atrás (escrever pelo `page.evaluate`) → reload baixa tudo (resposta de `app_data` com `value` de produtos).
  - "histórico": lançar movimento de estoque direto no blob do servidor → reload → abrir Histórico de Estoque → o movimento aparece.
  - igualdade: `JSON.stringify(state.products)` e `state.settings` iguais entre abertura sem cópia e com cópia.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** implementar `copia-local.js`, `getVersions`, e em `carregarDados`: tirar `stockMovements` de `keys` (deixar `state.stockMovements = []` e base vazia); com cópia, pedir versões, `getMany` só das chaves com versão diferente ou ausentes na cópia, juntar, regravar a cópia (sem `cantina2:users`, sem chave que falhou). Erro em versões = `getMany` de tudo, como hoje. Leitores que mostram histórico chamam `await atualizarMovimentosDoServidor()` antes de renderizar.
- [ ] **Step 4:** rodar t190 → ok; rodar t2, t13, t83, t186 (não podem piorar contra a main: comparar com a mesma execução na main).
- [ ] **Step 5:** `bump-version`, checks, commit `Abertura baixa só os cadastros que mudaram; estoque fora da abertura`.

### Task 3: Sócios e fiado só com o que mudou

**Files:**
- Modify: `assets/js/core/dados-socios.js:70-90` (`MembersStore.load`)
- Test: `../auditoria-2026-11-03/e2e/t191-abertura-socios.js`

**Interfaces:**
- Consumes: `CopiaLocal` (Task 2), `members_list(..., p_desde)` e `members_total()` (Task 1).
- Item `socios` na cópia: `{ cursorM, cursorE, membros: [linha do members_list], lancamentos: [linha de member_debt_entries] }`. Dependentes continuam lidos inteiros.
- Leitura com cópia: `members_list({p_desde: cursorM - 15 s})` + `member_debt_entries` com `updated_at > cursorE - 15 s` (paginado com `fetchAllRows`) + `members_total()` + contagem `head:true` de `member_debt_entries` do tenant. Contagem diferente da cópia, erro `PGRST202`/`42883`/coluna inexistente, ou qualquer erro = leitura completa (código de hoje) e cópia nova. Cursor = maior `updated_at` recebido.
- `refreshOne`/`refreshDebts` ficam iguais; `refreshOne` também atualiza a cópia (`CopiaLocal.gravar`).

- [ ] **Step 1: Teste que falha** — `t191-abertura-socios.js` com ≥1.500 sócios e ≥1.000 lançamentos gerados por SQL (`generate_series`):
  - 2ª abertura: resposta de `members_list` < 5 KB e de `member_debt_entries` < 5 KB.
  - "fiado lançado fora": inserir lançamento de R$ 50 para `m1` direto no banco (dívida recalculada pelo gatilho) → reload → `m1` com dívida 50 e bloqueado como na abertura sem cópia.
  - "estorno": `update member_debt_entries set reversed=true, reversed_at=now()` → reload → extrato mostra estornado.
  - "apagado de vez": `delete from members where id='m3'` → reload → `m3` some (contagem diferente → completa).
  - "outra visão": abrir como garçom, depois admin no mesmo aparelho → admin vê telefone de `m1` (cópia do garçom não é usada).
  - igualdade: `state.members` (com extratos) igual entre abertura sem e com cópia.
  - banco sem a migration (rodar a bancada sem aplicar 20270101): abre normal, lista completa.
- [ ] **Step 2:** rodar → FALHA.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** rodar t191 → ok; t84, t130, t181, t184 não pioram contra a main.
- [ ] **Step 5:** `bump-version`, checks, commit `Abertura baixa só sócios e lançamentos de fiado que mudaram`.

### Task 4: Apagar as cópias ao sair, medir, ajuda e PR

**Files:**
- Modify: `assets/js/core/estabelecimento.js:61` (`changeTenantSetup`), `assets/js/core/login.js:348` (a função de sair do estabelecimento — confirmar qual das duas chamadas de `signOut` em login.js é a do dono; a de `scope:'local'` na linha 276 é troca de sessão e não apaga), `assets/js/sistema/novidades.js`, `ajuda/artigos.js` (atualizar o artigo da cópia local das vendas do #541, `atualizado:'07/12/2026'`), `ajuda/index.html` (`?v=` se mudou ajuda.js/css), `docs/HANDOFF.md`.
- Test: `../auditoria-2026-11-03/e2e/t192-abertura-sair.js` e `e2e/medir-abertura.js` (já existe).

- [ ] **Step 1: Teste que falha** — t192: abrir (cópia criada), sair do estabelecimento → IndexedDB `commandah-copias` vazio; trocar aparelho (`changeTenantSetup`) → vazio.
- [ ] **Step 2:** rodar → FALHA. **Step 3:** chamar `CopiaLocal.apagarTudo()` nos dois lugares. **Step 4:** t192 ok.
- [ ] **Step 5: Medir** — `medir-abertura.js` na main e na branch, com o volume do t191: 2ª abertura < 100 KB fora `sales`. Anotar os números no PR.
- [ ] **Step 6:** NOVIDADES ("O sistema abre mais rápido: cada aparelho guarda os cadastros e baixa só o que mudou"), artigo da ajuda, HANDOFF (estado + migration a aplicar), bump, checks.
- [ ] **Step 7:** commit, push, PR com etiqueta `publicar-3h`? **Não**: o PR depende de migration — o robô recusa `supabase/`. Publicar à mão: aplicar migration com o "sim" do dono, depois merge na janela das 07:00.
