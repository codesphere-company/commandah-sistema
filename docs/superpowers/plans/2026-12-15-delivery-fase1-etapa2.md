# Delivery fase 1, etapa 2: Edge Function `delivery` + conector iFood (loja de teste) — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedidos da loja de teste do iFood entram sozinhos na fila Apps › Delivery a cada 30 s, e os botões da fila (aceitar, recusar, preparo, pronto, saiu, concluir) falam com o iFood.

**Architecture:** Edge Function `delivery` (Deno) com duas rotas: `buscar` (cron do pg_cron a cada 30 s, segredo do vault) e `acao` (front, JWT do colaborador). Regras puras em `regras.ts`, conector iFood em `ifood.ts` com `fetch` injetável, ambos testados com `deno test`. Token do iFood guardado em tabela só do servidor. O front manda um sinal de vida por minuto; sem sinal há 2 min, o servidor não aceita sozinho.

**Tech Stack:** Supabase (Postgres, pg_cron, pg_net, vault), Edge Functions Deno 2 (`npx -y deno@2`), front JS clássico sem build, bancada Playwright em `../auditoria-2026-11-03`.

**Spec:** `docs/superpowers/specs/2026-12-15-delivery-fase1-design.md` (seções 2, Segurança, Testes, Etapa 2). Referência da API: `docs/superpowers/notes/ifood-api.md` (lida no portal em 15/12).

## Global Constraints

- Base `https://merchant-api.ifood.com.br`; token `POST /authentication/v1.0/oauth/token`, form-urlencoded, `grantType=client_credentials`; renovar pelo `expiresIn` (nunca tempo fixo), pedir novo em 401.
- Secrets já gravados: `IFOOD_TESTE_CLIENT_ID`, `IFOOD_TESTE_CLIENT_SECRET`. Produção (`IFOOD_CLIENT_ID/SECRET`) só depois da homologação: nesta etapa só existe ambiente `teste`.
- Segredo do cron: env `DELIVERY_SEGREDO` = vault `delivery_segredo` (mesmo valor), cabeçalho `x-segredo`.
- Nada de escrita direta do front nas tabelas `delivery_*`: só Edge Function ou RPC.
- `acao` aceita dono (`tenant_owners`) e colaborador ativo `admin` ou `caixa` (mesmo padrão de `caller()` em `supabase/functions/nfce/index.ts`); cozinha só lê.
- Plataforma só muda o status no banco depois de responder 2xx.
- Status só avança: `novo → aceito → preparo → pronto → saiu → concluido`; `recusado`/`cancelado` são finais.
- Front: `singleFlight` nas ações, escape com `h`/`jsArg`, `node scripts/bump-version.js` depois de mexer em `assets/`, `check-app` e `check-load-order` verdes.
- Central de Ajuda (`ajuda/artigos.js`, `atualizado:'15/12/2026'`) e NOVIDADES no mesmo PR.
- Publicar (migration, secret, deploy da função, merge) só com o "sim" do dono.

## Rulings sobre o spec (decididos ao planejar)

1. **Prazo do aceite do iFood = `createdAt` + 8 min** (documentação oficial, página Eventos), não 5 min. 99Food/Keeta seguem 5 min na etapa 6. Custo se errado: o relógio da fila mostra 3 min a mais; o iFood cancela antes do zero.
2. **Polling:** usar `GET /events/v1.0/events:polling` com `x-polling-merchants` e `POST /events/v1.0/events/acknowledgment` (corpo = `[{id}]`), como no spec. A página de Endpoints mostra `orders:polling`/`orders:acknowledgment`; os caminhos ficam em constantes em `ifood.ts` e o primeiro teste na loja de teste decide. Custo se errado: trocar duas constantes.
3. **Sinal de vida já nesta etapa:** coluna `delivery_config.sinal_em` + RPC `delivery_sinal()`, chamada a cada 60 s por qualquer aparelho logado com permissão `delivery`. O spec põe isso no processador (etapa 3); sem ele o decisor desta etapa nunca aceitaria sozinho. Custo se errado: um PC com o sistema aberto mas sem ninguém olhando conta como "vivo".
4. **Rota `conectar` fica para a etapa 4** (Configurar). Nesta etapa a loja de teste é ligada a um estabelecimento por SQL na publicação, com o "sim" do dono (ele escolhe qual).
5. **Pedido de cancelamento do cliente** (Plataforma de negociação, eventos HSD/HSS) fica fora: só gravamos o evento. `CAR` e `CARF` são pedidos de cancelamento nossos/do sistema e só mudam `obs`.
6. **Aceite automático nesta etapa não cria venda** (isso é a etapa 3). Só a loja de teste está ligada, então nenhum cliente real é afetado.
7. **Sem config gravada:** `aceite='manual'`, `rede_seg=180`, `sem_vinculo='aceitar'` (padrões do spec).

## Review Focus

1. Evento repetido (o iFood reentrega o que não teve ack, e o cron pode rodar duas vezes ao mesmo tempo): nenhum pedido duplicado nem status voltando para trás.
2. Falha no meio do lote: evento que deu erro **não** recebe ack (volta no próximo polling); os que deram certo recebem.
3. Token expirado ou 401 no meio do lote: renova uma vez e repete; nunca pede token a cada 30 s.
4. Ação do front em pedido de outro estabelecimento, ou de colaborador garçom/cozinha: 403 sem chamar o iFood.
5. iFood fora do ar (5xx, timeout): `buscar` não derruba nada, não dá ack, loga; `acao` devolve erro legível e o status no banco não muda.

---

### Task 1: Migration da etapa 2

**Files:**
- Create: `supabase/migrations/20270109000000_delivery_etapa2.sql`
- Test: `scripts/test-isolamento.js` (já cobre tabelas novas automaticamente) + teste SQL na bancada `../auditoria-2026-11-03/db/t-delivery-etapa2.sql`

**Interfaces:**
- Produces:
  - `delivery_config.sinal_em timestamptz` (null = nunca).
  - `delivery_tokens(plataforma text, ambiente text, token text, expira_em timestamptz, primary key(plataforma, ambiente))`, RLS ligada, sem policy, `revoke all` de public/anon/authenticated.
  - `public.delivery_sinal() returns void` security definer, `search_path=''`: faz upsert em `delivery_config(tenant_id, sinal_em=now())` para `current_tenant_id()`; recusa (exception) sem tenant. `grant execute ... to authenticated`.
  - Cron `delivery-buscar` `'30 seconds'`: `net.http_post` para `.../functions/v1/delivery`, corpo `{"rota":"buscar"}`, cabeçalho `x-segredo` do vault `delivery_segredo`, só `where exists (select 1 from public.delivery_lojas where ligado)`. Dentro do mesmo `do $$ ... if exists pg_cron and pg_net` de `20261230000000_cobranca_lote.sql`.
  - Cron `delivery-limpar` diário 04:10: apaga `delivery_eventos` com `recebido_em < now()-7 days`; `update delivery_pedidos set bruto=null where criado_em < now()-90 days`.

- [ ] **Step 1: Teste SQL que falha** — na bancada: aplicar só a fase 1, rodar `t-delivery-etapa2.sql` que confere: coluna `sinal_em` existe; `delivery_tokens` tem RLS e `authenticated` não consegue `select`; `delivery_sinal()` como usuário do tenant A grava `sinal_em` só na linha de A; sem tenant dá erro.
  Run: `psql -p 54552 -f db/t-delivery-etapa2.sql` · Expected: erro "column sinal_em does not exist".
- [ ] **Step 2: Escrever a migration** com o que o bloco Interfaces lista.
- [ ] **Step 3: Rodar o teste SQL** · Expected: todas as linhas `ok`.
- [ ] **Step 4: Teste de isolamento** — `bash scripts/banco-teste/montar.sh && node scripts/test-isolamento.js` · Expected: `0 falhas`, tabelas +1 (58).
- [ ] **Step 5: Commit** `feat(delivery): migration da etapa 2 (sinal de vida, token, cron)`.

### Task 2: Regras puras (`regras.ts`)

**Files:**
- Create: `supabase/functions/delivery/regras.ts`, `supabase/functions/delivery/regras_test.ts`, `supabase/functions/delivery/fixtures/pedido-delivery.json` (o exemplo "delivery immediate" da página Detalhes de pedido, copiado de `docs/superpowers/notes/ifood-api.md` + um item com `options` e pagamento `OFFLINE` CASH com troco).

**Interfaces:**
- Produces:
  - `type Status = 'novo'|'aceito'|'preparo'|'pronto'|'saiu'|'concluido'|'recusado'|'cancelado'`
  - `mapearPedidoIfood(o: any, tenantId: string): LinhaPedido` — `ext_id=o.id`, `codigo_curto=o.displayId`, `status='novo'`, `cliente={nome, telefone: phone.number, localizador: phone.localizer}` (sem `documentNumber`), `endereco` = `delivery.deliveryAddress` (formattedAddress, neighborhood, complement, reference, city, state, postalCode) ou null, `entrega_por` = `MERCHANT→'loja'`, senão `'plataforma'`; `tipo` = orderType; `pagamento={app: prepaid, entrega: pending, formas:[{tipo, metodo, valor, bandeira, troco}]}`; `itens=[{ext_codigo: externalCode||null, nome, qtd: quantity, preco: unitPrice, total: totalPrice, obs, opcoes:[{nome, grupo, qtd, preco}] , product_id:null}]`; `total=total.orderAmount`, `taxa_entrega=total.deliveryFee`, `desconto=total.benefits`; `prazo_aceite = createdAt + 8 min` (Ruling 1); `agendado_para = schedule.deliveryDateTimeStart || null` (vai em `obs` se a coluna não existir); `bruto=o`.
  - `statusDeEvento(code: string): Status | null` — `CFM→aceito`, `PRS→preparo` (o iFood pode mandar), `RTP→pronto`, `DSP→saiu`, `CON→concluido`, `CAN→cancelado`; demais → null.
  - `avanca(atual: Status, novo: Status): boolean` — true só se `novo` vem depois na ordem, ou `novo` é `cancelado`/`recusado` e `atual` não é final.
  - `decidirAceite(p: {status, criado_em, itens}, cfg: {aceite, rede_seg, sem_vinculo, sinal_em}, agoraMs: number): null | 'auto' | 'rede'`.

- [ ] **Step 1: Testes que falham** (`regras_test.ts`, `Deno.test`, `assertEquals` de `jsr:@std/assert`):
  - `mapeia pedido delivery`: da fixture → `codigo_curto '1234'`, `total 33`, `taxa_entrega 8`, `entrega_por 'plataforma'`, `itens[0].ext_codigo 'ITEM001'`, `prazo_aceite '2026-10-05T18:42:52.266Z'`, `cliente` sem campo de documento.
  - `mapeia entrega própria e troco`: `deliveredBy MERCHANT → 'loja'`; forma `CASH OFFLINE changeFor 50 → troco 50`.
  - `pedido sem phone nem endereço não quebra` (TAKEOUT).
  - `statusDeEvento`: os 6 mapeados e `'ADR' → null`.
  - `avanca`: `pronto→preparo false`, `novo→aceito true`, `concluido→cancelado false`, `saiu→cancelado true`.
  - `decidirAceite` com `agora` fixo: auto + sinal há 60 s → `'auto'`; auto + sinal há 3 min → `null`; auto + `sinal_em null` → `null`; manual + rede 180 + chegou há 200 s + sinal ok → `'rede'`; manual + rede 180 + chegou há 100 s → `null`; manual + rede 0 → `null`; `sem_vinculo 'segurar'` + item `product_id null` → `null`; status `aceito` → `null`.
  Run: `npx -y deno@2 test supabase/functions/delivery/regras_test.ts` · Expected: FAIL (módulo não existe).
- [ ] **Step 2: Implementar `regras.ts`** (valores em reais como número; arredondar a 2 casas com `Math.round(x*100)/100`).
- [ ] **Step 3: Rodar** · Expected: todos PASS.
- [ ] **Step 4: Commit** `feat(delivery): regras puras do pedido iFood e decisor de aceite`.

### Task 3: Conector iFood (`ifood.ts`)

**Files:**
- Create: `supabase/functions/delivery/ifood.ts`, `supabase/functions/delivery/ifood_test.ts`

**Interfaces:**
- Consumes: nada das outras tasks.
- Produces: `criarIfood(dep: { fetch: typeof fetch; clientId: string; clientSecret: string; lerToken(): Promise<{token,expira_em}|null>; gravarToken(t: string, expiraEm: Date): Promise<void>; agora(): number })` → objeto com:
  - `buscarEventos(merchantIds: string[]): Promise<Evento[]>` — `GET /events/v1.0/events:polling`, `x-polling-merchants: ids.join(',')`, até 100 ids; 204 → `[]`.
  - `confirmarEventos(ids: string[]): Promise<void>` — `POST /events/v1.0/events/acknowledgment`, corpo `ids.map(id=>({id}))`; nada se lista vazia.
  - `pedido(id)`, `aceitar(id)` (`/confirm`), `preparo(id)` (`/startPreparation`), `pronto(id)` (`/readyToPickup`), `despachar(id)` (`/dispatch`, corpo `{"deliveredBy":"MERCHANT"}`), `motivosRecusa(id)` (`GET /cancellationReasons` → `reasons`), `recusar(id, codigo)` (`/requestCancellation`, `{"reason":codigo}`).
  - Erro da plataforma → `throw new ErroPlataforma(status, textoCurto)`.
  - Token: usa o guardado se `expira_em - agora > 60 s`; senão pede (`expira_em = agora + expiresIn*1000`) e grava. Em 401 numa chamada: pede token novo **uma** vez e repete; 401 de novo → `ErroPlataforma(401)`.
  - Caminhos em constantes `CAMINHO_POLLING`, `CAMINHO_ACK` no topo (Ruling 2).
- [ ] **Step 1: Testes que falham** com `fetch` falso que grava as chamadas:
  - `reusa token válido` (2 chamadas seguidas → 1 pedido de token);
  - `renova token perto de expirar` (`expira_em` daqui a 30 s → pede novo);
  - `corpo do token` é form-urlencoded com `grantType=client_credentials`;
  - `401 renova e repete uma vez`; `401 duas vezes lança ErroPlataforma(401)`;
  - `polling 204 devolve []`; `polling manda x-polling-merchants`;
  - `ack vazio não chama`; `ack manda [{id}]`;
  - `despachar manda deliveredBy MERCHANT`; `recusar manda reason`;
  - `500 lança ErroPlataforma(500)`.
  Run: `npx -y deno@2 test supabase/functions/delivery/ifood_test.ts` · Expected: FAIL.
- [ ] **Step 2: Implementar `ifood.ts`.**
- [ ] **Step 3: Rodar** · Expected: PASS.
- [ ] **Step 4: Commit** `feat(delivery): conector iFood com token guardado e renovação em 401`.

### Task 4: Rotas `buscar` e `acao` (`index.ts` + `fluxo.ts`)

**Files:**
- Create: `supabase/functions/delivery/fluxo.ts` (lógica com banco e conector injetados), `supabase/functions/delivery/fluxo_test.ts`, `supabase/functions/delivery/index.ts` (só `Deno.serve`, CORS de `_shared/cors.ts`, cria `admin` e o conector e chama `fluxo`).

**Interfaces:**
- Consumes: Task 2 (`mapearPedidoIfood`, `statusDeEvento`, `avanca`, `decidirAceite`), Task 3 (`criarIfood`).
- Produces:
  - `buscar(dep: { banco: Banco; ifood: Conector; agora(): number }): Promise<{eventos:number, novos:number, aceitos:number, erros:number}>`:
    1. lojas `ligado=true and plataforma='ifood' and ambiente='teste'`; nenhuma → retorna zeros sem chamar o iFood.
    2. `buscarEventos` → para cada evento: `insert delivery_eventos on conflict do nothing`; já processado → só entra no ack. `PLC` → `pedido(orderId)` → `mapearPedidoIfood` → `insert delivery_pedidos on conflict (plataforma, ext_id) do nothing`. Outro código com `statusDeEvento` → update só se `avanca`. `CAN` grava `obs` com `CANCEL_REASON`. Marca `processado=true`. Erro num evento → conta em `erros`, **não** entra no ack.
    3. `confirmarEventos(ids ok)`.
    4. Decisor: pedidos `novo` das lojas lidas, com a config do tenant (padrões da Ruling 7) → `aceitar(ext_id)` → `status='aceito', aceito_em=now, aceito_por` ('auto'|'rede'). Falha → fica `novo`, loga.
  - `acao(dep, quem: {tenantId, nome}, corpo: {acao, id, motivo?})`: acoes `aceitar|recusar|motivos|preparo|pronto|despachar|concluir`. Lê o pedido **filtrando por `tenant_id = quem.tenantId`** (não achou → 404). `motivos` → lista do iFood. `despachar` só se `entrega_por='loja'` (senão 400). `concluir` só local, só `entrega_por='loja'` e status `saiu`. Confere `avanca`; chama o iFood; 2xx → update status (+ `aceito_em/aceito_por=quem.nome` no aceitar, `pronto_em`, `saiu_em`). `ErroPlataforma` → `{ok:false, erro:'O iFood não aceitou agora (código N). Tente de novo.'}` e status igual.
  - `index.ts`: `{rota:'buscar'}` exige `x-segredo === DELIVERY_SEGREDO` (senão 401); `{rota:'acao'}` exige JWT e `caller()` igual ao do nfce, só `owner`, `admin`, `caixa` (senão 403). Rota desconhecida → 400.
- [ ] **Step 1: Testes que falham** (`fluxo_test.ts`, banco e conector falsos em memória):
  - `sem loja ligada não chama o iFood`;
  - `PLC cria pedido novo e dá ack`; `PLC repetido não duplica e dá ack`;
  - `erro no pedido(orderId) não dá ack desse evento, dá dos outros`;
  - `RTP depois de CON não volta status`; `CAN grava cancelado e motivo`;
  - `decisor aceita com sinal recente e grava aceito_por auto`; `iFood recusa o confirm → fica novo`;
  - `acao de outro tenant → 404 sem chamar o iFood`;
  - `despachar com entrega da plataforma → 400`;
  - `acao com 500 do iFood → ok:false e status igual`;
  - `concluir entrega própria saiu → concluido sem chamar o iFood`.
  Run: `npx -y deno@2 test supabase/functions/delivery/` · Expected: FAIL nos novos.
- [ ] **Step 2: Implementar `fluxo.ts` e `index.ts`.**
- [ ] **Step 3: Rodar a pasta toda + `npx -y deno@2 check supabase/functions/delivery/index.ts`** · Expected: PASS e check sem erro.
- [ ] **Step 4: Commit** `feat(delivery): rotas buscar (cron) e acao (fila) da função delivery`.

### Task 5: Front — botões da fila e sinal de vida

**Files:**
- Modify: `assets/js/vendas/delivery-fila.js` (`dlvAcao`, novo `dlvSinal`), `assets/js/core/navegacao.js` (chamar `dlvSinal()` onde a permissão `delivery` já é conferida, linha ~446), `index.html` (só `?v=`).
- Test: `../auditoria-2026-11-03/e2e/t246-delivery-acoes.js`

**Interfaces:**
- Consumes: rota `acao` da Task 4 (`{rota:'acao', acao, id, motivo?}` → `{ok, erro?, motivos?}`), RPC `delivery_sinal` da Task 1.
- Produces:
  - `dlvSinal()` — no máximo 1 chamada a cada 60 s (`dlvSinal._ult`), só se a permissão inclui `delivery`; erro é silencioso (console).
  - `dlvAcao(acao, id)` — `singleFlight('dlv:'+id, ...)`; em modo demonstração mantém o toast atual; senão `supabaseClient.functions.invoke('delivery', {body:{rota:'acao', acao, id}})`; ok → `renderDelivery()`; `ok:false` → toast com `erro`.
  - Recusar: pede `motivos`, mostra a lista no modal de escolha que o sistema já usa (procurar com `grep -rn "function .*[Ee]scolh" assets/js/core`; se não houver, `confirm`-like do sistema com `<select>` dentro do modal padrão `openModal`), manda `{acao:'recusar', id, motivo}`. Mesmo visual das maquetes A (botão `ag-bt dlv-perigo`).
- [ ] **Step 1: Teste e2e que falha** (`t246`): fakesupa responde `functions/v1/delivery`; com pedido real `novo` na tabela: clicar Aceitar manda `{rota:'acao',acao:'aceitar',id}` e recarrega; resposta `ok:false` mostra o toast com o texto; duplo clique manda 1 chamada; em demonstração nada é chamado; Recusar mostra os motivos `501`/`503` e manda o escolhido; `delivery_sinal` chamado 1 vez em 2 trocas de tela dentro de 60 s.
  Run: `node e2e/t246-delivery-acoes.js` · Expected: FAIL.
- [ ] **Step 2: Implementar**, `node scripts/bump-version.js`.
- [ ] **Step 3: Rodar t246, t244, t245, `check-app`, `check-load-order`** · Expected: tudo ok.
- [ ] **Step 4: Commit** `feat(delivery): botões da fila falam com o iFood e sinal de vida do aparelho`.

### Task 6: Ajuda, NOVIDADES e roteiro de publicação

**Files:**
- Modify: `ajuda/artigos.js` (artigo `delivery-fila`: aceite automático só com o Commandah aberto em algum aparelho; recusar pede motivo; `atualizado:'15/12/2026'`), `ajuda/index.html` (`?v=`), `assets/js/sistema/novidades.js` (entrada `2026-12-15-delivery-ifood-teste`, perms `['delivery']`, texto curto: "Fila do Delivery ligada ao iFood (em teste)"), `docs/HANDOFF.md` (roteiro abaixo).
- [ ] **Step 1:** escrever os textos (para quem opera, sem detalhe interno).
- [ ] **Step 2:** `node scripts/check-app.js` · Expected: OK.
- [ ] **Step 3: Roteiro de publicação no HANDOFF** (cada passo só com "sim" do dono):
  1. `openssl rand -hex 32` → `npx supabase secrets set DELIVERY_SEGREDO=<valor> --project-ref ezfoymdesmarpunmixbs` e `select vault.create_secret('<valor>','delivery_segredo','Segredo do cron da função delivery');`
  2. Migration `20270109000000` + `migration repair` (copiar o arquivo para a pasta principal, como na etapa 1).
  3. `npx supabase functions deploy delivery --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt --yes` (a rota `acao` confere o JWT por conta própria, como `nfce`).
  4. Ligar a loja de teste ao estabelecimento que o dono escolher: `insert into delivery_lojas(tenant_id, plataforma, merchant_id, ligado, ambiente, conectado_em) values ('<tenant>','ifood','<merchantId da loja de teste>', true, 'teste', now());` (merchantId no Portal do Desenvolvedor › loja de teste).
  5. Merge; conferir `?v=` no ar.
  6. Gerar pedido de teste no portal do iFood; ver chegar na fila em até 30 s; aceitar, pronto; cancelar outro pelo portal.
- [ ] **Step 4: Commit** `docs(delivery): ajuda, novidades e roteiro da etapa 2`.
