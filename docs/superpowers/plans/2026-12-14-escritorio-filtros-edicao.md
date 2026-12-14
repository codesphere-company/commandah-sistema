# Painel do escritório: filtros, forma e edição — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Barra de filtro (período, forma, caixa) em todas as abas do painel `?escritorio`, Entrou/Saiu por forma no Dia a dia, forma nas contas pagas e edição pelo escritório (contas a pagar, conferência, compras) com chave do dono e histórico.

**Architecture:** As contas continuam no bloco `app_data` `cantina2:contas`, mas toda gravação passa por um merge por id e por campo no servidor (`_contas_mesclar`, no molde de `insumos_apply`): aparelhos via `contas_apply`, escritório via `escritorio_contas_aplicar`. O filtro do painel junta no navegador os meses já lidos pelas RPCs `escritorio_*` (cache por tenant|mês|aba) e recorta por dia, forma e caixa. Escritas do escritório checam `_escritorio_pode_editar` e gravam `audit_log` com `actor_role='escritorio'`.

**Tech Stack:** JS clássico sem build (scripts globais), Postgres/Supabase (plpgsql SECURITY DEFINER), bancada `../auditoria-2026-11-03` (Playwright + fakesupa + Postgres local).

**Spec:** `docs/superpowers/specs/2026-12-14-escritorio-filtros-edicao-design.md`

## Global Constraints

- Scripts clássicos, sem módulo; `onclick` chama função global; escape com `h()`/`jsArg()`; gravação por `singleFlight`.
- Visual = maquete A ("Filtro no topo, vale para todas as abas"); molde de janela `openModal` com faixa roxa e rodapé `consumer-modal-actions`; só tokens (`var(--c-*)`, `--fs-*`, `--sp-*`); nada de `style=` em HTML gerado novo; alvo de toque 44 px.
- Textos fixos: chave "Escritório pode editar"; ajuda da chave "Contas a pagar, compras e conferência. Vendas e caixa continuam só leitura."; selos "Pode editar" / "Só consulta"; botão "Ver o que o escritório mudou (N)"; linha da janela "Fica registrado: <nome> (escritório), com o valor antigo."; forma vazia = "Sem forma".
- Período: atalhos Hoje, Ontem, 7 dias, Mês, De/Até; máximo 62 dias.
- Escritório nunca edita vendas, caixa, estoque, sócios, fiado, contas a receber. Equipe Commandah nunca edita.
- `pode_editar` nasce `false`.
- Toda função nova: `security definer`, `set search_path to ''`, `revoke all ... from public, anon`, grant só a `authenticated` quando for chamada pelo site; internas sem grant.
- Migrations novas: `20270107000000_contas_por_conta.sql`, `20270107010000_escritorio_editar.sql` (próximas da fila; a última aplicada é `20270106000000_promocoes_tv.sql`). Aplicar em produção só com o "sim" do dono, antes do merge.
- Cada mudança em `assets/`: `node scripts/bump-version.js`; checagens `node scripts/check-app.js` e `node scripts/check-load-order.js`.
- Ajuda (`ajuda/artigos.js`, `atualizado:'DD/MM/AAAA'`, `?v=` em `ajuda/index.html`) e NOVIDADES no mesmo PR.
- Comentários citam `t-esc-editar` com data (14/12/2026) e "dono" quando for decisão dele.

## Review Focus

1. Aparelho com a lista velha salva outra conta logo depois da edição do escritório → a edição do escritório continua (teste em Task 1 e Task 4).
2. Dono desliga a chave com o painel do escritório aberto → próxima gravação recusada com "sem permissao" e o painel volta a "Só consulta" (teste em Task 4).
3. Período "7 dias" atravessando o mês (ex.: 28/11 a 04/12) → soma dos dois meses, sem dia repetido (teste em Task 3).
4. Conta paga sem `formaPagamento` (contas antigas) → aparece "Sem forma" e entra no total de Saiu sob "Sem forma" (teste em Task 3).
5. Escritório edita conta que veio de compra (`notaChave`) → pode editar forma/categoria/datas, mas Excluir não aparece e a RPC recusa exclusão dela (teste em Task 4).

---

### Task 1: Contas gravadas por conta no servidor

**Files:**
- Create: `supabase/migrations/20270107000000_contas_por_conta.sql`
- Modify: `assets/js/core/dados.js` (rota de `save('contas')`, leitura das contas)
- Modify: `assets/js/core/caixa-multiaparelho.js` (só se `insumosDiff` for generalizado; ver Step 3)
- Modify: `assets/js/gestao/contas.js` (reler antes de desenhar a tela)
- Test: `../auditoria-2026-11-03/e2e/t235-contas-por-conta.js`
- Modify: `scripts/test-isolamento.js` (chamar `contas_apply` como t-b sobre t-a)

**Interfaces:**
- Produces (SQL): `public._contas_mesclar(p_tenant text, p_upserts jsonb, p_delete_ids jsonb, p_quem text, p_bloquear_nota boolean) returns jsonb` — interna, sem grant. Trava a linha (`for update`), aplica patch por campo em cada id (como `insumos_apply`, sem delta de estoque), acrescenta ids novos, remove `p_delete_ids`, carimba `atualizadoEm` (now() ISO) e `atualizadoPor` (= `p_quem`) nas contas mudadas, grava e devolve a lista inteira. Com `p_bloquear_nota`, recusa (`raise exception 'conta de compra'`) excluir conta com `notaChave`. Limites: 500 upserts, 500 exclusões, id obrigatório, só `tipo` 'pagar'|'receber'.
- Produces (SQL): `public.contas_apply(p_upserts jsonb, p_delete_ids jsonb) returns jsonb` — tenant = `current_tenant_id()`, exige `is_admin_like()` (mesma regra de escrita do bloco hoje), `p_quem` = nome do colaborador do JWT (`user_metadata.staff_name`) ou 'dono'; `p_bloquear_nota=false`.
- Produces (JS, dados.js): `let contasBase = new Map()`; `setContasBase(list)`; `async function pushContas()` (molde `pushInsumos`: diff por id/campo contra `contasBase`, chama `contas_apply`, nova base = resposta, reaplica o que mudou localmente durante a chamada); `async function contasReler()` → lê `cantina2:contas` com `storageApi.get`, aplica por cima as mudanças locais ainda não gravadas (diff contra a base) e atualiza base e `state.contas`. `save('contas')` em modo nuvem chama `pushContas()`.
- Produces (JS): `function diffPorId(baseMap, list) -> { upserts, deletes }` em `caixa-multiaparelho.js` (patch por campo, sem estoque). `insumosDiff` continua como está.

- [ ] **Step 1: Write the failing test** `t235-contas-por-conta.js` (bancada, `H.sql` + página do admin):
  - `contas_apply` como admin: cria A e B → bloco tem 2 contas, ambas com `atualizadoEm`.
  - Patch em campos diferentes da mesma conta, um por SQL simulando outro aparelho (`_contas_mesclar('t-a', [{id:A, formaPagamento:'Pix'}], '[]', 'teste', false)`) e outro pela tela (admin muda a descrição de A na lista velha e salva) → A termina com `formaPagamento='Pix'` **e** a descrição nova.
  - Admin com lista velha cria conta C → A e B continuam iguais.
  - Exclusão de B pela tela → B some, A e C ficam.
  - Caixa (não admin) chamando `contas_apply` → erro "sem permissao".
  - Abrir Financeiro › Contas depois de mudança por SQL → a tela mostra a mudança sem F5.

- [ ] **Step 2: Run** `REPO=<wt> FAKE_STAFF_AUTH=1 node e2e/t235-contas-por-conta.js` — Expected: FAIL (função `contas_apply` não existe).

- [ ] **Step 3: Implement** a migration (funções acima, rollback comentado no fim, como `20261010020000_insumos_por_diferenca.sql`) e o lado do site (`diffPorId`, `pushContas`, `contasReler`, rota no `save`, `setContasBase` onde as contas são carregadas no `loadAll`, `contasReler()` no começo do render da tela de Contas). Fila sem internet: nada muda (`FilaEnvio` guarda a chave e sobe por `save('contas')`).

- [ ] **Step 4: Run** t235 — Expected: PASS. Rodar também t196 (Contas a Receber), t197 (Conta Corrente) e t172 (notas de compra, cria contas) — Expected: mesmos resultados da main.

- [ ] **Step 5: Isolamento**: em `scripts/test-isolamento.js`, como t-b, `contas_apply` só grava em t-b e nunca toca o bloco de t-a. Rodar `node scripts/test-isolamento.js` — Expected: todos ok.

- [ ] **Step 6: Commit** `feat(contas): gravação por conta no servidor (contas_apply) — t-esc-editar`

### Task 2: Permissão de editar, chave do dono e leitura para edição

**Files:**
- Create: `supabase/migrations/20270107010000_escritorio_editar.sql`
- Modify: `assets/js/sistema/escritorio-dono.js` (chave e histórico)
- Test: `../auditoria-2026-11-03/e2e/t236-escritorio-chave-dono.js`
- Modify: `scripts/test-isolamento.js`

**Interfaces:**
- Produces (SQL):
  - `alter table public.escritorio_clientes add column if not exists pode_editar boolean not null default false;`
  - `public._escritorio_pode_editar(p_tenant text) returns void` — interna: `_escritorio_pode(p_tenant)` + vínculo com `pode_editar`; senão `raise exception 'sem permissao'`. Equipe Commandah nunca passa.
  - `public.escritorio_cliente_pode_editar(p_escritorio uuid, p_ligado boolean) returns jsonb` — só dono do tenant (`dono_sessao_ok()` + `tenant_owners`), grava `audit_log` (`action 'escritorio_pode_editar'`, meta `{escritorio, ligado}`).
  - `escritorio_do_dono()` passa a devolver por escritório `pode_editar` e `mudancas` (contagem de `audit_log` com `actor_role='escritorio'` e `meta->>'escritorio'` = id, nos últimos 90 dias).
  - `escritorio_tenants()` passa a devolver `pode_editar` em cada tenant (false para a equipe).
  - `public.escritorio_historico(p_escritorio uuid) returns jsonb` — só dono; lista `{at, pessoa, entity, entity_id, descricao, antes, depois}` dos últimos 90 dias, mais recentes primeiro, máximo 300.
  - `public._escritorio_auditar(p_tenant text, p_entity text, p_entity_id text, p_antes jsonb, p_depois jsonb)` — interna: insere `audit_log` com `tenant_id` explícito, `actor_auth_uid=auth.uid()`, `actor_role='escritorio'`, `actor_name` = "<membro> (<escritório>)", `action 'escritorio_editou'`, `meta {escritorio, antes, depois}`.
- Produces (JS): na lista do dono, linha "Escritório pode editar" com interruptor `kh-ligar` e o texto de ajuda fixo; botão "Ver o que o escritório mudou (N)" abre janela com a lista de `escritorio_historico`.

- [ ] **Step 1: Write the failing test** `t236`: dono liga a chave → `escritorio_clientes.pode_editar=true` e linha no `audit_log`; admin por PIN (não dono) chamando `escritorio_cliente_pode_editar` → "sem permissao"; `escritorio_tenants()` do membro mostra `pode_editar`; histórico vazio mostra "Nada mudado pelo escritório nos últimos 90 dias."; foto 1366 e 390 da tela do dono.
- [ ] **Step 2: Run** — Expected: FAIL (coluna não existe).
- [ ] **Step 3: Implement** migration + tela do dono.
- [ ] **Step 4: Run** t236, t115, t116, t117, t211 — Expected: PASS (t115/t116/t117/t211 iguais à main).
- [ ] **Step 5: Isolamento**: dono de t-b não liga escritório de t-a; `escritorio_historico` de t-b não devolve linha de t-a.
- [ ] **Step 6: Commit** `feat(escritorio): chave do dono "Escritório pode editar" e histórico — t-esc-editar`

### Task 3: Barra de filtro e Dia a dia com Entrou/Saiu por forma

**Files:**
- Modify: `assets/js/sistema/escritorio.js`
- Modify: `assets/css/ajustes.css` (bloco `/* t-esc-editar */`)
- Modify (SQL, mesma migration da Task 2): `escritorio_pagamentos` passa a devolver `forma` (via `_escritorio_forma_nome(c->>'formaPagamento', v_formas)`, vazio quando sem forma) e `compra` (true quando a conta tem `notaChave`) em cada conta.
- Test: `../auditoria-2026-11-03/e2e/t237-escritorio-filtro.js`

**Interfaces:**
- Consumes: RPCs `escritorio_*(p_tenant, p_mes)` existentes.
- Produces (JS):
  - `escEstado.filtro = { atalho:'mes'|'hoje'|'ontem'|'7dias'|'periodo', de:'AAAA-MM-DD', ate:'AAAA-MM-DD', forma:'', caixa:'' }` (padrão: Mês = mês selecionado).
  - `function escMesesDoPeriodo(de, ate) -> string[]` (primeiro dia de cada mês, no máximo 3).
  - `async function escLerPeriodo(aba) -> dados` — lê cada mês pelo cache existente e junta (listas concatenadas, `dias` unidos por dia).
  - `function escFiltrar(aba, dados) -> dados` — recorta por dia (`de..ate`), forma (nome exato) e caixa (onde o item tem caixa: caixas do Dia a dia e saídas).
  - `function escBarraFiltroHtml() -> string` e `function escFiltroMudar(campo, valor)` (redesenha a aba atual sem reler meses já em cache).
  - `function escEntrouSaiu(vendas, pagamentos) -> { entrou:{[forma]:valor}, saiu:{[forma]:valor}, totalEntrou, totalSaiu }` — Entrou = vendas por forma + fiado recebido (sem salário); Saiu = contas pagas por `forma` (vazio → "Sem forma"; compras pagas já estão aqui como contas com `notaChave`, não somar de novo) + saídas do caixa por forma. Decisão (desvio do spec 5.2, mesma entrega): as RPCs continuam por mês e o período é montado no navegador com o cache por mês, sem SQL novo de leitura.
- Dia a dia mostra no alto os quadros Entrou/Saiu (lê também vendas e pagamentos do período), depois os caixas como hoje, depois a tabela de contas pagas (Pago em, Descrição, Forma, Categoria, Valor). Pagamentos ganha a coluna Forma.

- [ ] **Step 1: Write the failing test** `t237` (seed com vendas Crédito/Pix/Dinheiro e contas pagas Boleto/Pix/sem forma em 29/11, 30/11, 01/12 e 02/12):
  - Hoje / Ontem / Mês mudam o conteúdo do Dia a dia; De/Até 29/11–02/12 soma os dois meses sem repetir dia.
  - Total Entrou do período = soma da aba Vendas do mesmo período.
  - Forma "Pix" deixa só Pix em Entrou, Saiu e nas tabelas.
  - Conta sem forma aparece "Sem forma".
  - Período de 63 dias → aviso "Escolha no máximo 62 dias." e nada lido.
  - Trocar de aba mantém o filtro.
  - Nenhuma leitura repetida de mês já em cache (`H.fake.calls`).
  - Fotos 1366 e 390, claro e escuro; sem rolagem lateral no 390.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** t237, t116 — Expected: PASS.
- [ ] **Step 5: Commit** `feat(escritorio): filtro por período, forma e caixa e Entrou/Saiu no Dia a dia — t-esc-editar`

### Task 4: Escritório edita contas a pagar

**Files:**
- Modify (SQL, migration da Task 2): `public.escritorio_contas_dados(p_tenant text) returns jsonb` (exige `_escritorio_pode_editar`; devolve `{contas: só tipo 'pagar' brutas, categorias, fornecedores, formas: nomes da lista de formas + 'Boleto', contasBancarias}`) e `public.escritorio_contas_aplicar(p_tenant text, p_upserts jsonb, p_delete_ids jsonb) returns jsonb` (exige `_escritorio_pode_editar`; recusa conta `tipo` ≠ 'pagar'; chama `_contas_mesclar(..., p_quem = nome do membro || ' (escritório)', p_bloquear_nota=true)`; uma linha `_escritorio_auditar` por conta mudada com antes/depois; devolve `{ok:true}`).
- Modify: `assets/js/sistema/escritorio.js`
- Test: `../auditoria-2026-11-03/e2e/t238-escritorio-editar-contas.js`

**Interfaces:**
- Consumes: Task 1 `_contas_mesclar`; Task 2 `_escritorio_pode_editar`, `_escritorio_auditar`, `escritorio_tenants().pode_editar`; Task 3 tabelas com `id`, `compra`.
- Produces (JS): `escPodeEditar()` (tenant atual com `pode_editar`); selo "Pode editar"/"Só consulta" no topo; `escContaAbrir(id|null)` (janela Editar/Nova conta com os campos do spec 5.3; Excluir só sem `compra`); `escContaSalvar = singleFlight('escContaSalvar', ...)`; `escContaExcluir = singleFlight('escContaExcluir', ...)`; após gravar, limpa o cache do mês das abas Dia a dia e Pagamentos e redesenha. Erro "sem permissao" → mensagem "O dono desligou a edição para o seu escritório." e o painel relê `escritorio_tenants()`.

- [ ] **Step 1: Write the failing test** `t238`:
  - Chave desligada: sem botões Editar/Nova; `escritorio_contas_aplicar` direto → "sem permissao".
  - Chave ligada: muda a forma de uma conta paga de Pix para Dinheiro → painel mostra Dinheiro; `audit_log` tem antes/depois; tela do dono mostra a mudança no histórico.
  - Em seguida o admin, com a página aberta desde antes, cria outra conta e salva → a conta editada pelo escritório continua Dinheiro.
  - Nova conta a pagar pelo escritório aparece em Financeiro › Contas do estabelecimento.
  - Conta de compra: sem Excluir; exclusão pela RPC → recusada.
  - Escritório tentando salvar conta `tipo:'receber'` → recusado.
  - Dono desliga a chave com o painel aberto; salvar → mensagem fixa e selo "Só consulta".
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** t238, t235, t236, t237 — Expected: PASS.
- [ ] **Step 5: Isolamento**: membro do escritório de t-a com chave ligada chamando `escritorio_contas_aplicar('t-b', ...)` → recusado.
- [ ] **Step 6: Commit** `feat(escritorio): edição de contas a pagar pelo escritório — t-esc-editar`

### Task 5: Escritório edita conferência e compras

**Files:**
- Modify (SQL, migration da Task 2): `public.escritorio_conferencia_aplicar(p_tenant text, p_keys jsonb, p_status text, p_note text) returns jsonb` (exige `_escritorio_pode_editar`; mesma validação e gravação de `payment_checks_apply`, `p_by` = nome do membro (escritório); `_escritorio_auditar` com entity 'conferencia'); `public.escritorio_compra_salvar(p_tenant text, p_nota uuid, p_campos jsonb) returns jsonb` (exige `_escritorio_pode_editar`; aceita só `fornecedor_id`, `emissao`, `contabilidade_obs`; `_escritorio_auditar` entity 'compra').
- Modify: `assets/js/sistema/escritorio.js`
- Test: `../auditoria-2026-11-03/e2e/t239-escritorio-conferencia-compras.js`

**Interfaces:**
- Consumes: Task 2 helpers; aba Conferência (`escPintarConferencia`) e Compras (`escPintarCompras`) existentes.
- Produces (JS): na Conferência, por linha, seletor de situação (A conferir, Confirmado, Não recebido) e observação obrigatória para Não recebido, gravando por `escConferenciaMarcar = singleFlight(...)`; nas Compras, botão Editar abre janela (Fornecedor da lista de fornecedores, Emissão, Observação do escritório) gravando por `escCompraSalvar = singleFlight(...)`. Só com `escPodeEditar()`.

- [ ] **Step 1: Write the failing test** `t239`: marcar Pix como Confirmado → `payment_checks` tem a linha e a tela do estabelecimento (Financeiro › Conferência) mostra Confirmado; Não recebido sem observação → aviso; editar fornecedor e observação de uma compra → `notas_entrada` mudou e `audit_log` tem antes/depois; campo fora da lista (`valor`) → ignorado/recusado; chave desligada → recusado.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** t239, t116 — Expected: PASS.
- [ ] **Step 5: Isolamento** dos dois RPCs (t-b recusado).
- [ ] **Step 6: Commit** `feat(escritorio): conferência e compras editáveis pelo escritório — t-esc-editar`

### Task 6: Ajuda, Novidades e fechamento

**Files:**
- Modify: `ajuda/artigos.js` (atualizar `escritorio-acesso`; artigo novo `escritorio-editar`: filtro, Entrou/Saiu, como ligar a edição, o que o escritório pode e não pode mudar, onde ver o histórico), `ajuda/index.html` (`?v=`)
- Modify: `assets/js/sistema/novidades.js` (entrada no topo, `perms:['config-sistema']`, onde: "Tela do PIN › Escritório de contabilidade")
- Test: rodar t235–t239, t115, t116, t117, t211, t196, t197, t172 e `node scripts/test-isolamento.js`

- [ ] **Step 1:** artigo e novidade; `node scripts/bump-version.js`, `check-app`, `check-load-order` — Expected: OK.
- [ ] **Step 2:** rodar a lista de testes — Expected: novos passam; antigos iguais à main.
- [ ] **Step 3:** fotos 1366/390 claro/escuro do painel com filtro e da janela Editar ao lado da maquete A.
- [ ] **Step 4: Commit** `docs(ajuda): painel do escritório com filtro e edição — t-esc-editar`
