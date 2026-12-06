# Assistente de implantação — plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dono gera convite com plano numa tela; cliente novo responde 3 blocos no primeiro acesso; "Primeiros passos" sob medida.

**Architecture:** migration nova com `equipe_commandah` + RPCs `security definer` (`sou_equipe`, `convite_gerar`, `convites_recentes`, `meu_plano`). Front: regras puras em `primeiro-acesso-regras.js` (testadas no Node), tela em `primeiro-acesso.js`, painel da equipe separado em `painel/`.

**Tech Stack:** JS clássico sem build, Supabase Postgres/RLS, Node `vm` + `assert` nos testes.

**Spec:** `docs/superpowers/specs/2026-12-05-assistente-implantacao-design.md`

## Global Constraints

- Planos válidos: `balcao`, `salao`, `clube`; `padrao` ou sem assinatura = sem restrição.
- Validade do convite: 30 dias. Código no formato `XXXX-XXXX-XXXX` (mesma lógica de `convite_criar`).
- Assistente só para administrador em conta nova (`precisaPrimeiroAcesso` de hoje). Clube e demo nunca veem.
- Blocos 2 e 3 podem ser pulados; bloco 1 obrigatório.
- Opções só do Clube: "Sócios com cota", forma Fiado, cobrança automática do fiado.
- No plano Balcão, a pergunta da nota avisa: "NFC-e é adicional no plano Balcão (R$ 79/mês)."
- Escape com `h`/`jsArg`; tokens de cor; `node scripts/bump-version.js`; NOVIDADES + artigo em `ajuda/artigos.js` + `?v=` de `ajuda/index.html`.
- Migration aplicada só depois de avisar o dono no chat.

## Review Focus

- Pessoa fora da equipe chamando `convite_gerar` pela API: deve dar erro, sem criar convite (teste SQL na Task 1).
- Conta antiga (`padrao`) ou `meu_plano()` falhando: sistema segue sem restrição e sem assistente (teste Node na Task 2).
- Recarregar no meio do assistente: bloco 1 já gravado não duplica mesas/estações (teste Node na Task 3, reaproveita `montarAtendimento`).
- Pular blocos 2 e 3: formas de pagamento ficam as iniciais, passos opcionais não aparecem (teste Node na Task 3).
- Desmarcar todas as formas de pagamento: erro "Marque pelo menos uma forma de pagamento." (teste Node na Task 3).

---

### Task 1: Migration da equipe e dos convites

**Files:**
- Create: `supabase/migrations/20261226000000_convites_pela_equipe.sql`

**Interfaces:**
- Produces: `public.sou_equipe() returns boolean`; `public.convite_gerar(p_plano text, p_obs text) returns text`; `public.convites_recentes() returns table(final text, plano text, obs text, criado_em timestamptz, vence_em timestamptz, usado_em timestamptz, tenant_id text, cancelado_em timestamptz)`; `public.meu_plano() returns text`. Todas `security definer`, `set search_path = ''`, `grant execute ... to authenticated`.

- [ ] **Step 1:** Escrever a migration: tabela `equipe_commandah(user_id uuid primary key references auth.users on delete cascade, criado_em timestamptz default now())`, RLS ligada, sem grant a `authenticated`. `convite_gerar` levanta `'só a equipe Commandah'` se `auth.uid()` não está na tabela, valida plano em (`balcao`,`salao`,`clube`), reaproveita o corpo de `convite_criar` (copiar a geração, 30 dias). `meu_plano` lê `assinaturas.plano` do `public.current_tenant_id()`. Inserir na equipe a conta dona do clube: `insert into equipe_commandah select user_id from tenant_owners where tenant_id='clube-olimpico-maringa-y8mt' on conflict do nothing` (conferir nome da coluna em `tenant_owners` antes).
- [ ] **Step 2:** Mostrar o SQL ao dono no chat e aplicar com `npx supabase db query --linked --yes -f <arquivo>` + `migration repair --status applied 20261226000000`.
- [ ] **Step 3:** Verificar (read-only): `select public.sou_equipe()` sem sessão = false; `select count(*) from public.equipe_commandah` = 1. Esperado: false e 1.
- [ ] **Step 4:** Commit `Convites pela equipe: equipe_commandah e RPCs`.

### Task 2: Plano no estado

**Files:**
- Modify: `assets/js/core/dados.js` (em `carregarDados`, junto das leituras em paralelo)
- Modify: `assets/js/sistema/primeiro-acesso-regras.js`
- Test: `scripts/test-primeiro-acesso.js`

**Interfaces:**
- Produces: `state.plano: 'balcao'|'salao'|'clube'|null`; `planoEfetivo(plano) -> 'balcao'|'salao'|'clube'|'livre'` (puro; `null`, `'padrao'`, valor estranho → `'livre'`).

- [ ] **Step 1:** Testes: `planoEfetivo('clube')==='clube'`, `planoEfetivo('padrao')==='livre'`, `planoEfetivo(null)==='livre'`, `planoEfetivo('xyz')==='livre'`.
- [ ] **Step 2:** `node scripts/test-primeiro-acesso.js` → FAIL (`planoEfetivo is not a function`).
- [ ] **Step 3:** Implementar `planoEfetivo`; em `carregarDados`, na nuvem, `supabaseClient.rpc('meu_plano')` em paralelo; erro → `state.plano = null` (não entra em `readFailed`).
- [ ] **Step 4:** Teste PASS; `node scripts/check-app.js` OK.
- [ ] **Step 5:** Commit.

### Task 3: Regras dos blocos 2 e 3 e dos passos

**Files:**
- Modify: `assets/js/sistema/primeiro-acesso-regras.js`
- Test: `scripts/test-primeiro-acesso.js`

**Interfaces:**
- Consumes: `planoEfetivo` (Task 2), `FORMAS_INICIAIS` só por `method` (`dinheiro`,`credito`,`debito`,`pix`,`vale`,`fiado`).
- Produces:
  - `opcoesDoPlano(plano) -> { socios:boolean, fiado:boolean, cobrancaFiado:boolean, avisoNfceAdicional:boolean }` (`clube` e `livre`: tudo true menos aviso; `salao`: false/false/false/false; `balcao`: false/false/false/true).
  - `montarImplantacao(resp, plano) -> { error } | { implantacao, formasDesligadas:string[] }`. `resp = { formas:{dinheiro,credito,debito,pix,vale,fiado}, tef:boolean, nfce:boolean, whatsapp:boolean, cardapio:boolean, cobrancaFiado:boolean, pulouRecebe:boolean, pulouCliente:boolean, em:string }`. Pulou → bloco não altera nada (formas iniciais, respostas `null`). Fiado/cobrança forçados a false quando `opcoesDoPlano(plano).fiado` é false. `formasDesligadas` = methods iniciais desmarcados.
  - `passosPrimeirosPassos(st, extras)` passa a montar a lista da tabela da spec a partir de `st.settings.implantacao` e `planoEfetivo(st.plano)`; ids novos: `tef`, `whatsapp`, `cardapio`, `socios`; sem `implantacao` (contas que passaram pela tela antiga) = os 6 passos de hoje.

- [ ] **Step 1:** Testes:
  - `opcoesDoPlano('balcao')` igual `{socios:false,fiado:false,cobrancaFiado:false,avisoNfceAdicional:true}`.
  - `montarImplantacao({...todasFormasFalse}, 'salao').error === 'Marque pelo menos uma forma de pagamento.'`
  - `montarImplantacao({formas:{dinheiro:true,pix:true,...resto false}, pulouRecebe:false, pulouCliente:true, ...}, 'salao').formasDesligadas` igual `['credito','debito','vale','fiado']`.
  - Plano `salao` com `formas.fiado:true` → `fiado` vem em `formasDesligadas`.
  - `pulouRecebe:true` → `formasDesligadas` igual `[]` e `implantacao.recebe === null`.
  - Passos: implantacao com `tef:true,nfce:false,whatsapp:true,cardapio:false`, plano `salao` → ids igual `['dados','colaboradores','produtos','impressoras','tef','whatsapp','venda']`.
  - Passos plano `clube`, `atendimento.socios:true` → contém `socios` antes de `venda`.
  - Passos sem `implantacao` → ids iguais aos 6 de hoje (`dados,colaboradores,produtos,nfce,impressoras,venda`).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Implementar. Conferência automática nova: `tef` = existe maquininha com TEF configurada (passar em `extras.tefConfigurado`), `whatsapp` = `extras.whatsappConectado`, `cardapio` e `socios` = `(st.members||[]).length>0` para socios; cardápio só "Já fiz".
- [ ] **Step 4:** Rodar → PASS (todos os testes antigos também).
- [ ] **Step 5:** Commit.

### Task 4: Tela do assistente em 3 passos

**Files:**
- Modify: `assets/js/sistema/primeiro-acesso.js`
- Modify: `assets/css/componentes.css` (classes `pa-*` existentes; só o indicador de passo 1/2/3)

**Interfaces:**
- Consumes: `opcoesDoPlano`, `montarImplantacao`, `montarAtendimento`, `state.plano`.

- [ ] **Step 1:** Camada vira 3 passos com indicador "1 de 3". Passo 1 = tela de hoje, opção Sócios só se `opcoesDoPlano(...).socios`. "Continuar" no passo 1 grava como hoje (locais, estações) **menos** `settings.atendimento`, que só grava ao concluir (para recarregar no meio reabrir o assistente). Passo 2: caixas das formas (Fiado só com `fiado`), TEF sim/não, NFC-e sim/não com o aviso do Balcão; botões "Voltar", "Pular", "Continuar". Passo 3: WhatsApp, cardápio, cobrança do fiado (só `cobrancaFiado`); "Voltar", "Pular", "Concluir".
- [ ] **Step 2:** "Concluir" (em `singleFlight`): aplica `formasDesligadas` como override em `state.paymentMethods` do jeito que `formas.js` desliga uma forma (conferir o campo de override: `naVenda:false`), grava `settings.implantacao` + `settings.atendimento` e segue o fluxo de hoje (`buildNav`, `switchView`, novidades vistas, `avisosAoEntrar`).
- [ ] **Step 3:** Conferir no Chrome em `npx serve .` com estado de conta nova simulado (ou bancada local `../auditoria-2026-11-03`): os 3 passos, pular, voltar, recarregar no passo 2 reabre no passo 1 sem duplicar mesas.
- [ ] **Step 4:** bump, `check-app`, `check-load-order`; commit.

### Task 5: Painel da equipe (commandah.com.br/painel)

**Files:**
- Create: `painel/index.html` (CSP própria, supabase-js 2.117.0 com o mesmo SRI do `index.html`), `painel/painel.css` (tokens roxos como `ajuda/ajuda.css`), `painel/painel.js`
- Migration da Task 1 ganha `clientes_contato`, `painel_clientes()`, `painel_salvar_contato(p_tenant text, p_responsavel text, p_telefone text, p_obs text)`; todas as RPCs da equipe conferem `auth.uid()` em `equipe_commandah` e `coalesce(auth.jwt()->>'aal','')='aal2'`.

**Interfaces:**
- Consumes: RPCs da Task 1.
- `painel_clientes()` devolve por estabelecimento: `tenant_id, nome, plano, situacao, vence_em, entrada, ultimo_uso, vendas_30d, settings_implantacao jsonb, settings_atendimento jsonb, passos_feitos jsonb, responsavel, telefone, obs`.

- [ ] **Step 1:** Sessão: `createClient(URL, ANON)` com a mesma chave padrão do app; `getSession()` vazio → aviso + link `../`. `rpc('sou_equipe')` false → "Sem acesso".
- [ ] **Step 2:** Abas Clientes / Convites. Clientes: tabela ordenável; clique abre a ficha (contato editável, salvar via `painel_salvar_contato`; respostas e passos; convites do tenant).
- [ ] **Step 3:** Convites: cartões Balcão R$ 149, Salão R$ 299, Clube R$ 499; "Nome do cliente"; "Gerar convite" (trava de duplo clique); "Copiar mensagem": `Olá! Seu acesso ao Commandah (plano <Plano>) está pronto.
1. Abra https://commandah.com.br
2. Toque em "Criar novo estabelecimento"
3. Use o código: <CÓDIGO>
O código vale 30 dias.` (conferir o texto real do botão em `estabelecimento.js`). Lista dos recentes com situação.
- [ ] **Step 4:** Conferir no Chrome (o dono entra; Claude não digita senha nem código).
- [ ] **Step 5:** Commit.

### Task 6: Ajuda, novidades e PR

**Files:**
- Modify: `ajuda/artigos.js` (artigos `convites-gerar`, `assistente-implantacao`; atualizar `primeiros-passos` se existir), `ajuda/index.html` (`?v=`), `assets/js/sistema/novidades.js`.

- [ ] **Step 1:** Artigos e NOVIDADES; `node -e` carrega `artigos.js` sem erro.
- [ ] **Step 2:** `node scripts/test-primeiro-acesso.js`, `check-app`, `check-load-order` OK.
- [ ] **Step 3:** Push, PR com resumo e "não testado com login real" se for o caso; etiqueta `publicar-3h` só com ok do dono.
