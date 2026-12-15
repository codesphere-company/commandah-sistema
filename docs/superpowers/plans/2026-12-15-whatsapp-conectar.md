# WhatsApp oficial: Conectar com o Facebook — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O estabelecimento conecta o número pelo assistente "Conectar com o Facebook" (visual B), e o Commandah faz o resto: token, webhooks, contatos e histórico, 10 modelos e motor Meta. O número continua no WhatsApp Business do celular (coexistência).

**Architecture:** Um app Meta do Commandah, com app secret e verify token em secrets do projeto e um webhook único (`?meta=app`) que acha o estabelecimento pela WABA ou pelo phone id. Cada estabelecimento guarda só o token de negócio no Vault, vindo da troca do `code` do Embedded Signup. A ação `meta_conectar` da função `whatsapp` faz a conexão em etapas repetíveis. Os webhooks da coexistência (`smb_message_echoes`, `history`, `smb_app_state_sync`, `account_update`) gravam na mesma conversa.

**Tech Stack:** Supabase (Postgres, Vault, Edge Function Deno/TS), front JS clássico sem build, SDK do Facebook só na tela do assistente, bancada `../auditoria-2026-11-03` (Playwright + fakesupa + fake-meta).

**Spec:** `docs/superpowers/specs/2026-12-15-whatsapp-conectar-design.md` (decisões do dono de 15/12: pagamento = passo do cartão no assistente; clube só depois do CNPJ; aviso de inatividade com 10 dias). Base: `docs/superpowers/specs/2026-12-09-whatsapp-oficial-design.md` e o código do PR #606 neste branch.

## Global Constraints

- Branch `feat/whatsapp-meta`, worktree `../wt-wa-oficial`. Nada em produção. Migration, deploy, secrets e merge só com o "sim" do dono.
- Migration nova `supabase/migrations/20270108000000_whatsapp_conectar.sql`, aplicada depois das `20270103*`. Nunca editar migration existente.
- Secrets do projeto: `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN`, `META_CONFIG_ID`. O token de cada estabelecimento fica no Vault com o nome `whatsapp_meta_token:<tenant>`, que já existe.
- Graph pela `graphUrl()` de `meta.ts` (`META_GRAPH_URL`, na bancada `http://localhost:54430`).
- Coexistência: **não** chamar `POST /<phone>/register`. `smb_app_data` só uma vez por tipo, em até 24 h.
- Texto da tela em pt-BR curto, sem jargão. Molde da implantação (`sistema/primeiro-acesso.js`), tokens de `assets/css/tokens.css`, sem `style=` inline nem `!important` novo (skill `padrao-commandah`).
- O código copia a maquete B (https://claude.ai/artifact/SGUaj5NBNy38EtxXqGyz8k): trilha "Antes de começar › Entrar no Facebook › Confirmar no celular › Pronto", cartão central, "‹ Voltar" e "Sair do assistente".
- Só dono ou admin conectam (`quem.isAdmin`). O caixa só lê a situação.
- CSP do `index.html`: liberar `https://connect.facebook.net` (script-src) e `https://www.facebook.com` (frame-src e connect-src). Isso **precisa do ok do dono antes do merge**: o PR pergunta.
- Inatividade: faixa "Abra o WhatsApp Business no celular" quando o último eco do celular tiver mais de **10 dias** (a Meta desconecta com ~14).
- Cada task: `node scripts/bump-version.js` se mexer em `assets/`, depois `node scripts/check-app.js` e `node scripts/check-load-order.js`. Os t220–t227 continuam verdes.
- Testes novos na bancada: `t240`–`t243` em `../auditoria-2026-11-03/e2e/`, rodados com `FAKE_STAFF_AUTH=1 node e2e/<t>.js C:/Users/fabri/Documents/commandah/wt-wa-oficial`.

## Review Focus

1. **Payload do webhook de uma WABA desconhecida** (outro cliente do app ou ainda não gravado): responde 200 e não grava nada. Com 500, a Meta repetiria para sempre. Teste em t242.
2. **Conectar com o sync já feito antes** (o cliente refaz o assistente no mesmo dia): não chama `smb_app_data` de novo. A segunda chamada da Meta dá erro e travaria o "Pronto". Teste em t241.
3. **Cliente recusou compartilhar o histórico** (erro `2593109`): a conexão termina "Pronto" com "Conversas antigas: não compartilhadas", sem erro. Teste em t241.
4. **Eco do celular com o mesmo `id` de uma mensagem que o sistema mandou** (a Meta pode ecoar): não duplica a bolha, porque o `evo_id` é único. Teste em t242.
5. **Mensagem paga sem cartão na Meta** (erro `131042`): a bolha mostra "Cadastre o cartão na Meta" e o passo Pronto mostra o cartão pendente. Teste em t241 (motivo) e t243 (tela).

---

### Task 1: Banco da conexão

**Files:**
- Create: `supabase/migrations/20270108000000_whatsapp_conectar.sql`
- Test: `../auditoria-2026-11-03/e2e/t240-waconectar-banco.js` (molde do `t220-wameta-banco.js`, Postgres `WAMETA_PG_PORT`)

**Interfaces:**
- Produces:
  - Colunas em `whatsapp_instancias`:
    - `meta_jeito text check (meta_jeito in ('manual','conectar'))`
    - `meta_coexistencia boolean not null default false`
    - `meta_conectado_em timestamptz`
    - `meta_sync_contatos_em timestamptz`, `meta_sync_historico_em timestamptz`
    - `meta_historico_progresso int check (0..100)`, `meta_historico_recusado boolean not null default false`
    - `meta_ultimo_eco_em timestamptz`
    - `meta_desconectado_em timestamptz`, `meta_desconectado_motivo text`
    - `meta_cartao_ok boolean` (null = não sabemos)
  - Índices únicos parciais em `meta_waba_id` e em `meta_phone_id` (`where ... is not null`).
  - `whatsapp_mensagens.origem text not null default 'sistema' check (origem in ('sistema','celular','historico'))`.
  - `whatsapp_meta_achar_tenant(p_waba text, p_phone text) returns text`: procura primeiro por phone, depois por waba, com `meta_jeito='conectar'`. Devolve null se não achar. Só `service_role`.
  - `whatsapp_meta_conectar_gravar(p_tenant text, p_token text, p_waba text, p_phone text, p_numero text, p_nome text, p_qualidade text) returns void`:
    - grava o token no Vault (`whatsapp_meta_token:<tenant>`, cria ou atualiza);
    - liga `motor='meta'`, `meta_jeito='conectar'`, `meta_coexistencia=true` e `meta_conectado_em=now()`;
    - limpa `meta_desconectado_*`.
    - Só `service_role`.
  - `whatsapp_registrar_mensagem` ganha `p_origem text default 'sistema'`. É `drop` da assinatura antiga mais `create` da nova; as chamadas atuais continuam valendo pelo default.
    - `'historico'` não soma não lidas, não muda `ultima_entrada_em` (janela) e não sobe a conversa no aviso.
    - `'celular'` grava `direcao='saida'`, `enviada_por='pelo celular'` e não abre janela.

- [ ] **Step 1: Escrever t240** com estes casos:
  - acha o tenant pelo phone e pela waba; waba de outro devolve null;
  - índice único recusa a mesma `meta_waba_id` em dois tenants;
  - `conectar_gravar` duas vezes não duplica o segredo e liga `motor='meta'`;
  - registrar com `p_origem='historico'` mantém `nao_lidas` e `ultima_entrada_em`;
  - `'celular'` grava `saida`, `enviada_por='pelo celular'` e `origem='celular'`;
  - `authenticated` não executa as duas funções novas (42501).
- [ ] **Step 2:** Rodar `node e2e/t240-waconectar-banco.js <repo>`. Esperado: falha, porque as colunas ainda não existem.
- [ ] **Step 3:** Escrever a migration, com o bloco de rollback comentado no topo, como na `20270103040000`.
- [ ] **Step 4:** Rodar t240 (tudo passa) e t220 (38/38).
- [ ] **Step 5:** Rodar o isolamento: `bash scripts/banco-teste/montar.sh && node scripts/test-isolamento.js`. Esperado: ok.
- [ ] **Step 6:** Commit `feat(whatsapp): banco do Conectar com o Facebook (t240)`.

### Task 2: Ação `meta_conectar` e fake da Meta

**Files:**
- Create: `supabase/functions/whatsapp/conectar.ts`
- Modify: `supabase/functions/whatsapp/index.ts` (despacho da ação; `situacao` devolve `meta_app`), `supabase/functions/whatsapp/meta.ts` (motivo do `131042`)
- Modify: `../auditoria-2026-11-03/e2e/fake-meta.js` (rotas novas e `ctl`), `../auditoria-2026-11-03/e2e/fakesupa.js` (env `META_APP_ID=app-teste`, `META_APP_SECRET=segredo-app-teste`, `META_VERIFY_TOKEN=verify-teste`, `META_CONFIG_ID=config-teste`)
- Test: `../auditoria-2026-11-03/e2e/t241-waconectar-funcao.js`

**Interfaces:**
- Consumes: `whatsapp_meta_conectar_gravar`, as colunas da Task 1, `graphUrl()` e `NOMES_MODELOS`/`VARIAVEIS`/`PREVIA` de `meta.ts`.
- Produces:
  - `meta_conectar(tenant: string, quem: string, b: { code: string; waba_id: string; phone_number_id: string }): Promise<Response>`, que devolve `json({ ok, passo_falhou?: Passo, situacao: SituacaoConectar })`.
  - `type Passo = "token" | "numero" | "webhooks" | "contatos" | "historico" | "modelos" | "gravar" | "evolution"`.
  - `type SituacaoConectar = { numero: string; nome: string; celular_junto: boolean; contatos: "pedido"|"ok"|"falhou"; historico: number | "recusado" | "pedido"; modelos: { aprovados: number; em_analise: number; recusados: number }; cartao_ok: boolean | null }`.
  - `situacao` passa a incluir `meta_app: { app_id, config_id }` (vem dos secrets; são valores públicos).
  - Ação no corpo: `{ action: "meta_conectar", code, waba_id, phone_number_id }`. Sem admin devolve 403.
- Ordem das etapas (cada uma pula se já feita):
  1. `GET /oauth/access_token?client_id&client_secret&code`, sem Bearer.
  2. `GET /<phone>?fields=display_phone_number,verified_name,quality_rating,is_on_biz_app,platform_type`.
  3. `POST /<waba>/subscribed_apps`.
  4. `smb_app_data` com `smb_app_state_sync`, só se `meta_sync_contatos_em` for null.
  5. `smb_app_data` com `history`, só se `meta_sync_historico_em` for null. O erro `2593109` grava `meta_historico_recusado=true` e não é falha.
  6. `GET /<waba>/message_templates?fields=name,status` e `POST` só dos modelos que faltam.
  7. `whatsapp_meta_conectar_gravar`.
  8. Desligar a Evolution do tenant, com a mesma rotina da ação `desconectar`. Falha aqui só gera log.
- Na prática a etapa 7 vem logo depois da 1: o token tem que estar gravado para as etapas seguintes usarem `credenciais()`. Grava cedo e marca `meta_conectado_em` no fim.
- Fake (`fake-meta.js`):
  - `GET /oauth/access_token` devolve `{access_token: TOKEN}` se `code === 'code-bom'`, senão 400;
  - `POST /:waba/subscribed_apps` devolve `{success:true}`;
  - `POST /:phone/smb_app_data` registra em `ctl.syncs`, a 2ª chamada do mesmo tipo dá erro 400, e com `ctl.semHistorico` o `history` dá o código `2593109`;
  - `GET /:phone` com os campos devolve `is_on_biz_app:true`;
  - `ctl.semCartao` faz `messages` com modelo dar o código `131042`.

- [ ] **Step 1: Escrever t241** com estes casos:
  - conectar do zero: `ok:true`, 1 chamada de `subscribed_apps`, 2 de `smb_app_data`, 10 `POST message_templates` e motor `meta`;
  - conectar de novo: 0 `smb_app_data` novas e 0 modelos novos;
  - com `ctl.semHistorico`: `historico:"recusado"` e `ok:true`;
  - `code` ruim: `ok:false` e `passo_falhou:"token"`, sem gravar nada;
  - falha simulada em `subscribed_apps` e depois de novo: na 2ª vez `ok:true`, sem repetir o sync;
  - caixa: 403;
  - `register` nunca é chamado;
  - com `ctl.semCartao`, mandar o modelo `conta_comanda` deixa `erro_motivo` contendo "Cadastre o cartão na Meta".
- [ ] **Step 2:** Rodar t241. Esperado: falha (ação desconhecida).
- [ ] **Step 3:** Implementar `conectar.ts`, o despacho, o `meta_app` na `situacao`, o motivo do `131042` e o fake.
- [ ] **Step 4:** Rodar t241 (tudo passa), t222 e t226 (sem regressão) e `npx -y deno check supabase/functions/whatsapp/index.ts`.
- [ ] **Step 5:** Commit `feat(whatsapp): ação meta_conectar com etapas repetíveis (t241)`.

### Task 3: Webhook único e coexistência

**Files:**
- Modify: `supabase/functions/whatsapp/meta.ts`: `webhookMetaApp(req)`; `processar` aceita os campos novos.
- Modify: `supabase/functions/whatsapp/index.ts`: `?meta=app` vai para `webhookMetaApp`; os outros valores continuam em `webhookMeta`.
- Test: `../auditoria-2026-11-03/e2e/t242-waconectar-webhook.js`

**Interfaces:**
- Consumes: `whatsapp_meta_achar_tenant`, `whatsapp_registrar_mensagem(..., p_origem)` e as colunas da Task 1.
- Produces: `webhookMetaApp(req: Request): Promise<Response>`.
  - GET confere `hub.verify_token === META_VERIFY_TOKEN`.
  - POST confere `x-hub-signature-256` com `META_APP_SECRET` (`assinaturaOk`). Por `entry` acha o tenant (`entry.id` = waba, `metadata.phone_number_id`); se não achar, pula sem erro.
  - Campos tratados:
    - `messages`: o que já existe.
    - `smb_message_echoes`: cada `message_echoes[]` vira `registrar(..., origem 'celular')` com destino em `to`, e atualiza `meta_ultimo_eco_em`.
    - `history`: `history[].threads[].messages[]` viram `'historico'`; a direção vem de `from === número da casa`. Grava `meta_historico_progresso` com o maior `metadata.progress`.
    - `smb_app_state_sync`: `state_sync[].contact` cria ou atualiza `whatsapp_conversas` (nome e telefone) sem mensagem.
    - `account_update`: com `event` em `PARTNER_REMOVED`/`ACCOUNT_DISCONNECTED` ou com `disconnection_info`, grava `meta_desconectado_em=now()` e `meta_desconectado_motivo` (`disconnection_info.reason`, ex. `PRIMARY_INACTIVITY`).

- [ ] **Step 1: Escrever t242** com estes casos:
  - GET com o verify certo devolve o challenge; com o errado, 403;
  - POST sem assinatura ou com assinatura errada dá 401;
  - WABA desconhecida dá 200 e 0 linhas;
  - eco: bolha `saida`, `origem='celular'`, "pelo celular", janela continua fechada, `meta_ultimo_eco_em` preenchido;
  - eco repetido com o mesmo id não duplica;
  - eco com o mesmo id de uma mensagem do sistema não duplica;
  - histórico: 3 mensagens em 2 pedaços fora de ordem ficam na ordem certa, com `nao_lidas` igual e progresso 100;
  - contato novo do `state_sync` aparece na lista;
  - `account_update` com `PRIMARY_INACTIVITY` grava o motivo;
  - dois tenants no mesmo app, cada payload vai para o seu.
- [ ] **Step 2:** Rodar t242. Esperado: falha.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Rodar t242 (tudo passa), t221 (37/37) e o `deno check`.
- [ ] **Step 5:** Commit `feat(whatsapp): webhook único do app e coexistência (t242)`.

### Task 4: Assistente B, faixas, ajuda e novidades

**Files:**
- Create: `assets/js/sistema/whatsapp-conectar.js`; CSS em `assets/css/componentes.css`, com classes `wac-*` e tokens.
- Modify:
  - `index.html`: tag do arquivo depois de `sistema/whatsapp-config.js`, e a CSP da Global Constraints.
  - `assets/js/sistema/whatsapp-config.js`: botão "Conectar WhatsApp oficial" para admin quando `meta_app` existir e o motor não for `conectar`.
  - `assets/js/operacao/whatsapp.js`: a `waDesenharFaixa` ganha as faixas de desconectado e de inatividade de 10 dias.
- Modify: `ajuda/artigos.js` (artigo novo `whatsapp-conectar`; `whatsapp-oficial` atualizado), `ajuda/index.html` (`?v=`), `assets/js/sistema/novidades.js` (entrada `2026-12-15-whatsapp-conectar`).
- Test: `../auditoria-2026-11-03/e2e/t243-waconectar-tela.js`, com o SDK falso injetado por `page.route('https://connect.facebook.net/**')`. O `FB.login` falso chama `window.postMessage` com o evento `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` e devolve `authResponse.code='code-bom'`.

**Interfaces:**
- Consumes: `situacao().meta_app`, a ação `meta_conectar` e o `SituacaoConectar` da Task 2.
- Produces:
  - `abrirConectarWhatsApp()`: abre o assistente em tela cheia.
  - `wacMostrar(passo: 1|2|3|4)`.
  - `wacCarregarSdk(): Promise<void>`: carrega o SDK uma vez, com `FB.init({ appId, version:'v23.0', xfbml:false })`.
  - `wacAbrirMeta()`: `FB.login(cb, { config_id, response_type:'code', override_default_response_type:true, extras:{ setup:{}, featureType:'whatsapp_business_app_onboarding', sessionInfoVersion:'3' } })`. Junta o `code` do callback com o `waba_id`/`phone_number_id` do `message` (só aceita `event.origin` terminado em `facebook.com`) e chama `meta_conectar` com `singleFlight`.
- Textos fixos (copiar da maquete B):
  - passo 2: título "Entre com o Facebook de quem administra a casa", botão "Abrir a janela da Meta", rodapé "A janela não abriu? Libere janelas deste site no navegador.";
  - passo 3: "Confirme no WhatsApp Business do celular";
  - passo 1: os três requisitos e o aviso "Ao conectar, o WhatsApp deste sistema que usa o QR é desligado.";
  - passo 4: número, celular junto, contatos, conversas (barra ou "não compartilhadas"), mensagens prontas e cartão. Com `cartao_ok !== true`, o cartão "Cadastre o cartão na Meta para mandar mensagens prontas" com o link `https://business.facebook.com/billing_hub/payment_settings`. Botão "Ir para o WhatsApp".
  - Falha: o cartão do passo mostra "Não deu certo em: <passo>" e o botão "Tentar de novo", que chama `meta_conectar` de novo (o `code` vale uma vez: se o passo for `token`, volta ao passo 2).
- Faixas:
  - `meta_desconectado_em` com motivo `PRIMARY_INACTIVITY`: "O WhatsApp desligou porque o celular ficou sem abrir o WhatsApp Business. Abra o app e conecte de novo." Outros motivos: "WhatsApp desconectado. Conecte de novo em Configurar WhatsApp."
  - `meta_ultimo_eco_em` com mais de 10 dias: "Abra o WhatsApp Business no celular para a ligação não cair."

- [ ] **Step 1: Escrever t243** com estes casos:
  - admin vê o botão e o caixa não;
  - os 4 passos, com os títulos da maquete;
  - fluxo feliz até "Pronto" com o número;
  - janela fechada sem `code` volta ao passo 2 sem erro;
  - `semCartao` mostra o cartão pendente com o link;
  - `passo_falhou:"webhooks"` e depois "Tentar de novo" chega a Pronto;
  - as duas faixas;
  - `postMessage` de origem estranha é ignorado;
  - fotos em 1366×768 e 390×844, claro e escuro, em `out-waconectar/`.
- [ ] **Step 2:** Rodar t243. Esperado: falha.
- [ ] **Step 3:** Implementar a tela, as faixas, a CSP, a ajuda e as novidades. Rodar `node scripts/bump-version.js`.
- [ ] **Step 4:** Rodar t243 (tudo passa), t225 (33/33), `check-app` e `check-load-order`. Olhar as fotos ao lado da maquete B.
- [ ] **Step 5:** Commit `feat(whatsapp): assistente Conectar com o Facebook, visual B (t243)`.

### Task 5: Roteiro do dono e handoff

**Files:**
- Create: `scripts/whatsapp-meta-tech-provider.md`, com os passos do dono:
  - portfólio do Commandah e verificação;
  - app Empresa e produto WhatsApp;
  - Login do Facebook para Empresas com `config_id` e WhatsApp Embedded Signup;
  - domínio `app.commandah.com.br`;
  - webhook `https://<projeto>.supabase.co/functions/v1/whatsapp?meta=app` com `META_VERIFY_TOKEN` e os campos `messages`, `smb_message_echoes`, `history`, `smb_app_state_sync`, `account_update`;
  - revisão do app e vídeo;
  - Tech Provider;
  - os 4 secrets com `!`;
  - ordem de publicação: migrations `20270103*` e depois `20270108000000`, deploy de `whatsapp` e `cardapio`, merge.
- Modify: `docs/HANDOFF.md` (pendência atualizada); `scripts/whatsapp-meta-virar.md` (nota: virou reserva).

- [ ] **Step 1:** Escrever os dois textos e conferir que nenhum dado real, token ou número entrou.
- [ ] **Step 2:** Rodar t220–t227 e t240–t243 de uma vez. Esperado: tudo verde.
- [ ] **Step 3:** Commit `docs(whatsapp): roteiro Tech Provider e handoff`.
