# Escritório contábil — Etapa 2: Acesso do escritório + página só leitura — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O escritório cria a conta com o código que o dono mandou, liga o 2FA, entra em `commandah.com.br/?escritorio` e vê, por cliente e por mês, Dia a dia, Compras, Pagamentos, Funcionários, Vendas e Conferência, sem conseguir ler nem gravar mais nada.

**Architecture:** Três migrations: acesso, leitura e conferência em SQL. Toda tabela nova fica sem `select` para `authenticated`; tudo passa por funções `security definer` que conferem `escritorio_sessao_ok()` e a ligação ativa com `p_tenant`. Uma Edge Function nova, `escritorio`, cria a conta com o código, no molde da `cadastro`. No front, `sistema/escritorio.js` abre a página antes do PIN e fora do app, pelo `boot()`. O dono gera o código pelo link da tela do PIN em `sistema/escritorio-dono.js`.

**Tech Stack:** JS sem build, Supabase/Postgres, Edge Function Deno, bancada `../auditoria-2026-11-03` (Postgres 18 local, `db/*.js`, `e2e/harness.js` + `fakesupa.js`).

**Spec:** `docs/superpowers/specs/2026-11-29-escritorio-contabil-design.md` (seções "1. Acesso do escritório" e "2. O que a página mostra").

**Ordem do projeto:** 1) taxa (publicada 29/11, #402); **2) acesso + leitura (este)**; 3) marcações do escritório + Arquivos do mês; 4) inventário; 5) trava. Cada etapa tem plano próprio, escrito quando a anterior for publicada.

**Fora desta etapa (de propósito):**
- Marcações: entram na etapa 3. A Conferência aqui mostra a situação, mas não marca.
- Arquivos do mês (.zip): entram na etapa 3, junto com as marcas, porque precisam do XML de venda pelo servidor.
- Seção Inventário: etapa 4.
- Situação do mês ("Aberto/Fechado"): etapa 5. Antes da trava, não aparece, para não afirmar o que o banco ainda não garante.

**Desvio do spec (Call do Claude, avisar o dono):** o convite sai por um link na tela do PIN, "Escritório de contabilidade", ao lado de "Proteção da conta do dono". Não fica em Configurações › Contabilidade. Depois do PIN, a sessão é do colaborador, `tenant_owners` não reconhece mais o dono e o banco recusaria.

## Global Constraints

- Sem build, sem npm no site; scripts clássicos e funções globais; nada vira módulo (CLAUDE.md).
- Arquivo JS novo: tag no `index.html` com o mesmo `?v=`, antes de `core/travas.js`/`core/boot.js`; depois `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- Escape com `h`/`jsArg`; ações que gravam passam por `singleFlight`.
- Código, comentários, UI e commits em português; comentários citam `t-escritorio` e o porquê.
- Toda função nova: `security definer`, `set search_path to ''`, `revoke all ... from public, anon`, `grant execute` só a quem precisa. As de uso interno da Edge Function: `grant` só a `service_role`.
- Tabelas novas: RLS ligada, `revoke all from public, anon, authenticated` e nenhuma policy de leitura (anti-meta: o escritório só lê o que as funções devolvem).
- Funções de dados nunca devolvem PIN, `tenant_staff`, `cantina2:users`, `cantina2:settings` inteiro, tokens, telefone, CPF nem e-mail de sócio. Do sócio, só o nome.
- Recusa padrão: `raise exception 'sem permissao'` (a tela reconhece por `/sem permissao/i`, como o controle).
- Dia do lançamento sempre em `America/Sao_Paulo` (`(x at time zone 'America/Sao_Paulo')::date`), como `localDay` no aparelho.
- O código do convite segue o formato do convite de cadastro: 12 caracteres A–Z/0–9, mostrado `XXXX-XXXX-XXXX`, guardado só o `sha256` via `public.convite_normalizar`. Uso único, vence em 7 dias.
- Migrations, deploy e merge só com "sim" do dono. Novidade em `assets/js/sistema/novidades.js` na publicação.
- Worktree `.claude/worktrees/escritorio-2`, branch `feat/escritorio-etapa2`. Bancada com `REPO=C:/Users/fabri/Documents/commandah/commandah-sistema/.claude/worktrees/escritorio-2`.

## Review Focus

- Escritório com a ligação removida pelo dono, ou ligado a outro cliente, chama qualquer função de dados com aquele `p_tenant` e recebe `sem permissao`, mesmo com aal2. Teste nas Tasks 1 e 3.
- Escritório com sessão só de senha (aal1) e TOTP já cadastrado recebe `sem permissao` em toda função de dados. `escritorio_eu()` continua respondendo, para a tela saber que deve pedir o código. Teste nas Tasks 1 e 5.
- Conta dona ou colaboradora tenta usar um código de escritório (pela função ou pela página): recusada com "conta de estabelecimento". Escritório que abre o site sem `?escritorio` cai em "Essa conta ainda não tem um estabelecimento vinculado" e não entra no app. Teste nas Tasks 1 e 5.
- Pagamento às 23:30 de 30/11 em Brasília (02:30 de 01/12 em UTC) aparece em novembro, em Vendas e na Conferência. Teste nas Tasks 3 e 4.
- Comanda reaberta (+1000 no índice), pagamento estornado entre dois iguais e parcial de comanda ainda aberta geram no SQL exatamente as mesmas chaves da tela (`chaveDoPagamento`). Teste de paridade na Task 4.

---

### Task 1: Banco — acesso do escritório

**Files:**
- Create: `supabase/migrations/20261205000000_escritorio_acesso.sql`
- Test: `../auditoria-2026-11-03/db/t-escritorio-acesso.js` (molde: `db/t-controle-tela.js`; `como(ator, aal)` põe `aal` nos claims como `db/t-dono-aal.js`)

**Interfaces:**
- Produces (tabelas):
  - `escritorios(id uuid pk default gen_random_uuid(), nome text not null check (length between 2 and 80), criado_em timestamptz default now())`
  - `escritorio_membros(escritorio_id uuid fk, auth_uid uuid unique not null, nome text not null, ativo boolean default true, criado_em)`
  - `escritorio_clientes(escritorio_id uuid fk, tenant_id text fk tenant_owners, ativo boolean default true, convidado_por uuid, convidado_em timestamptz, removido_em timestamptz, primary key (escritorio_id, tenant_id))`
  - `escritorio_convites(codigo_hash bytea pk, tenant_id text fk, criado_por uuid, criado_em, vence_em timestamptz, usado_em timestamptz, usado_por uuid)`
- Produces (funções):
  - `escritorio_sessao_ok() -> boolean`: membro ativo **e** `auth.jwt()->>'aal' = 'aal2'`.
  - `escritorio_eu() -> jsonb`: `{membro:bool, aal2:bool, nome:text|null, escritorio:text|null}`. Responde também em aal1 e para quem não é membro (`membro:false`), sem dado de cliente.
  - `escritorio_tenants() -> jsonb`: `[{tenant, nome}]` com `nome = tenant_owners.business_name`, só ligações ativas; exige `escritorio_sessao_ok()`.
  - `_escritorio_pode(p_tenant text) -> void` (interna, sem grant): `raise 'sem permissao'` se não for `escritorio_sessao_ok()` com ligação ativa para `p_tenant`. Toda função de dados das Tasks 3 e 4 começa por ela.
  - `escritorio_convite_criar() -> text`: só a conta dona (`exists tenant_owners where user_id=auth.uid()` **e** `dono_sessao_ok()`). Invalida o convite ainda não usado daquele tenant, cria outro e devolve `XXXX-XXXX-XXXX`. Vai para `audit_log`.
  - `escritorio_do_dono() -> jsonb`: só o dono. Devolve `{convite:{vence_em}|null, escritorios:[{id, nome, ligado_em, membros:[nome]}]}`, só com as ligações ativas.
  - `escritorio_remover(p_escritorio uuid) -> void`: só o dono. Marca `ativo=false`, `removido_em=now()` e grava em `audit_log`.
  - `escritorio_cadastrar(p_user uuid, p_codigo text, p_escritorio text, p_nome text) -> text` (só `service_role`): consome o convite, cria `escritorios`, `escritorio_membros` e a ligação, e devolve o `tenant_id`. Erros: `CONVITE_INVALIDO`; `CONTA_DE_ESTABELECIMENTO` se `p_user` está em `tenant_owners`/`tenant_staff`.
  - `escritorio_convite_valido(p_codigo text) -> boolean` (só `service_role`): código existe, não usado e não vencido.
  - `escritorio_aceitar_convite(p_codigo text) -> jsonb` (`authenticated`, exige `escritorio_sessao_ok()`): consome o convite e liga ao escritório do membro. Devolve `{tenant, nome}`. Mesmos erros, com `raise`.

- [ ] **Step 1: Escrever `db/t-escritorio-acesso.js`** com os casos abaixo (cada um numa transação desfeita):
  - O dono A (aal1, sem fator) chama `escritorio_convite_criar()` e recebe texto `~ /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/`. Um segundo convite deixa o primeiro inválido (`escritorio_cadastrar` com o primeiro dá `CONVITE_INVALIDO`).
  - Admin por PIN e operador da plataforma chamam `escritorio_convite_criar()` e recebem `sem permissao`. O dono com fator verificado em aal1 também recebe `sem permissao`.
  - Como `postgres`: `escritorio_cadastrar(uid_e1,código,'Contábil X','Marta')` devolve `'t-a'`. Usar o mesmo código de novo dá `CONVITE_INVALIDO`. Código com `vence_em` no passado dá `CONVITE_INVALIDO`. `escritorio_cadastrar` com `p_user` = dono B dá `CONTA_DE_ESTABELECIMENTO`.
  - Membro E1 em aal1: `escritorio_eu()` devolve `{membro:true, aal2:false}`, e `escritorio_tenants()` devolve `sem permissao`. Em aal2: `[{tenant:'t-a', nome:'Clube A'}]`.
  - Usuário qualquer, não membro: `escritorio_eu()` devolve `{membro:false}`.
  - E1 em aal2 aceita o código do dono B pela `escritorio_aceitar_convite` e passa a ter os dois clientes. O dono B tenta aceitar um código e recebe `CONTA_DE_ESTABELECIMENTO` (ou `sem permissao`).
  - Dono A: `escritorio_remover(id)` tira `'t-a'` de `escritorio_tenants()` de E1. `_escritorio_pode('t-a')` chamada por uma função de teste dá `sem permissao`. `escritorio_do_dono()` do dono A não lista mais o escritório.
  - Como `authenticated` (membro): `select * from escritorio_clientes`, `escritorios`, `escritorio_membros` e `escritorio_convites` dão erro de permissão.

- [ ] **Step 2: Rodar e ver falhar**
  Run: `cd ../auditoria-2026-11-03 && REPO=<worktree> bash db/up.sh > db/up.log 2>&1 </dev/null; node db/t-escritorio-acesso.js`
  Expected: FALHA em `function public.escritorio_convite_criar() does not exist`.

- [ ] **Step 3: Escrever a migration** com tabelas, funções, grants, comentários do porquê e o bloco `-- ROLLBACK (manual)`. Gerar o código como `convite_criar` (bytes de `gen_random_uuid()` mapeados para A–Z/0–9) e conferir com `sha256(convert_to(public.convite_normalizar(p_codigo),'UTF8'))`. Consumir o convite com `update ... where usado_em is null and vence_em > now() returning`, para dois usos ao mesmo tempo não passarem.

- [ ] **Step 4: Rodar e ver passar.** Mesmo comando. Expected: todos `ok`, 0 falhas. Rodar também `db/t-dono-aal.js` e `db/t-controle-tela.js`, que não podem regredir.

- [ ] **Step 5: Commit**
  `git add supabase/migrations/20261205000000_escritorio_acesso.sql && git commit -m "Escritório contábil: tabelas, convite e sessão do escritório (t-escritorio)"`

---

### Task 2: Edge Function `escritorio` — criar a conta com o código

**Files:**
- Create: `supabase/functions/escritorio/index.ts` (molde: `supabase/functions/cadastro/index.ts`)
- Modify: `../auditoria-2026-11-03/e2e/fakesupa.js` (rota `/functions/v1/escritorio` → `realFunction('escritorio', req, body)`, ao lado de `cadastro`)
- Test: `../auditoria-2026-11-03/e2e/t113-escritorio-funcao.js`

**Interfaces:**
- Consumes: `escritorio_convite_valido`, `escritorio_cadastrar` (Task 1).
- Produces: `POST /functions/v1/escritorio` com corpo `{codigo, escritorio, nome, email, senha}`. Respostas: `{ok:true}`, ou `{error:string}` com status 400/409/500. Deploy com `--no-verify-jwt`.
  - Validação: código de 12 caracteres depois de normalizar; `escritorio` com 2 a 80 caracteres; `nome` com 2 a 60; e-mail e senha com as mesmas regras e mensagens da `cadastro` (`SENHA_MIN=8`, `SENHA_MAX=72`, recusa `.commandah.internal`).
  - Sequência: `escritorio_convite_valido` (Task 1) → `admin.auth.admin.createUser({email_confirm:true, user_metadata:{source:'commandah-escritorio'}})` → `escritorio_cadastrar`. Se falhar, apaga o usuário criado. E-mail que já existe: `409 "Este e-mail já tem conta no Commandah. Se for do escritório, entre com ele e cole o código."`
  - Código ruim: `"Código do escritório inválido, vencido ou já usado."`

- [ ] **Step 1: Escrever `t113-escritorio-funcao.js`** (fetch direto no fakesupa, sem navegador). Checagens:
  - Código válido e dados certos: `{ok:true}`. Depois disso existem `auth.users` com o e-mail, uma linha em `escritorio_membros` e a ligação ativa com `'t-a'`.
  - O mesmo código de novo, com outro e-mail: 400 com a mensagem do código ruim, e nenhum usuário novo em `auth.users`.
  - E-mail de um dono que já existe: 409, e o convite continua sem uso.
  - Senha de 7 caracteres: 400 "pelo menos 8". Corpo sem `escritorio`: 400.

- [ ] **Step 2: Rodar e ver falhar.**
  Run: `REPO=<worktree> node e2e/t113-escritorio-funcao.js`
  Expected: FALHA, 404 na rota.

- [ ] **Step 3: Implementar** a função e a rota no fakesupa.

- [ ] **Step 4: Rodar e ver passar.** Rodar também o teste da `cadastro`, se existir na bancada (`grep -l "functions/v1/cadastro" e2e/t*.js`).

- [ ] **Step 5: Commit**
  `git add supabase/functions/escritorio/index.ts && git commit -m "Função escritorio: conta do escritório criada pelo código do dono (t-escritorio)"`

---

### Task 3: Banco — leitura do mês (Dia a dia, Compras, Pagamentos, Funcionários, Vendas)

**Files:**
- Create: `supabase/migrations/20261206000000_escritorio_leitura.sql`
- Test: `../auditoria-2026-11-03/db/t-escritorio-leitura.js`

**Interfaces:**
- Consumes: `_escritorio_pode(p_tenant)` (Task 1).
- Produces (todas `(p_tenant text, p_mes date)`, onde `p_mes` é qualquer dia do mês, normalizado com `date_trunc('month')`; grant a `authenticated`):
  - `escritorio_dia_a_dia -> jsonb`: `[{dia:'aaaa-mm-dd', caixas:[{caixaId, abertoEm, fechadoEm, fechadoPor, porForma, esperado, contado, diferenca, semContagem}], compras:{qtd, total}, contasPagas:{qtd, total}, saidas:[{at, tipo, categoria, pessoa, descricao, valor, forma}]}]`, só com os dias que têm algo.
    - Fontes: `cantina2:cashHistory` pelo `closedAt` (campos `countedAmount`, `expectedAmount`, `diff`, `semContagem`, `porForma`, `closedBy`, `caixaId`); compras de `notas_entrada` pelo `emissao`; contas de `cantina2:contas` (`tipo='pagar'`, `pago=true`) pelo `dataPagamento`; saídas de `cantina2:cashMovements` com `type='sangria'` e `origin` nulo.
  - `escritorio_compras -> jsonb`: `[{id, origem:'brasilnfe'|'xml_manual'|'sem_nota', fornecedor, emissao, valor, conferida:bool, temRecibo:bool, temXml:bool, pagamentos:[{forma, valor, data}]}]`, com `situacao <> 'cancelada'` e `emissao` no mês.
    - O fornecedor é `emitente_nome`. Os pagamentos saem de `pagamento_contas` cruzado com `cantina2:contas` por id (`formaPagamento`/`valorPago`/`dataPagamento`; usar os nomes que a conta tiver, conferidos em `gestao/contas.js`). Nunca devolve `xml` nem `recibo`.
  - `escritorio_compra_arquivo(p_tenant text, p_nota uuid) -> jsonb`: `{recibo:dataURL|null, xml:text|null}`, de uma nota do tenant.
  - `escritorio_pagamentos -> jsonb`: `{contas:[{id, descricao, categoria, grupoDre, fornecedor, vencimento, dataPagamento, valorPago}], saidas:[{id, at, categoria:'funcionario'|'diaria'|'outro'|null, pessoa, descricao, valor, forma}]}`.
    - Categoria e Grupo DRE pela regra de `contaGrupoDre` (`core/crud.js:178`): o grupo da categoria, senão o do pai, em `cantina2:contaCategorias`. Fornecedor pelo nome do cadastro de fornecedores (o mesmo bloco que a tela de contas usa).
  - `escritorio_funcionarios -> jsonb`: `[{pessoa, saidasCaixa:valor, descontadoSalario:valor, lancamentos:[{at, origem:'caixa'|'salario', valor}]}]`.
    - Fontes: saídas com `categoria in ('funcionario','diaria')` agrupadas por `pessoa`; `member_debt_entries` com `type='payment'`, `method='salario'`, não estornado, agrupado pelo nome do sócio (`members`).
  - `escritorio_vendas -> jsonb`: `{dias:[{dia, porForma:{<rótulo>:valor}, total}], fiadoRecebido:[{dia, forma, valor}], nfce:{autorizadas, canceladas, valorAutorizado}}`.
    - Mesma regra de `receiptEntries` (`gestao/relatorios-comum.js:17`): venda que conta como receita (`status='closed'`, sem `deliveryStatus='cancelado'`, sem `canceled`, `deleted_at is null`) entra no dia de `closedAt` (senão `openedAt`), com cada pagamento `amount>0` que não seja fiado. Fiado recebido entra pelo `at`, sem estorno e sem "crédito de troco". `salario` vai à parte, marcado.
    - O rótulo da forma vem de `cantina2:paymentMethods.nome`, senão do próprio método. NFC-e vem de `nfce_notas` do mês.

- [ ] **Step 1: Escrever `db/t-escritorio-leitura.js`.** Prep: tenant `t-a` com membro E1 em aal2 ligado; tenant `t-b` sem ligação. Casos:
  - Cada uma das 6 funções, com `p_tenant='t-b'`, dá `sem permissao`. Com aal1, todas dão `sem permissao`.
  - `escritorio_dia_a_dia`: um `cashHistory` fechado em 2026-11-10T23:00-03:00 aparece no dia `2026-11-10` com `diferenca` e `contado`. A saída `{type:'sangria', categoria:'funcionario', pessoa:'João', amount:120}` aparece. O suprimento `origin:'parcial'` não aparece.
  - `escritorio_compras`: uma nota `sem_nota` com `recibo` e outra `xml_manual` aparecem com `temRecibo`/`temXml` certos. O JSON da lista não contém as chaves `recibo` nem `xml`. Nota cancelada fica fora. `escritorio_compra_arquivo` da nota do `t-a` devolve o recibo. Com o id de uma nota do `t-b`, devolve `sem permissao` (ou nulo, sem vazar).
  - `escritorio_pagamentos`: uma conta paga em 05/11, numa subcategoria sem grupo cujo pai tem `grupoDre='Despesas administrativas'`, devolve `grupoDre='Despesas administrativas'`. Uma conta não paga fica fora.
  - `escritorio_funcionarios`: "João" soma saída do caixa (120) mais desconto no salário (35) do sócio "João Silva", em pessoas separadas pelo nome exato. O resultado não tem telefone nem CPF.
  - `escritorio_vendas`: uma venda paga às 23:30 de 30/11 em Brasília (`closedAt:'2026-12-01T02:30:00Z'`) conta em novembro e não aparece com `p_mes='2026-12-01'`. Uma venda cancelada e uma venda apagada (`deleted_at`) ficam fora. A parte em fiado de uma venda fica fora. Um fiado recebido em crédito entra em `fiadoRecebido`.

- [ ] **Step 2: Rodar e ver falhar.** Expected: `function ... does not exist`.

- [ ] **Step 3: Escrever a migration.** Ler cada bloco uma vez com `select value from app_data where tenant_id=p_tenant and key=...` e expandir com `jsonb_array_elements`. Para os índices, só os que já existem: `idx_sales_tenant_updated` não serve para data; filtrar com `data->>'closedAt'` no tenant e aceitar o custo, que é mensal e feito sob demanda.

- [ ] **Step 4: Rodar e ver passar**, e de novo `db/t-escritorio-acesso.js`.

- [ ] **Step 5: Commit**
  `git add supabase/migrations/20261206000000_escritorio_leitura.sql && git commit -m "Escritório: leitura do mês — dia a dia, compras, pagamentos, funcionários e vendas (t-escritorio)"`

---

### Task 4: Banco — Conferência montada no servidor

**Files:**
- Create: `supabase/migrations/20261207000000_escritorio_conferencia.sql`
- Test: `../auditoria-2026-11-03/e2e/t114-escritorio-conferencia-paridade.js` (navegador + banco: compara com a tela)

**Interfaces:**
- Consumes: `_escritorio_pode` (Task 1).
- Produces: `escritorio_conferencia(p_tenant text, p_mes date) -> jsonb`: `[{chave, at, valor, method, forma, origem, quem, taxa, liquido, previsto, situacao:'a_conferir'|'confirmado'|'nao_recebido', nota}]`, ordenado por `at desc`.
  - Espelho exato de `conferenciaLinhasDoPeriodo` + `chaveDoPagamento` + `conferenciaConfere` + `conferenciaTaxaDaLinha` (`gestao/conferencia.js:12-64`), com o período = mês inteiro:
    - O índice entre pagamentos iguais conta **todos** os pagamentos daquele método, inclusive os estornados, antes do filtro.
    - Some `jsonb_array_length(reopenHistory)*1000` ao índice. `partialId` vira `parcial:<id>`.
    - Comanda aberta e não cancelada: só os `partialPayments`, `at = p.at` senão `openedAt`.
    - Fiado vira `fiado:<id>`, com `type='payment'`, não estornado, `value>0`.
    - Para `normalizarMetodo`: `forma:`/`outro:` ficam como estão; o resto vai a minúsculas sem acento (`lower(translate(...))` com o mapa de acentos do português).
    - Uma forma é a de `cantina2:paymentMethods` com `method` igual. Ela confere se `confere='admin'` e o tipo não é dinheiro nem fiado. Sem forma: confere, exceto `dinheiro`/`fiado`/`salario`/vazio.
    - Taxa: `round(valor*taxaPct/100, 2)`, 0 quando ausente. `previsto` = dia local de `at` + `prazoDias`.
    - Situação: `payment_checks.status` pela chave, senão `a_conferir`.

- [ ] **Step 1: Escrever `t114-escritorio-conferencia-paridade.js`.** Seed com: venda de crédito com dois pagamentos de crédito, o primeiro `reversed`; venda reaberta uma vez (`reopenHistory:[{…}]`) paga em Pix; comanda aberta com parcial em débito; parcial já fechado (com `partialId`); método antigo `cartao` sem forma; `outro:Vale`; fiado recebido em débito com `taxa_pct`; pagamento às 23:30 de 30/11 em Brasília; uma `payment_checks` `confirmado` para uma das chaves. No navegador (admin, Conferência com `de='2026-11-01'`, `ate='2026-11-30'`), `conferenciaLinhasDoPeriodo()` e, pela sessão do escritório (aal2) no mesmo fakesupa, `rpc('escritorio_conferencia',{p_tenant,p_mes:'2026-11-01'})`. Assert: as listas têm o mesmo tamanho, e por `chave` são iguais em `at`, `valor`, `method`, `taxa`, `liquido` e `previsto`. A chave confirmada vem com `situacao='confirmado'`, e o pagamento de 30/11 23:30 está na lista.

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Escrever a migration.**
- [ ] **Step 4: Rodar e ver passar.** Rodar de novo `t109-taxa-conferencia.js`, que não pode regredir.
- [ ] **Step 5: Commit**
  `git add supabase/migrations/20261207000000_escritorio_conferencia.sql && git commit -m "Escritório: Conferência montada no servidor, mesmas chaves da tela (t-escritorio)"`

---

### Task 5: Página `?escritorio` — entrada, 2FA obrigatório e colar código

**Files:**
- Create: `assets/js/sistema/escritorio.js` (seção `/* ============ ESCRITÓRIO CONTÁBIL (página) ============ */`)
- Modify: `assets/js/core/boot.js` (no começo de `boot()`, depois de criar `supabaseClient`: `if(typeof escritorioQuerAbrir==='function' && escritorioQuerAbrir()){ abrirEscritorio(); return; }`)
- Modify: `assets/js/core/dono-mfa.js` (`pedirCodigoDoDono(opts)` aceita `opts.texto`, para trocar "A conta do dono tem..." por um texto do escritório; sem `opts.texto`, nada muda)
- Modify: `index.html` (tag do novo arquivo antes de `core/travas.js`), `assets/css/` (estilos `.esc-*` no arquivo de componentes onde está `.controle-app`)
- Test: `../auditoria-2026-11-03/e2e/t115-escritorio-entrada.js`

**Interfaces:**
- Consumes: `escritorio_eu`, `escritorio_aceitar_convite`, `escritorio_tenants` (Task 1); a função `escritorio` (Task 2); `donoCamada`, `donoVerificar` e `pedirCodigoDoDono` (`core/dono-mfa.js`); `renderTurnstileWidget`/`tsCaptchaToken` (`core/estabelecimento.js`).
- Produces:
  - `escritorioQuerAbrir() -> boolean`: `?escritorio` na URL.
  - `abrirEscritorio() -> Promise<void>`: monta `#escritorioApp` (camada própria, fora de `#tenantSetupOverlay`) e decide o estado:
    - sem sessão → tela "Entrar" com e-mail, senha e Turnstile, mais o bloco "Primeiro acesso? Crie a conta com o código que o estabelecimento mandou" (campos: código, nome do escritório, seu nome, e-mail, senha);
    - sessão, mas `escritorio_eu().membro=false` → "Esta conta não é de escritório de contabilidade.", com o botão Sair;
    - membro sem fator TOTP verificado → cadastro obrigatório do TOTP (mesmo passo a passo de `abrirProtecaoDoDono`, sem "Agora não": só Sair);
    - membro com fator em aal1 → `pedirCodigoDoDono({texto:'Digite o código de 6 números do aplicativo autenticador do escritório.'})`;
    - aal2 → `escritorioMostrarPainel()` (Task 6).
  - `escritorioColarCodigo()`: campo "Código de um cliente novo" no painel; chama `escritorio_aceitar_convite`, toast "Cliente <nome> ligado." e recarrega a lista.
  - `escritorioSair()`: `signOut` e volta para a tela "Entrar", mantendo o `?escritorio`.

- [ ] **Step 1: Escrever `t115-escritorio-entrada.js`** (harness com fakesupa; o convite é gerado no banco local como `postgres`):
  - Abrir `/?escritorio` sem sessão mostra `#escritorioApp` com "Entrar" e "Primeiro acesso". `#tenantSetupOverlay` e `#loginOverlay` ficam escondidos.
  - Criar a conta pelo bloco de primeiro acesso, com o código válido, abre o cadastro do TOTP (`#escQr` ou o texto da chave) e não tem "Agora não". Gerar o código pelo segredo do fator no banco local (a bancada já faz isso em `t-dono`/`t76`; reaproveitar o helper) e tocar "Ligar" abre o painel com "Clube A".
  - Recarregar a página com a sessão em aal1 pede o código de 6 números. O código errado mostra "Código incorreto".
  - Entrar com o e-mail do dono A em `/?escritorio` mostra "Esta conta não é de escritório". O escritório que abre `/` (sem `?escritorio`) mostra "Essa conta ainda não tem um estabelecimento vinculado" e não chega ao PIN.
  - Colar um código do dono B no painel faz o seletor de cliente ter "Clube A" e "Bar B". Colar o mesmo código de novo mostra o erro do código ruim.

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** As mensagens de erro da função e da RPC aparecem como vêm (`CONVITE_INVALIDO` vira "Código inválido, vencido ou já usado."; `CONTA_DE_ESTABELECIMENTO` vira "Esta conta é de um estabelecimento e não pode ser usada como escritório."). Os botões que gravam passam por `singleFlight`.
- [ ] **Step 4: Rodar e ver passar.** Rodar também `t104-controle-tela.js` (mesma entrada antes do PIN) e um teste de login do dono com 2FA (`grep -l pedirCodigoDoDono e2e/t*.js`).
- [ ] **Step 5: Commit**
  `git add assets/js/sistema/escritorio.js assets/js/core/boot.js assets/js/core/dono-mfa.js index.html assets/css && git commit -m "Página do escritório: entrada, conta pelo código e 2FA obrigatório (t-escritorio)"`

---

### Task 6: Página `?escritorio` — painel do mês (6 seções)

**Files:**
- Modify: `assets/js/sistema/escritorio.js`
- Modify: CSS das `.esc-*`
- Test: `../auditoria-2026-11-03/e2e/t116-escritorio-painel.js`

**Interfaces:**
- Consumes: as 7 funções de leitura (Tasks 3 e 4).
- Produces: `escritorioMostrarPainel()`.
  - Topo: nome do escritório, seletor de cliente (só aparece com 2+), seletor de mês (`<input type="month">`, padrão = mês anterior até o dia 10, depois o mês atual), "Código de um cliente novo" e Sair.
  - Abas: Dia a dia · Compras · Pagamentos · Funcionários · Vendas · Conferência. Cada aba chama a sua função ao abrir e guarda o resultado por `tenant|mês|aba` enquanto a página está aberta. Não lê nada em intervalo (egress).
  - Compras: o botão "Ver recibo"/"Ver XML" chama `escritorio_compra_arquivo` e abre a imagem numa camada ou baixa o `.xml`.
  - Valores com `fmt`, datas `dd/mm`. Lista vazia: "Nada neste mês." Erro `sem permissao`: volta para a entrada com o toast "Entre de novo."
  - Visual no padrão das telas novas (`.hub-status`, `.hub-trilha`), legível em 390 px e no tema escuro.

- [ ] **Step 1: Escrever `t116-escritorio-painel.js`** com o seed da Task 3 mais o da Task 4:
  - Cada aba mostra a linha esperada do seed: o caixa de 10/11 com a diferença; a compra sem nota com "Ver recibo"; a conta com o Grupo DRE; "João" com R$ 155,00; 30/11 com a venda das 23:30; a Conferência com "Confirmado" na chave marcada.
  - "Ver recibo" mostra um `<img>` com `src` começando por `data:image/`.
  - Trocar para outubro mostra "Nada neste mês." em Vendas. Trocar de cliente mostra só os dados do Bar B.
  - O dono remove a ligação no banco e a troca de aba seguinte volta para a entrada.
  - Nenhum texto `undefined`/`NaN`/`null` na página. Sem rolagem lateral em 390 px. Capturas em 1366 e 390, claro e escuro.

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar.**
- [ ] **Step 5: Commit**
  `git commit -am "Página do escritório: dia a dia, compras, pagamentos, funcionários, vendas e conferência (t-escritorio)"`

---

### Task 7: Link do dono na tela do PIN + publicação

**Files:**
- Create: `assets/js/sistema/escritorio-dono.js`
- Modify: `assets/js/core/login.js` (no fim de `renderLogin`, junto do link de proteção do dono: `if(sessionIsOwner && typeof escritorioDonoLinkHtml==='function') ...`)
- Modify: `index.html`, CSS, `assets/js/sistema/novidades.js`, `docs/HANDOFF.md`
- Test: `../auditoria-2026-11-03/e2e/t117-escritorio-dono.js`

**Interfaces:**
- Consumes: `escritorio_convite_criar`, `escritorio_do_dono`, `escritorio_remover` (Task 1); `donoCamada`.
- Produces:
  - `escritorioDonoLinkHtml() -> string`: botão "Escritório de contabilidade", só com `sessionIsOwner`.
  - `abrirEscritorioDoDono()`: camada com:
    - os escritórios ligados (nome, desde quando, pessoas) e "Remover", que confirma com `confirmarAcao` e passa por `singleFlight`;
    - "Gerar código para o escritório", que mostra o código grande, copiável, com "vale 7 dias e uma vez só", e o texto pronto para mandar: "Abra commandah.com.br/?escritorio e use o código XXXX-XXXX-XXXX.";
    - convite ativo: "Há um código gerado que vence em dd/mm. Gerar outro cancela esse."

- [ ] **Step 1: Escrever `t117-escritorio-dono.js`**:
  - Dono A na tela do PIN vê o botão. Depois do PIN do admin, a tela do PIN some e o botão não existe em lugar nenhum.
  - Gerar o código mostra `XXXX-XXXX-XXXX`. Esse código funciona na função `escritorio` (fetch). Reabrir a camada lista o escritório com o nome da pessoa.
  - "Remover" com confirmação tira o escritório da lista, e `escritorio_tenants()` do escritório deixa de ter `'t-a'`.
  - O dono com 2FA em aal1 nunca chega a ver a tela do PIN sem o código (comportamento atual), então não há caso aal1 aqui.

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar.** Depois rodar a bateria `t104`, `t107`–`t117`, `db/t-escritorio-*`, `db/t-dono-aal.js`, `db/t-controle-tela.js` e `node scripts/bump-version.js && node scripts/check-app.js && node scripts/check-load-order.js`.
- [ ] **Step 5: Novidade e HANDOFF.**
  - Novidade "Escritório de contabilidade": onde fica (tela do PIN, só a conta dona), o que o escritório vê e que ele só lê. `perms` vazio: aparece para o dono.
  - HANDOFF: estado da etapa, ordem de publicação abaixo e pendências (etapa 3).
- [ ] **Step 6: Commit e PR.** `git commit -am "Escritório: código do dono na tela do PIN; novidade e HANDOFF (t-escritorio)"`, push com `gh` na conta `codesphere-company`, PR.
  - **Publicar só com "sim", nesta ordem:**
    1. migrations `20261205000000`, `20261206000000` e `20261207000000`, com `migration repair --remote` (script `.sh` no scratchpad para o dono rodar com `!`);
    2. `notify pgrst, 'reload schema'` e conferir as funções;
    3. deploy da função: `npx supabase functions deploy escritorio --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt`. Conferir o `POST` com código falso: 400 com a mensagem do código ruim;
    4. merge;
    5. conferir no site: `commandah.com.br/?escritorio` abre a entrada.
  - Depois: o dono gera o código e manda ao escritório.
