# App do dono (`/dono/`) — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** página `app.commandah.com.br/dono/` em que o dono (e gerentes que ele liberar) vê no celular, só leitura, como está o dia do estabelecimento, com números calculados no banco.

**Architecture:** duas migrations (acesso + leitura) com RPCs `security definer` que começam por `_dono_pode`; uma Edge Function `dono` para o gerente criar a conta com o código; pasta `dono/` própria (como `painel/`), sem build, supabase-js com sessão própria, visual A da maquete.

**Tech Stack:** Postgres/Supabase (plpgsql, RLS), Edge Function Deno/TS, HTML/CSS/JS puro (scripts clássicos), testes de banco em Node (`pg`) na bancada `../auditoria-2026-11-03/db/` e `scripts/test-isolamento.js` no CI.

**Spec:** `docs/superpowers/specs/2026-12-10-app-do-dono-design.md` (ler inteiro antes de cada tarefa). Maquete: artifact `5KwffDZiQ5BAnSyruowATb`, artboard "A — Uma página só" (ler com `mcp__claude-artifacts__read_artifact`).

## Global Constraints

- Branch `feat/app-dono`, worktree `wt-dono`. Nada em produção: migration e função só com "sim" do dono; merge às 07:00 ou com ok dele.
- Migrations novas: `20270103000000_dono_acesso.sql` e `20270103010000_dono_resumo.sql`. Nunca editar migration já aplicada.
- Toda RPC `dono_*`: `security definer`, `set search_path to ''`, `revoke all ... from public, anon`, `grant execute ... to authenticated` (exceto as de service_role). Internas `_dono_*`: revoke de todos, sem grant.
- `_dono_pode(p_tenant)` exige `auth.jwt()->>'aal' = 'aal2'` SEMPRE (dono com ou sem fator). Não usar `dono_sessao_ok()`.
- Dia do estabelecimento: de `virada:00` do dia D até `virada:00` de D+1, `America/Sao_Paulo`; `virada_hora` 0–23, padrão **5**.
- Vendido/Pedidos/Formas/Mais vendidos usam a conta do Resumo do Dia (`saleCountsAsRevenue`, `somaPorMetodo`, dia por `closedAt||openedAt`); com virada 0 têm de bater com `renderDailySummaryReport` (`assets/js/gestao/relatorios.js:151`).
- Código do convite `XXXX-XXXX-XXXX`, alfabeto `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, uso único, vence em **7 dias**, gerar outro apaga o pendente (copiar `escritorio_convite_criar`).
- Front: sessão `storageKey: 'commandah-dono-auth'`; manifest scope `/dono/`, nome "Commandah Dono"; CSP igual à de `painel/index.html`; todo dado do usuário passa por `esc()`.
- Textos, comentários e commits em português; comentários citam `t-dono`.
- Regra do dono: Central de Ajuda (`ajuda/artigos.js`) e NOVIDADES (`assets/js/sistema/novidades.js`) no mesmo PR.

## Review Focus

1. **Venda das 01:30 com virada às 05:00** conta no dia anterior; venda às 05:00 em ponto conta no dia novo. Teste em Task 3.
2. **Estabelecimento sem nenhuma venda / sem blocos no `app_data`** (`cashHistory`, `cashMovements`, `paymentMethods` ausentes): `dono_resumo` devolve zeros e listas vazias, nunca erro. Teste em Task 3.
3. **Gerente removido com a sessão aberta**: a próxima leitura recusa ("sem permissao") e a página volta à entrada. Teste em Task 1 (banco) e Task 4 (tela).
4. **Dado com formato velho** (`total` em texto, `closedAt` inválido, item sem `price`): ignorado como no site (`_escritorio_num`, `_escritorio_ts`), sem derrubar a leitura. Teste em Task 3.
5. **Celular sem internet no meio da atualização**: mantém os números e mostra "Sem internet — números de HH:MM"; não troca por tela de erro. Teste em Task 4.

---

### Task 1: Acesso (tabelas, `_dono_pode`, convite do gerente, virada)

**Files:**
- Create: `supabase/migrations/20270103000000_dono_acesso.sql`
- Create: `../auditoria-2026-11-03/db/t-dono-acesso.js` (molde: `t-escritorio-acesso.js`, mesmas funções `como(ator, aal)`, `caso`, `erro`)
- Modify: `scripts/test-isolamento.js` (nova `checarDono()` chamada em `main()` depois de `checarEscritorio()`)

**Interfaces:**
- Produces:
  - Tabelas `dono_acessos(id uuid pk, tenant_id text fk tenant_owners on delete cascade, auth_uid uuid, nome text, criado_em timestamptz default now(), ativo boolean default true, unique(tenant_id, auth_uid))`; `dono_convites(codigo_hash bytea pk, tenant_id, criado_por uuid, criado_em, vence_em, usado_em, usado_por)`; `dono_config(tenant_id pk fk, virada_hora int not null default 5 check 0..23)`. RLS ligada, sem policy.
  - `_dono_pode(p_tenant text) returns text` — 'dono' ou 'gerente'; senão `raise 'sem permissao'`.
  - `_dono_virada(p_tenant text) returns int` (default 5).
  - `dono_eu() returns jsonb` → `{ "aal2": bool, "estabelecimentos": [{ "tenant": text, "nome": text, "papel": "dono"|"gerente" }] }` (responde também em aal1; lista vazia = conta sem acesso).
  - `dono_convite_gerar(p_tenant text) returns text`, `dono_acessos_listar(p_tenant text) returns jsonb` (`[{id, nome, email, criado_em}]`, só ativos), `dono_acesso_remover(p_tenant text, p_id uuid) returns void`, `dono_virada_definir(p_tenant text, p_hora int) returns void` — só papel 'dono'; gerente recebe 'sem permissao'. Gravam `audit_log` sem o código.
  - `dono_cadastrar(p_user uuid, p_codigo text, p_nome text) returns text` (tenant) e `dono_convite_valido(p_codigo text) returns boolean` — só `service_role`.
  - `dono_aceitar_convite(p_codigo text) returns text` — gerente logado em aal2 liga outro estabelecimento.
  - Erros com prefixo: `CONVITE_INVALIDO`, `CONTA_DE_ESTABELECIMENTO` (conta em `tenant_owners` ou `tenant_staff`), `JA_E_GERENTE`.

- [ ] **Step 1: Escrever `t-dono-acesso.js` com os casos**
  - `dono aal1 recusado com e sem fator`: `como('ownerA','aal1')` → `dono_acessos_listar('t-a')` dá `/sem permissao/` (sem fator e com fator verificado). Em aal2 → lista `[]`.
  - `convite`: `dono_convite_gerar('t-a')` em aal2 casa `/^[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/`; gerar outro → o primeiro em `dono_cadastrar` dá `CONVITE_INVALIDO`.
  - `cadastro`: `dono_cadastrar(g1, cod, 'Rita')` → `'t-a'`; repetir o mesmo código → `CONVITE_INVALIDO`; convite com `vence_em` no passado → `CONVITE_INVALIDO`; `dono_cadastrar(ownerB, ...)` → `CONTA_DE_ESTABELECIMENTO`.
  - `gerente`: `como('g1','aal1')` → `dono_eu()` com `aal2:false` e o estabelecimento listado; `dono_acessos_listar('t-a')` recusa. Em aal2: `dono_eu().estabelecimentos[0].papel === 'gerente'`; `dono_convite_gerar('t-a')`, `dono_acesso_remover`, `dono_virada_definir` → `/sem permissao/`.
  - `removido`: dono remove g1 → `como('g1','aal2')` em `_dono_pode` (via `dono_eu()` lista vazia e `dono_acessos_listar` recusada).
  - `outro estabelecimento`: g1 em aal2 `dono_aceitar_convite(codigo de ownerB)` → `'t-b'`; `dono_eu()` lista dois.
  - `isolamento`: dono de B em aal2 → `dono_acessos_listar('t-a')` recusa; `adminB` (PIN) → recusa.
  - `virada`: `dono_virada_definir('t-a', 24)` → erro; `(... , 3)` → `_dono_virada('t-a') = 3` (ler como postgres).

- [ ] **Step 2: Rodar e ver falhar**
  Run: `cd ../auditoria-2026-11-03 && REPO=../wt-dono bash db/up.sh > db/up.log 2>&1 </dev/null; node db/t-dono-acesso.js`
  Expected: FAIL `function public.dono_convite_gerar(unknown) does not exist`.

- [ ] **Step 3: Escrever a migration** copiando `escritorio_convite_criar`, `_escritorio_consumir`, `_escritorio_conta_livre`, `escritorio_cadastrar`, `escritorio_convite_valido`, `escritorio_aceitar_convite` (`20261205000000_escritorio_acesso.sql`) com tenant vindo de `p_tenant` + `_dono_pode = 'dono'`. Email em `dono_acessos_listar` vem de `auth.users`.

- [ ] **Step 4: Rodar e ver passar** (mesmo comando). Expected: todos os casos `ok`.

- [ ] **Step 5: `checarDono()` no isolamento**: para cada ator de `ATORES`, `dono_acessos_listar('t-a')` recusa e `dono_eu()` não contém `"t-a"`.
  Run: `bash scripts/banco-teste/montar.sh && node scripts/test-isolamento.js` → `0 falha(s)`.

- [ ] **Step 6: Commit** `feat(dono): acesso do dono e do gerente à página do dono (t-dono)` (bancada fica fora do repo).

### Task 2: Edge Function `dono` (gerente cria a conta)

**Files:**
- Create: `supabase/functions/dono/index.ts` (molde: `supabase/functions/escritorio/index.ts`)

**Interfaces:**
- Consumes: `dono_convite_valido`, `dono_cadastrar` (Task 1).
- Produces: `POST /functions/v1/dono` corpo `{ codigo, nome, email, senha, turnstile }` → `200 { ok: true }` ou `{ error: "<texto pronto>" }` 4xx/5xx.

- [ ] **Step 1:** Copiar o fluxo do escritório: validações (código 12 após `normalizar`, nome 2–60, e-mail, senha mínima igual), Turnstile como `cadastro/index.ts:50` `turnstileOk`, conferir `dono_convite_valido` ANTES de criar o usuário, criar com `auth.admin.createUser({ email_confirm: true })`, chamar `dono_cadastrar`, apagar o usuário criado se `dono_cadastrar` falhar. Mensagens: `CONVITE_INVALIDO` → "Código inválido, vencido ou já usado."; `CONTA_DE_ESTABELECIMENTO` → "Esta conta é de um estabelecimento e não pode ser usada como gerente."; e-mail já existente → "Este e-mail já tem conta. Entre com ele e use 'Ligar outro estabelecimento'.".
- [ ] **Step 2:** `deno check supabase/functions/dono/index.ts` → sem erro.
- [ ] **Step 3: Commit** `feat(dono): função de cadastro do gerente (t-dono)`. Deploy só com "sim".

### Task 3: Leitura (`dono_resumo`, `dono_mais_vendidos`)

**Files:**
- Create: `supabase/migrations/20270103010000_dono_resumo.sql`
- Create: `../auditoria-2026-11-03/db/t-dono-resumo.js` (molde: `t-escritorio-leitura.js`)
- Modify: `scripts/test-isolamento.js` (`checarDono` passa a chamar `dono_resumo('t-a')` e `dono_mais_vendidos('t-a')`)

**Interfaces:**
- Consumes: `_dono_pode`, `_dono_virada` (Task 1); `_escritorio_num`, `_escritorio_ts`, `_escritorio_verdade`, `_escritorio_metodo`, `_escritorio_formas`, `_escritorio_forma_nome`, `_escritorio_bloco` (já existem).
- Produces:
  - `_dono_janela(p_tenant text, p_agora timestamptz) returns tstzrange` — dia corrente.
  - `dono_resumo(p_tenant text, p_agora timestamptz default now()) returns jsonb`:
    ```
    { "nome", "agora", "virada", "dia": "YYYY-MM-DD",
      "vendido", "ontemNestaHora", "pedidos", "ticket",
      "abertas": { "qtd", "valor" },
      "atencao": {
        "cancelamentos": { "qtd", "valor", "porPessoa": [{ "nome", "qtd" }], "ultimo": { "hora", "produto", "onde", "por" } | null },
        "descontos": { "qtd", "valor" }, "estornos": { "qtd", "valor" },
        "caixasComDiferenca": [{ "caixa", "fechadoEm", "diferenca" }] },
      "caixas": [{ "nome", "abertoEm", "abertoPor", "esperadoDinheiro" }],
      "sangrias": { "qtd", "valor" }, "cofre": number | null,
      "formas": [{ "nome", "valor" }], "fiadoRecebido": { "fiado", "salario" },
      "maisVendidos": [{ "nome", "qtd", "valor" }]  (3 primeiros),
      "porGarcom": [{ "nome", "valor" }],
      "semana": [{ "dia", "valor" }] (7, hoje por último), "mes": number }
    ```
  - `dono_mais_vendidos(p_tenant text, p_agora timestamptz default now()) returns jsonb` — lista completa no mesmo formato de `maisVendidos`.
- Regras (portar do site, não reinventar):
  - Venda conta (`saleCountsAsRevenue`, `core/calculos.js:9`): `status='closed'`, `deliveryStatus<>'cancelado'`, não `canceled`, `deleted_at is null`. Momento = `closedAt||openedAt`.
  - `vendido` = Σ `data.total`; `formas` = Σ `payments[].amount` por `_escritorio_metodo`, nome por `_escritorio_forma_nome` (como `somaPorMetodo`, sem `pularParcial`); `pedidos` = contagem; `ticket` = vendido/pedidos (0 sem pedido).
  - `ontemNestaHora` = mesma conta na janela de ontem cortada em `p_agora - 24h`.
  - `abertas` = `status='open'` não canceladas, qualquer dia; valor a receber = Σ itens não cancelados (`price*qty`) − Σ `partialPayments` não estornados.
  - Mais vendidos = itens não cancelados das vendas que contam + das comandas abertas da janela; qtd = `weight.kg` ou `qty`; ordem por valor desc.
  - Por garçom = itens não cancelados das vendas que contam, por `item.operatorName` senão `sale.operatorName` senão "—".
  - Cancelamentos = itens com `canceled` e `canceledAt` na janela (valor `price*qty`) + vendas com `canceled` e `canceledAt||closedAt` na janela (valor `total`, só se nenhum item delas já contou). `onde` = "Mesa N" / "Comanda #N" pelo `tableNumber`/`orderNumber`.
  - Descontos = vendas que contam com `discount>0` e `discountKind in ('manual','cupom')`.
  - Estornos = `partialPayments[]` com `reversed` e `reversedAt` na janela + `member_debt_entries` com `reversed` e `reversed_at` na janela.
  - Caixas: modo por operador = linhas de `cash_turnos` com `turno` não nulo; senão `cantina2:cashSession`. `esperadoDinheiro` = `openingAmount` + pagamentos `dinheiro` não `partial` das vendas do turno (`vendaEntraNoCaixa`, `operacao/caixa.js:121`) + movimentos `origin in ('parcial','parcial-estorno')` em dinheiro (estorno subtrai) + suprimentos em dinheiro − sangrias em dinheiro (manuais, sem `origin` de parcial), como `renderCaixaAberto` (`operacao/caixa.js:134-143`).
  - Sangrias = `cantina2:cashMovements` `type='sangria'`, sem `origin`, `at` na janela. Cofre = saldo do bloco do cofre como a tela do Cofre lê (achar com `grep -rn "cofre" assets/js/operacao`); null se não houver.
  - Caixas com diferença = `cantina2:cashHistory` com `diff<>0` e `closedAt` na janela, mais o último fechamento antes do início da janela se tiver `diff<>0`.
  - Fiado recebido = `member_debt_entries` `type='payment'`, não estornadas, na janela, separadas `method='salario'`.
  - `semana`/`mes`: `vendido` por dia da virada; `mes` = do dia 1 do mês da janela até agora.
  - Índice só se o `explain` do teste com 5.000 vendas passar de 300 ms.

- [ ] **Step 1: Escrever `t-dono-resumo.js`** semeando `sales` de t-a com `p_agora = '2026-12-10T21:42:00-03:00'` e virada 5:
  - V1 fechada 20:00 total 100, pagamentos pix 60 + dinheiro 40, garçom Ana, item Chopp 2×20 + Porção 1×60 → conta.
  - V2 fechada **10/12 01:30** total 50 → fica em 09/12 (`semana` do dia 09 inclui 50; `vendido` não).
  - V3 fechada 10/12 05:00 total 30 fiado → conta; `formas` tem "Fiado" 30.
  - V4 cancelada 19:00 total 80 → `cancelamentos.qtd` inclui 1 venda, valor 80; não entra em vendido.
  - V5 fechada 21:00 total 50 (item Água 2×30 − desconto 10) com item cancelado (Bob, 2×15) e `discount 10 discountKind 'manual'` → cancelamento 30 por Bob; descontos 1/10.
  - V6 aberta (comanda #7) 2 itens 25, parcial 10 estornado às 21:10 → `abertas {qtd:1, valor:50}`, `estornos {qtd:1, valor:10}`.
  - V7 com `total: "abc"` e `closedAt: "lixo"` → ignorada, sem erro.
  - Asserts exatos: `vendido 180` (100+30+50), `pedidos 3`, `ticket`, `ontemNestaHora` com uma venda de 09/12 20:00 = 40 → valor 40, `maisVendidos[0].nome`, `porGarcom` ordenado.
  - Caso vazio: t-b sem nada → `vendido 0`, listas `[]`, `cofre null`, sem erro.
  - Caso "bate com o Resumo": virada 0, comparar `vendido` e `formas` com os números do Resumo calculados no próprio teste pela regra do site (função JS copiada de `saleCountsAsRevenue` + `somaPorMetodo`).
  - Caixa por operador: uma linha em `cash_turnos` com `turno {openingAmount:100, openedAt, openedBy:'Caio'}` + V1 no turno → `esperadoDinheiro 140`.
- [ ] **Step 2: Rodar e ver falhar** — `node db/t-dono-resumo.js` → `function public.dono_resumo does not exist`.
- [ ] **Step 3: Implementar a migration** com as regras acima (CTE por cartão, cada bloco do `app_data` lido uma vez).
- [ ] **Step 4: Rodar e ver passar**; rodar `t-dono-acesso.js` de novo.
- [ ] **Step 5: Isolamento** com `dono_resumo`/`dono_mais_vendidos` → `0 falha(s)`.
- [ ] **Step 6: Commit** `feat(dono): números do dia no banco para a página do dono (t-dono)`.

### Task 4: Página `dono/`

**Files:**
- Create: `dono/index.html`, `dono/dono.js`, `dono/dono.css`, `dono/manifest.webmanifest`

**Interfaces:**
- Consumes: `dono_eu`, `dono_resumo`, `dono_mais_vendidos`, `dono_acessos_listar`, `dono_convite_gerar`, `dono_acesso_remover`, `dono_virada_definir`, `dono_aceitar_convite` (Tasks 1 e 3); `POST functions/v1/dono` (Task 2).
- Produces: telas `entrar`, `gerente` (entrar / primeiro acesso), `totp` (cadastro e código), `semAcesso`, `painel`, folha `acessos`.

- [ ] **Step 1: Estrutura** — `index.html` copia de `painel/index.html` a CSP (acrescentar nada além do que já tem), fontes, favicon, supabase-js 2.117.0 com SRI, Turnstile; `<link rel="manifest" href="manifest.webmanifest">`; manifest `{ "name": "Commandah Dono", "short_name": "Dono", "start_url": "/dono/", "scope": "/dono/", "display": "standalone" }` com os ícones de `../manifest.webmanifest`. `dono.css` com os tokens de `painel/painel.css` + os estilos da maquete A (claro e escuro por `prefers-color-scheme`).
- [ ] **Step 2: Entrada e 2FA** — dono: e-mail + senha + Turnstile (como `escEntrarComSenha`, `assets/js/sistema/escritorio.js:98`); depois `mfa.listFactors`: sem fator → cadastro obrigatório (copiar `escritorioCadastrarTotp`, `escritorio.js:157`, sem "Agora não"); com fator → pedir código e `challengeAndVerify`. "Sou gerente" → entrar ou primeiro acesso (código, nome, e-mail, senha → função `dono` → entra). `dono_eu()` vazio → "Esta conta não tem acesso à página do dono". Erros `sem permissao` em qualquer leitura → `signOut` e volta à entrada.
- [ ] **Step 3: Painel** — copiar a maquete A inteira (cabeçalho "Quarta, 10/12 · atualizado 21:42" + nome; menu com Sair, "Trocar de estabelecimento" se >1 e, para gerente, "Ligar outro estabelecimento"); os 7 cartões na ordem do spec, preenchidos de `dono_resumo`; "Pontos de atenção" vira "Nada fora do normal hoje" com N=0; "Ver todos" abre `dono_mais_vendidos`. Variação: `+N% sobre ontem nesta hora (R$ X)`; sem ontem → só o valor de ontem.
- [ ] **Step 4: Atualização** — `setInterval` 60 s só com `document.visibilityState==='visible'`, e ao `visibilitychange` para visível. Falha de rede: mantém os cartões e mostra "Sem internet — números de HH:MM"; últimos números guardados em `localStorage` (`commandah-dono-ultimo:<tenant>`) para abrir sem rede.
- [ ] **Step 5: Pessoas com acesso (só papel dono)** — lista (nome, e-mail, "desde DD/MM/AAAA", Remover com confirmação na própria folha); "Gerar código para um gerente" mostra o código e o texto: `Entre em app.commandah.com.br/dono, toque em "Sou gerente" e use o código XXXX-XXXX-XXXX. Vale por 7 dias.` com botão Copiar; linha "O dia vira às [HH:00]" (select 0–23) → `dono_virada_definir`.
- [ ] **Step 6: Conferir** — servir com `python -m http.server` e abrir em 390 e 1366, claro e escuro, com dados da bancada (ALLOWED_ORIGINS local) ou com `dono_resumo` simulado no console; comparar lado a lado com a maquete A; testar: gerente removido → volta à entrada; desligar a rede → aviso "Sem internet". Capturas em `../auditoria-2026-11-03/out-dono/`.
- [ ] **Step 7: Commit** `feat(dono): página do dono no celular (t-dono)`.

### Task 5: Ajuda, Novidades e PR

**Files:**
- Modify: `ajuda/artigos.js`, `ajuda/index.html` (`?v=`), `assets/js/sistema/novidades.js`; `node scripts/bump-version.js` se mexer em `assets/`.

- [ ] **Step 1:** Artigo "Acompanhar o estabelecimento pelo celular" (`atualizado:'DD/MM/AAAA'` do dia do PR): abrir `app.commandah.com.br/dono`, instalar na tela inicial, autenticador obrigatório, liberar e remover gerente, o dia vira às 05:00 e como mudar. Sem detalhe interno.
- [ ] **Step 2:** Entrada em NOVIDADES para dono/admin, no formato das vizinhas.
- [ ] **Step 3:** `node scripts/check-app.js && node scripts/check-load-order.js` → sem erro.
- [ ] **Step 4: Commit** `docs(dono): ajuda e novidades da página do dono (t-dono)`; push e PR rascunho para `main` com o resumo, as capturas e "precisa de: migrations 20270103000000/20270103010000 e função dono em produção (com sim do dono)".
