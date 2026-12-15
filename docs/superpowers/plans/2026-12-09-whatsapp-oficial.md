# WhatsApp na API oficial da Meta — plano de construção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a função `whatsapp` ganha o motor Meta (Cloud API) ao lado da Evolution, com janela de 24 h, modelos, controle de custo com trava/destrava e a tela "Escolhido"; o clube vira com o mesmo número.

**Architecture:** `whatsapp_instancias.motor` decide, por estabelecimento, se as ações vão para a Evolution (código de hoje, intocado) ou para `meta.ts` (cliente da Graph API). As ações do app mantêm nomes e respostas; ganham os campos opcionais `modelo`/`vars`. Custo é contado na hora em `whatsapp_cobrancas_meta` e conferido uma vez por dia com a Meta.

**Tech Stack:** Supabase (Postgres, RLS, Vault, pg_cron), Edge Function Deno/TS, JS clássico sem build, bancada `../auditoria-2026-11-03` (Node + Chrome + Postgres 18 local).

**Spec:** `docs/superpowers/specs/2026-12-09-whatsapp-oficial-design.md` (aprovado 09/12). Maquete: https://claude.ai/artifact/RUAT9SDrbc8VV9i2K8K6tU (prancha "Escolhido").

## Global Constraints

- Motor Evolution: comportamento e respostas idênticos aos de hoje (t150, t156, t159, t207 continuam passando sem mudança).
- Graph API: `https://graph.facebook.com/v23.0` (env `META_GRAPH_URL`, para a bancada apontar o servidor falso).
- Token, app secret e verify token só no Vault (`whatsapp_meta_token:<tenant>`, `whatsapp_meta_app_secret:<tenant>`, `whatsapp_meta_verify:<tenant>`); nunca no navegador nem em log.
- Janela aberta = `now() - ultima_entrada_em < 24 h`. Cores: verde > 3 h restantes; laranja ≤ 3 h; cinza = fechada.
- Limite padrão R$ 100; aviso a 80%; trava a 100%; destravar só dono/admin; cada destrava em `logAction`.
- Preço inicial por modelo pago: utility R$ 0,035; authentication R$ 0,035 (conferir na virada).
- Erros da função: `{ erro: 'janela_fechada' | 'limite_mes' | 'limite_meta' | 'modelo_pendente' }` com status 409.
- Texto de UI, comentários e commits em português; comentários citam `t-wameta`.
- Depois de mexer em `assets/js`/`assets/css`: `node scripts/bump-version.js`. Toda mudança de tela entra em `ajuda/artigos.js` + NOVIDADES no mesmo PR.
- Migration, deploy da função e publicação só com "sim" do dono.

## Review Focus

- Webhook com assinatura errada ou corpo alterado: 401 e nada gravado (Task 3 testa).
- Mesma mensagem de entrada entregue duas vezes pela Meta: uma linha só (Task 3 testa pelo `wamid`).
- Envio pago no exato limite (gasto + preço > limite): trava antes de chamar a Meta, não depois (Task 5 testa).
- Mês virou com `whatsapp_destravado_ate` no mês anterior: volta a travar (Task 5 testa).
- Erro de limite diário da Meta no meio do "Cobrar todos": para, os restantes ficam pendentes e nada é contado como pago (Task 6 testa).

---

### Task 1: Banco — motor, janela, custo e segredos

**Files:**
- Create: `supabase/migrations/20270103000000_whatsapp_meta.sql`
- Test: `../auditoria-2026-11-03/e2e/t220-wameta-banco.js`

**Interfaces:**
- Produces:
  - `whatsapp_instancias`: `motor text not null default 'evolution' check (motor in ('evolution','meta'))`, `meta_waba_id text`, `meta_phone_id text`, `meta_numero_exibido text`, `meta_nome_exibido text`, `meta_qualidade text`, `meta_limite_diario text`, `meta_app text check (meta_app in ('proprio','commandah'))`, `limite_mes numeric(10,2) default 100`, `destravado_ate date`.
  - `whatsapp_conversas.ultima_entrada_em timestamptz`; `whatsapp_registrar_mensagem` (mesma assinatura) passa a gravá-la quando `p_direcao='entrada'`.
  - Tabela `whatsapp_cobrancas_meta(id bigint identity pk, tenant_id text fk tenant_owners, wamid text, jid text, modelo text not null, categoria text not null check (categoria in ('utility','authentication')), preco numeric(10,4) not null, criada_em timestamptz default now(), unique (tenant_id, wamid))`. RLS: select só `is_admin_like()` do `current_tenant_id()`; escrita só service_role.
  - Tabela `whatsapp_custo_dia(tenant_id, dia date, valor_real numeric(10,2), pk (tenant_id, dia))`, mesma RLS.
  - Tabela `whatsapp_precos(categoria text pk, preco numeric(10,4) not null, desde date not null)` com as duas linhas iniciais; leitura `authenticated`, escrita service_role.
  - `whatsapp_meta_ler(p_tenant text) returns table(waba text, phone text, token text, app_secret text, verify text)` — service_role, lê `vault.decrypted_secrets`.
  - `whatsapp_meta_salvar(p_tenant, p_waba, p_phone, p_token, p_app_secret, p_verify, p_numero, p_nome text) returns void` — service_role; cria/atualiza os 3 segredos (padrão de `nfce_emissor_salvar_token`) e grava `motor='meta'`, `meta_app='proprio'`.
  - `whatsapp_custo_mes(p_tenant text) returns jsonb` — service_role: `{ gasto, pagos, gratis, top_modelo, limite, destravado, travado, perto }` do mês corrente (fuso America/Sao_Paulo). `gasto` = soma de `valor_real` dos dias conferidos + soma de `preco` dos dias sem conferência. `gratis` = saídas do mês em `whatsapp_mensagens` com a janela aberta. `destravado` = `destravado_ate >= current_date`. `travado` = `limite is not null and gasto >= limite and not destravado`. `perto` = `gasto >= 0.8 * limite`.

- [ ] **Step 1: Escrever o teste** `t220-wameta-banco.js` (padrão de `t150`: `H.up()`, `seed()`, `H.sql`). Casos: (a) entrada registrada atualiza `ultima_entrada_em`, saída não; (b) `whatsapp_meta_salvar` + `whatsapp_meta_ler` devolvem os 3 segredos e `motor='meta'`; (c) chamar de novo troca o token sem duplicar segredo; (d) `whatsapp_custo_mes` com 3 pagos de R$ 0,035 e limite R$ 0,10 → `travado=true`, `perto=true`; com `destravado_ate` = hoje → `travado=false`; com `destravado_ate` = mês passado → `travado=true`; (e) colaborador caixa não lê `whatsapp_cobrancas_meta` (0 linhas), admin lê; (f) `whatsapp_custo_dia` substitui o estimado do dia.
- [ ] **Step 2: Rodar e ver falhar:** `FAKE_STAFF_AUTH=1 node e2e/t220-wameta-banco.js ../wt-wa-oficial` → FALHA (colunas não existem).
- [ ] **Step 3: Escrever a migration.** Redefinir `whatsapp_registrar_mensagem` copiando o corpo atual de `20261126000000_whatsapp_conversas.sql` (ou da migration mais nova que a redefine) e acrescentando só a atualização de `ultima_entrada_em`. Comentário de volta atrás no topo, como nas outras.
- [ ] **Step 4: Rodar t220 e `node scripts/test-isolamento.js`:** tudo ok (tabelas novas entram sozinhas no isolamento).
- [ ] **Step 5: Commit** `feat(whatsapp): banco do motor Meta, janela e custo (t-wameta)`.

### Task 2: Servidor falso da Meta na bancada

**Files:**
- Create: `../auditoria-2026-11-03/e2e/fake-meta.js`
- Modify: `../auditoria-2026-11-03/e2e/fakesupa.js` (env `META_GRAPH_URL: process.env.FAKE_META_URL || 'http://localhost:54430'`)

**Interfaces:**
- Produces: `startFakeMeta(port=54430) → { calls, enviadas, modelos, ctl, assinar(corpo, segredo), entregar(url, corpo, segredo), close() }`. Rotas: `POST /:phone/messages` (texto, imagem, documento, template; devolve `{ messages:[{ id:'wamid.N' }] }`), `POST /:phone/media` (devolve `{ id:'media.N' }`), `GET /:media_id` (devolve `{ url }`), `GET /media-bin/:id` (bytes), `GET /:waba/message_templates` (lista `modelos` com `status`), `GET /:waba?fields=pricing_analytics...` (custo do dia vindo de `ctl.custoDia`). Exige `Authorization: Bearer token-meta-teste`. `ctl.limiteDiario = N` faz o (N+1)º cliente diferente do dia receber erro `131056`/`130429` como a Meta; `ctl.janelaFechada = Set(jid)` faz texto livre para esse número receber erro `131047`.
- [ ] **Step 1:** selftest `node e2e/fake-meta.js --selftest` (manda texto, modelo, mídia; confere `enviadas` e o erro de limite).
- [ ] **Step 2:** escrever o servidor até o selftest passar.
- [ ] **Step 3: Commit na bancada** (fora do repo; só registrar no LEIAME).

### Task 3: Webhook da Meta

**Files:**
- Create: `supabase/functions/whatsapp/meta.ts`
- Modify: `supabase/functions/whatsapp/index.ts` (roteamento de `?meta=<tenant>` antes do caminho da Evolution)
- Test: `../auditoria-2026-11-03/e2e/t221-wameta-webhook.js`

**Interfaces:**
- Consumes: `whatsapp_meta_ler`, `whatsapp_registrar_mensagem` (Task 1); `fake-meta.js` (Task 2).
- Produces em `meta.ts`: `credenciais(tenant): Promise<Cred | null>` (cache de 60 s); `assinaturaOk(corpoCru: string, cabecalho: string | null, appSecret: string): Promise<boolean>` (HMAC-SHA256, comparação em tempo constante); `webhookMeta(tenant: string, req: Request): Promise<Response>`.
- [ ] **Step 1: Teste t221.** Casos: GET com `hub.verify_token` certo devolve o `hub.challenge`, errado 403; POST com assinatura certa de mensagem de texto grava entrada (jid `<wa_id>@s.whatsapp.net`, `evo_id`=wamid, `ultima_entrada_em` preenchida); mesmo POST de novo não duplica; assinatura errada → 401 e 0 linhas; corpo alterado depois de assinar → 401; `statuses` delivered/read/failed viram entregue/lida/erro na mensagem pelo `wamid`; imagem de entrada grava tipo `imagem` com o `media_id` em `evo_id`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** Corpo cru lido uma vez (`await req.text()`) antes do JSON. Tenant desconhecido ou sem motor Meta → 404.
- [ ] **Step 4: t221 ok; t150, t156, t159, t207 sem mudança.**
- [ ] **Step 5: Commit** `feat(whatsapp): webhook da Meta assinado (t-wameta)`.

### Task 4: Envio pelo motor Meta (texto, conta, arquivo, mídia de entrada)

**Files:**
- Modify: `supabase/functions/whatsapp/meta.ts`, `supabase/functions/whatsapp/index.ts`
- Test: `../auditoria-2026-11-03/e2e/t222-wameta-envio.js`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces em `meta.ts`:
  - `janelaAberta(tenant, jid): Promise<boolean>` (lê `ultima_entrada_em`).
  - `enviarTextoMeta(tenant, nome, jid, texto)`, `enviarArquivoMeta(tenant, nome, jid, bytes, mime, nomeArq)`, `midiaMeta(tenant, mediaId) → { base64, mime }`.
  - `enviarModelo(tenant, nome, jid, modelo: NomeModelo, vars: Record<string,string>, imagemPng?: Uint8Array): Promise<{ ok: true, wamid } | { erro }>` — sobe a imagem em `/media` quando houver e usa no cabeçalho; grava a saída com `whatsapp_registrar_mensagem` (texto = prévia do modelo) e a linha em `whatsapp_cobrancas_meta` (preço de `whatsapp_precos` se a janela estava fechada, 0 se aberta).
  - `modeloAprovado(tenant, modelo): Promise<boolean>` (lista de `message_templates` com cache de 10 min); não aprovado → `{ erro:'modelo_pendente' }` (409).
  - `type NomeModelo = 'conta_comanda'|'cobranca_fiado'|'cobranca_link'|'nota_fiscal'|'extrato_mes'|'cardapio_link'|'pix_pagamento'|'consumo_liberado'|'pagamento_recebido'|'codigo_acesso'`.
- No `index.ts`: `motorDe(tenant)`; `enviar_texto`, `enviar_conta`, `enviar_arquivo`, `midia` desviam para o motor Meta. Campo novo opcional `modelo` + `vars` em `enviar_texto` e `enviar_conta`. Janela aberta: envio livre de hoje (conta = 1 imagem com legenda + texto do Pix); `modelo` ignorado. Fechada: com `modelo` → `enviarModelo`; sem → 409 `janela_fechada`. Ritmo (`reservar`) não é chamado no motor Meta.
- [ ] **Step 1: Teste t222.** Casos: janela aberta → texto livre sai e não grava custo; fechada sem modelo → 409 `janela_fechada` e nada sai; fechada com `modelo:'conta_comanda'` → 1 upload de mídia + 1 template com as 3 variáveis, linha de custo R$ 0,035; aberta com `modelo` → sai livre, custo 0; `enviar_arquivo` fechada → 409; `midia` de entrada devolve o base64 do falso; erro `131047` da Meta (janela que fechou no meio) → 409 `janela_fechada`; modelo em análise no falso → 409 `modelo_pendente` e nada sai; estabelecimento Evolution com o mesmo corpo → vai para o fake-evolution, nada na Meta.
- [ ] **Step 2–4:** falhar, implementar, passar (e os testes da Evolution sem mudança).
- [ ] **Step 5: Commit** `feat(whatsapp): envio pelo motor Meta com modelos (t-wameta)`.

### Task 5: Trava de custo, destrava e situação

**Files:**
- Modify: `supabase/functions/whatsapp/meta.ts`, `supabase/functions/whatsapp/index.ts`
- Test: `../auditoria-2026-11-03/e2e/t223-wameta-custo.js`

**Interfaces:**
- Consumes: `whatsapp_custo_mes` (Task 1), `enviarModelo` (Task 4).
- Produces:
  - Em `enviarModelo`, antes de chamar a Meta e só se a janela estiver fechada: `custo_mes.gasto + preco > limite` e não destravado → `{ erro:'limite_mes' }` (409), nada sai.
  - Ação `custo` (dono/admin): devolve o `jsonb` de `whatsapp_custo_mes` + `por_modelo` e `por_dia` do mês.
  - Ação `limite_salvar` (dono/admin) `{ limite?: number|null, destravar_mes?: true }`: grava `limite_mes` e/ou `destravado_ate` = último dia do mês; devolve o novo `custo`.
  - Ação `situacao` com motor Meta acrescenta `{ motor:'meta', numero, nome, qualidade, limite_diario, modelos:[{ nome, situacao }], custo }` (caixa recebe `custo` só com `{ travado, perto }`).
  - Ação `custo_conferir` (x-segredo `COBRANCA_SEGREDO`, chamada pelo agendamento): para cada estabelecimento Meta, busca o custo de ontem na Meta e grava `whatsapp_custo_dia`.
  - Migration `20270103010000_whatsapp_custo_cron.sql`: pg_cron diário 06:10 chamando `custo_conferir` (padrão de `20261128010000_notas_entrada_cron.sql`).
- [ ] **Step 1: Teste t223.** Casos: gasto 99,98 + 0,035 > 100 → trava sem chamar a Meta; janela aberta no mesmo estado → sai (grátis); `limite_salvar` por caixa → 403; admin destrava → próximo envio sai; `destravado_ate` do mês passado → trava; admin aumenta limite → sai; `situacao` do caixa não traz `gasto`; `custo_conferir` grava o valor do falso e `custo` passa a usar o real.
- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Commit** `feat(whatsapp): limite do mês com trava e destrava (t-wameta)`.

### Task 6: Envios automáticos, Cobrar todos e cardápio no motor Meta

**Files:**
- Modify: `supabase/functions/whatsapp/index.ts` (`mensagensCobranca`), `supabase/functions/cardapio/index.ts` (`mandarWhatsapp`)
- Create: `supabase/migrations/20270103020000_cobranca_avisos_admin.sql`
- Test: `../auditoria-2026-11-03/e2e/t224-wameta-automaticos.js`

**Interfaces:**
- Consumes: `enviarModelo`, trava (Tasks 4–5).
- Produces:
  - `mensagensCobranca` com motor Meta: `tipo='cliente'` → `pagamento_recebido` com `vars.valor` = `cobranca_reais(valor_pago_centavos ?? valor_centavos)` da cobrança ligada; `tipo='lote'` → `cobranca_link` com `vars.valor` e botão de URL com sufixo = `token_publico` da cobrança (URL do modelo: `https://app.commandah.com.br/pagar?c={{1}}`, sem `.html`: a Cloudflare redireciona `.html`); `tipo='admin'` → não manda: marca `enviada_em`, `falha='no_sistema'`. Erro `limite_meta`/`limite_mes` → não gasta tentativa, `proxima_em` = amanhã 08:00.
  - RPC `cobranca_avisos_admin(p_dias int default 7) returns setof (id, criada_em, texto)` — `security definer`, só `is_admin_like()`, linhas `tipo='admin'` do próprio estabelecimento.
  - `cardapio/index.ts`: motor Meta → modelo `codigo_acesso` (`vars.codigo`), categoria authentication.
- [ ] **Step 1: Teste t224.** Casos: pagamento confirmado gera 1 template `pagamento_recebido` com o valor; aviso admin não chama a Meta e aparece em `cobranca_avisos_admin` para admin e não para caixa; lote de 5 com `ctl.limiteDiario=3` → 3 enviados, 2 pendentes com `proxima_em` amanhã, 3 linhas de custo; código do cardápio sai como `codigo_acesso`.
- [ ] **Step 2–4:** falhar, implementar, passar.
- [ ] **Step 5: Commit** `feat(whatsapp): automáticos e cardápio no motor Meta (t-wameta)`.

### Task 7: Tela do WhatsApp — prancha "Escolhido"

**Files:**
- Modify: `assets/js/operacao/whatsapp.js`, `assets/js/vendas/conta-whatsapp.js`, `assets/js/vendas/fiado-whatsapp.js`, `assets/js/gestao/cobranca-fiado.js`, `assets/css/componentes.css`, `ajuda/artigos.js`, `assets/js/sistema/novidades.js`
- Test: `../auditoria-2026-11-03/e2e/t225-wameta-tela.js` (+ capturas 1366 e 390 em `out-wameta/`)

**Interfaces:**
- Consumes: ações `situacao`, `custo`, `limite_salvar`, `enviar_*` com `modelo`/`vars` (Tasks 4–6); `whatsapp_conversas.ultima_entrada_em`; RPC `cobranca_avisos_admin`.
- Produces:
  - `waJanela(conversa) → { aberta: boolean, restanteMs: number, cor: 'verde'|'laranja'|'cinza', rotulo: string }` (só motor Meta; Evolution devolve `null` e nada muda na tela).
  - Lista: faixa `.wa-faixa-janela` + rótulo (`21 h`, `2 h 15`, `só modelo`) e a legenda; conversa: selo "Janela fechada há N dias", aviso laranja, caixa desabilitada "Texto livre fechado" e botão "Escolher modelo" (janela `waEscolherModelo()` com prévia e custo, atalho para os botões de "Enviar para o cliente"; sem cliente ligado só `cardapio_link`).
  - Cada linha de "Enviar para o cliente" mostra "~R$ 0,04" com a janela fechada e passa `modelo` certo: Mandar conta `conta_comanda`; Cobrar e Cobrar todos `cobranca_fiado`; Pix de outro valor `pix_pagamento`; liberação `consumo_liberado`; nota `nota_fiscal`; extrato `extrato_mes` (`vars`: mês, compras, total); cardápio `cardapio_link`.
  - Faixa de custo (dono/admin): barra gasto × limite, mensagens pagas, respostas grátis, mais caro do mês, link "Ver por modelo e por dia" (modal com `listaPadraoHtml`); 80% → faixa amarela; travado → "Limite do mês atingido" com Destravar ("Liberar até o fim do mês" / "Aumentar o limite"), `logAction('WhatsApp: limite destravado …')`.
  - Botão "Avisos de recebimento (N)" para admin, abrindo a lista de `cobranca_avisos_admin`.
  - Erros 409 viram mensagens curtas: `janela_fechada` "O cliente não escreve há mais de 24 h: use uma mensagem pronta."; `limite_mes` "Limite do mês do WhatsApp atingido."; `limite_meta` "Limite diário da Meta atingido. O resto sai amanhã."; `modelo_pendente` "Mensagem pronta aguardando aprovação da Meta."
  - Artigo novo `whatsapp-oficial` em `ajuda/artigos.js`; NOVIDADES.
- [ ] **Step 1: Teste t225** (Chrome da bancada): conversa com entrada há 1 h → verde "23 h"; há 22 h → laranja; há 2 dias → cinza, caixa desabilitada, "Escolher modelo" manda `conta_comanda` e a mensagem aparece; caixa não vê a faixa de custo; admin vê, destrava e o log registra; estabelecimento Evolution: tela igual à de hoje (t207 passa).
- [ ] **Step 2: Capturas 1366 e 390** e comparação lado a lado com a prancha "Escolhido": faixa, cores, textos e rodapé iguais.
- [ ] **Step 3:** `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- [ ] **Step 4: Commit** `feat(whatsapp): tela da API oficial (janela, modelos, custo) (t-wameta)`.

### Task 8: Configurar WhatsApp (fase 1) e virada do clube

**Files:**
- Modify: `assets/js/sistema/whatsapp-config.js`
- Create: `scripts/whatsapp-meta-virar.md` (roteiro da virada, sem dados do clube)
- Test: `../auditoria-2026-11-03/e2e/t226-wameta-config.js`

**Interfaces:**
- Consumes: ação `situacao` com motor Meta (Task 5).
- Produces: cartão "API oficial" (número, nome exibido, qualidade, limite diário), lista dos modelos com situação (Aprovado / Em análise / Recusado), limite do mês editável + Destravar. Sem QR e sem botão Conectar no motor Meta.
- Roteiro da virada (`scripts/whatsapp-meta-virar.md`): (1) clube cria portfólio + app Meta com WhatsApp; (2) Claude cria os 10 modelos pela Graph API/MCP e espera aprovação; (3) fora do horário: tirar o número do aplicativo WhatsApp e desconectar a Evolution; registrar o número na Cloud API (código SMS); (4) `whatsapp_meta_salvar` com "sim" do dono; (5) configurar o webhook do app para `…/functions/v1/whatsapp?meta=<tenant>` com o verify token; (6) teste: mandar e receber uma mensagem, um modelo, conferir custo; (7) volta atrás: `update whatsapp_instancias set motor='evolution'` + QR (só se o número voltar ao aplicativo).
- [ ] **Step 1: Teste t226:** admin vê cartão, modelos e limite; caixa não abre a configuração; Evolution continua com QR.
- [ ] **Step 2–3:** implementar, passar, `bump-version`, checagens.
- [ ] **Step 4: Commit** `feat(whatsapp): configuração do motor Meta e roteiro da virada (t-wameta)`.

## Fora deste plano

- Assistente de conexão (visual D, Embedded Signup) — fase 2, depois da ME.
- Publicação: PR único, deploy da função e migrations com "sim"; virada do clube só depois dos modelos aprovados.
