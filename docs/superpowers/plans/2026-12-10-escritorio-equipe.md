# Ver como o escritório (equipe Commandah) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a conta da equipe Commandah (aal2) abre `?escritorio` e vê, só leitura, qualquer estabelecimento.

**Architecture:** 3 funções do banco passam a aceitar `sou_equipe()`; a página do escritório ganha o modo equipe
(faixa, sem campo de código, `cliente=` na URL); o `painel/` ganha o link na ficha.

**Tech Stack:** Postgres/Supabase (plpgsql), JS clássico sem build.

**Spec:** `docs/superpowers/specs/2026-12-10-escritorio-equipe-design.md`

## Global Constraints
- Equipe = `public.sou_equipe()` (já exige aal2). Nada de dono de estabelecimento, admin por PIN ou operador.
- Só leitura: equipe não aceita convite, não gera convite, não liga cliente.
- Migration nova `supabase/migrations/20270102050000_escritorio_equipe.sql`; `create or replace` com os mesmos `revoke/grant` das originais (20261205000000_escritorio_acesso.sql). Nunca editar migration aplicada.
- Português em código, UI e commits; `h`/`jsArg` para escapar; `node scripts/bump-version.js` depois de mexer em `assets/js`.
- Produção (migration, merge) só com "sim" do dono.

## Review Focus
- `?escritorio&cliente=` com tenant que não existe ou com HTML → ignora e usa o primeiro da lista (sem injetar).
- Equipe em aal1 com fator: pede o código; cancelar sai (mesmo fluxo de hoje do escritório).
- Conta que é membro de escritório E da equipe: segue como escritório (membro tem prioridade).
- Equipe com tenant inexistente em `_escritorio_pode` → `sem permissao`.
- Trocar de cliente rápido não mostra dado de outro (já protegido por `escLeitura`; não regredir).

---

### Task 1: Banco — equipe lê como escritório

**Files:**
- Create: `supabase/migrations/20270102050000_escritorio_equipe.sql`
- Test: `../auditoria-2026-11-03/db/t-escritorio-acesso.js` (casos novos; ator `eq` com linha em `equipe_commandah`)
- Test: `scripts/test-isolamento.js` (bloco novo depois de `checarCatalogo`)

**Interfaces:**
- Produces: `escritorio_eu()` → jsonb com chave nova `equipe boolean`; `escritorio_tenants()` → para equipe, todos de `tenant_owners` `[{tenant,nome}]` ordenados por nome; `_escritorio_pode(text)` aceita equipe se o tenant existe em `tenant_owners`.

- [ ] **Step 1: testes que falham** em `t-escritorio-acesso.js` (PREP ganha `auth.users` `eq` + `insert into equipe_commandah(user_id) values (eq)`):
  - `equipe aal2 lista todos`: `tenants('eq','aal2')` contém `t-a` e `t-b`.
  - `equipe aal2 lê vendas de qualquer tenant`: `select public.escritorio_vendas('t-b', date_trunc('month',now())::date)` não dá erro.
  - `equipe aal1 recusada`: `escritorio_tenants()` e `escritorio_vendas('t-a',…)` → `/sem permissao/`.
  - `equipe em tenant inexistente`: `escritorio_vendas('t-zz',…)` → `/sem permissao/`.
  - `escritorio_eu`: `eq` → `equipe=true, membro=false`; `ownerA` → `equipe=false`.
  - `equipe não aceita convite`: `escritorio_aceitar_convite(<código válido>)` como `eq` aal2 → erro.
  - `ownerB aal2, admin, op continuam recusados em t-a` (vendas e tenants).
- [ ] **Step 2:** `REPO=<worktree> bash db/up.sh > db/up.log 2>&1 </dev/null && node db/t-escritorio-acesso.js` → os casos novos FALHAM.
- [ ] **Step 3:** escrever a migration (as 3 funções; equipe primeiro, depois a regra de hoje sem mudança).
- [ ] **Step 4:** rodar de novo → todos ok; `node db/t-escritorio-leitura.js` segue verde.
- [ ] **Step 5:** `scripts/test-isolamento.js`: para `ownerB`, `adminB`, `semTenant` (aal2) — `escritorio_vendas('t-a', mês)` falha e `escritorio_tenants()` falha ou não contém `t-a`. Rodar `bash scripts/banco-teste/montar.sh && node scripts/test-isolamento.js` → 0 falhas.
- [ ] **Step 6:** commit `feat(banco): equipe Commandah vê como o escritório (só leitura)`.

### Task 2: Página do escritório — modo equipe

**Files:**
- Modify: `assets/js/sistema/escritorio.js` (`escritorioDecidir`, `escritorioMostrarPainel`, estilo da faixa no CSS do escritório)
- Modify: `ajuda/artigos.js` (artigo do escritório: linha "A equipe Commandah pode abrir esta página só para leitura, para ajudar no suporte."; `atualizado:'10/12/2026'`), `ajuda/index.html` `?v=`
- Test: `../auditoria-2026-11-03/e2e/t211-escritorio-equipe.js` (novo, no molde de `t116-escritorio-painel.js`)

**Interfaces:**
- Consumes: `escritorio_eu().equipe`, `escritorio_tenants()` da Task 1.

- [ ] **Step 1: teste que falha** `t211`: conta da equipe aal2 abre `/?escritorio&cliente=t-b` → vê texto "Vendo como o escritório (equipe Commandah) · só leitura", `#escCodigoNovo` não existe, `#escCliente` visível com `t-b` selecionado; `cliente=<img src=x>` → primeiro da lista, sem `<img>` no DOM; conta de dono → "Esta conta não é de escritório".
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar:
  - `escritorioDecidir`: `if(!eu.membro && !eu.equipe)` → TelaNaoE; equipe sem aal2 segue o mesmo caminho de fator/código do membro.
  - `escritorioMostrarPainel`: no modo equipe (`eu.equipe && !eu.membro`) faixa `<div class="esc-faixa-equipe" role="status">`, título "Equipe Commandah", sem `.esc-novo`, seletor sempre como `<select>`.
  - Na primeira abertura, `cliente` da URL vira `escEstado.tenant` só se estiver em `escTenants`.
  - `node scripts/bump-version.js`.
- [ ] **Step 4:** `t211` ok; `t115`, `t116`, `t117` seguem verdes; `node scripts/check-app.js` e `check-load-order.js` ok.
- [ ] **Step 5:** commit `feat(escritorio): equipe Commandah vê como o escritório`.

### Task 3: Painel — botão na ficha

**Files:**
- Modify: `painel/painel.js` (`telaFicha`, cartão "Uso"), `painel/index.html` `?v=` se houver
- Test: `../auditoria-2026-11-03/e2e/t188-painel-assinatura.js` (caso novo)

- [ ] **Step 1: teste que falha:** ficha do `t-a` tem `a` "Ver como o escritório" com `href` terminando em `/?escritorio&cliente=t-a` (tenant com `encodeURIComponent`), `target="_blank"`, `rel="noopener"`.
- [ ] **Step 2:** FAIL → implementar → PASS.
- [ ] **Step 3:** commit `feat(painel): Ver como o escritório na ficha`.

### Publicação
PR com as 3 tasks. Migration em produção e merge só com "sim" do dono (07:00 ou ok dele). Conferir no ar com a conta da equipe.
