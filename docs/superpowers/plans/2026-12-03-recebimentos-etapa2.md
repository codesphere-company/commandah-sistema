# Recebimentos etapa 2 — Pix do fiado: cobrar, página e desbloqueio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cobrar o fiado de um cliente por um link de Pix. O link vai pelo WhatsApp ou é copiado. Pago, o extrato acerta e o bloqueio sai sozinho. O administrador recebe aviso no WhatsApp só do que vai para Conferir e das devoluções.

**Architecture:**
- A baixa no fiado acontece num gatilho do banco (`after update` em `cobrancas`). Ele lança ou estorna em `member_debt_entries`, e o gatilho de saldo que já existe recalcula `members.debt`.
- As mensagens (cliente e administrador) entram numa fila (`cobranca_mensagens`). Um cron entrega pela função `whatsapp`, a única que conhece a Evolution.
- A função `cobranca` ganha:
  - o cobrar do fiado, com o valor lido no servidor;
  - a ação pública por token;
  - o cancelamento do link quando o cliente paga por fora.
- A página pública é `pagar.html`, com JS próprio, como o cardápio.

**Tech Stack:** Postgres/RLS/pg_cron, Edge Functions Deno, JS clássico sem build, bancada `../auditoria-2026-11-03`.

**Spec:** `docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md` (§4, §5.1, §6, §7, §11). Base: etapa 1 (PR #478, branch `feat/recebimentos-etapa1`).

## Global Constraints
- Link do fiado vale **3 dias**. Só **Pix**. "Cobrar todos" só quando alguém manda. A taxa é do clube.
- Mensagem ao cliente: "Olá, {nome}. Seu saldo no {clube} é R$ {valor}. Pague aqui: {link}. Vale até {data}." Sem WhatsApp, o link aparece para copiar.
- Pago: "Recebemos R$ {valor}. Obrigado!" vai para o cliente que tem telefone.
- Aviso ao administrador **só** para `valor_diferente`, `pago_apos_encerrar` e `devolvida` (encerrar à mão é o próprio admin: sem aviso).
- Uma cobrança aberta por cliente. Cobrar de novo cancela a anterior **antes** de criar. Pagou por fora com link aberto: o link é cancelado. Se já estava pago, vai para Conferir (regra 7 da etapa 1).
- O valor da cobrança é o saldo do cliente lido **no servidor**, nunca o que o navegador manda.
- Sem recebimento de Pix ativo, a Conta Corrente fica igual à de hoje.
- Migration nova `20261218000000_recebimentos_fiado.sql`; não editar as da etapa 1 depois de publicadas.
- Telas no padrão visual do sistema, toque de 44 px. Toda mudança em `assets/js` ou `assets/css` exige `bump-version`.
- Página pública: token de 32 bytes aleatórios. Mostra só o primeiro nome, o valor, o vencimento e a situação. Limite de chamadas por IP.

## Review Focus
1. **Pago duas vezes pelo mesmo link**: a baixa no fiado acontece uma vez só (id `cob:<id>` + `on conflict do nothing`). Teste: Tarefa 1, `baixa do fiado é única`.
2. **Valor diferente ou pago depois de cancelar**: não lança no fiado; vai para Conferir e gera aviso ao admin. Teste: Tarefa 1.
3. **Cliente pagou no caixa com link aberto**: o link é cancelado no fornecedor; se o Pix também for pago, vai para Conferir. Teste: Tarefa 2, `pago por fora cancela o link`.
4. **Navegador manda valor falso no cobrar do fiado**: ignorado; vale o saldo do servidor. Teste: Tarefa 2.
5. **Token de outro estabelecimento ou inventado**: a página pública responde "Cobrança não encontrada" e nada vaza. Teste: Tarefa 2.

---

### Task 1: Banco — baixa no fiado, fila de mensagens e página pública

**Files:** Create `supabase/migrations/20261218000000_recebimentos_fiado.sql`. Test: bancada `db/t-recebimentos-fiado.js`.

**Interfaces (produces):**
- `cobrancas.exibir jsonb` (QR/link para a página; não é segredo).
- `pagamento_config(tenant_id pk, aviso_fone text, atualizado_em)`, com RLS de leitura.
- `cobranca_mensagens(id, tenant_id, cobranca_id, destino text, texto text, tipo 'cliente'|'admin', criada_em, enviada_em, falha text, tentativas int)`, só service_role.
- Gatilho `cobrancas_fiado_baixa` (`after update of situacao, conferir`), só para `origem='fiado'`:
  - Vira `paga` vindo de aberta com `conferir` nulo ou `encerrada_a_mao`: insere `member_debt_entries(id 'cob:'||id, type 'payment', value valor/100, method 'pix', created_by 'Pix (link)', reason 'Cobrança por link')` com `on conflict do nothing`, e enfileira "Recebemos R$ x. Obrigado!" para o telefone do cliente.
  - Vira `devolvida`: marca `cob:<id>` como `reversed` (reabre o valor).
- Gatilho `cobrancas_aviso_admin`: quando `conferir` vira `valor_diferente`, `pago_apos_encerrar` ou `devolvida` e há `aviso_fone`, enfileira o texto do admin. Vale para qualquer origem.
- RPCs (service_role):
  - `cobranca_publico_definir(p_id uuid, p_token text, p_exibir jsonb)`;
  - `cobranca_publica(p_token text) returns jsonb` (`{id, tenant_id, clube, nome, valor_centavos, situacao, expira_em, exibir}`; `exibir` só com a cobrança aberta);
  - `cobranca_fiado_saldo(p_tenant, p_member) returns jsonb {nome, telefone, debt}`;
  - `cobranca_fiado_pagas_por_fora(p_limite) returns setof cobrancas` (fiado aberto com pagamento ao cliente que não começa com `cob:`, lançado depois de `criada_em`);
  - `cobranca_mensagens_pendentes(p_limite)` e `cobranca_mensagem_resultado(p_id, p_ok, p_falha)`;
  - `pagamento_config_definir(p_tenant, p_aviso_fone, p_por)`.
- Cron `cobranca-mensagens`, a cada minuto: `net.http_post` para `/functions/v1/whatsapp` com `{"action":"mensagens_cobranca"}` e `x-segredo` do Vault `cobranca_segredo`, só se houver mensagem pendente.

- [ ] Step 1: write the failing tests:
  - `baixa do fiado é única`;
  - `valor diferente não lança e avisa o admin`;
  - `pago depois de cancelar não lança e avisa`;
  - `encerrada à mão como paga lança sem avisar`;
  - `devolvida estorna e avisa`;
  - `sem aviso_fone não enfileira para o admin`;
  - `cliente sem telefone não recebe mensagem`;
  - `cobranca_publica não devolve exibir de cobrança paga`;
  - `token inexistente devolve null`;
  - `pagas por fora lista só fiado aberto com pagamento depois`;
  - `RLS: B não lê pagamento_config de A`;
  - `authenticated não executa as RPCs novas`.
- [ ] Step 2: run → FALHA. Step 3: write the migration. Step 4: run → ok, and the etapa 1 tests still pass. Step 5: commit.

### Task 2: Função `cobranca` — fiado, página pública e pago por fora

**Files:** Modify `supabase/functions/cobranca/servico.ts`, `index.ts`. Test: `fn/t-cobranca-fiado.test.mts`.

**Interfaces (produces):**
- `cobrarFiado(q, {memberId}) → {cobranca, link, mensagem}`:
  - Exige `podeReceber`. O valor vem de `cobranca_fiado_saldo`; saldo ≤ 0 dá 409 "Este cliente não tem saldo para cobrar.".
  - Cancela a cobrança fiado aberta do mesmo cliente antes. Se o fornecedor disser que já está paga, responde 409 "A cobrança anterior já foi paga.".
  - Cria com chave `fiado:<member>:<timestamp>`, capacidade `pix`, expira em +3 dias.
  - Grava o token (32 bytes hex) e o `exibir` com `cobranca_publico_definir`.
  - O link é `${SITE_URL||'https://commandah.com.br'}/pagar.html?c=<token>`; a mensagem é a do Global Constraints.
- `publica(token, ip) → {clube, nome, valorCentavos, situacao, expiraEm, exibir?}`:
  - Com a cobrança aberta, consulta o fornecedor no máximo a cada 10 s por cobrança.
  - Limite de 60 chamadas por minuto por IP, em memória: acima disso, 429.
  - Token inválido dá 404 "Cobrança não encontrada.".
- `configurar(q, {avisoFone})`: só admin. O telefone é limpo para dígitos; valem 10 a 13 dígitos, ou vazio para desligar.
- `verificar()` também cancela as de `cobranca_fiado_pagas_por_fora`.
- Rotas em `index.ts`:
  - `{acao:'cobrar_fiado', memberId}`;
  - `{acao:'publica', token}` (sem JWT, com IP de `x-forwarded-for`);
  - `{acao:'config', avisoFone}`.

- [ ] Step 1: write the failing tests:
  - `fiado cobra o saldo do servidor, não o do pedido`;
  - `cobrar de novo cancela a anterior`;
  - `anterior já paga recusa`;
  - `saldo zero recusa`;
  - `link e mensagem no formato`;
  - `publica mostra QR e depois Pago`;
  - `token de outro estabelecimento/inventado 404`;
  - `limite por IP 429`;
  - `pago por fora cancela o link`;
  - `config só admin e telefone validado`.
- [ ] Steps 2–5: RED, implement, GREEN (the etapa 1 tests stay green, `deno check` ok), commit.

### Task 3: Função `whatsapp` — entrega da fila

**Files:** Modify `supabase/functions/whatsapp/index.ts` (ação `mensagens_cobranca`, com `x-segredo` = secret `COBRANCA_SEGREDO`). Test: `fn/t-whatsapp-cobranca.test.mts`, com a Evolution falsa por `fetch` injetado.

- Lê até 50 mensagens de `cobranca_mensagens_pendentes`.
- Para cada uma, manda pela instância do próprio estabelecimento (`/message/sendText/<tenant>`), número `55`+dígitos, e chama `cobranca_mensagem_resultado`.
- Instância desconectada, ou sem plano Pro: grava a falha e não tenta de novo depois de 3 tentativas.
- Responde `{enviadas, falhas}`.
- [ ] Testes:
  - `segredo errado 401`;
  - `entrega e marca enviada`;
  - `falha da Evolution conta tentativa`;
  - `3 falhas param`.
- [ ] Commit.

### Task 4: Telas — Conta Corrente (Cobrar, Cobrar todos, situação) e aviso do admin

**Files:** Create `assets/js/gestao/cobranca-fiado.js`. Modify `assets/js/sistema/recebimentos.js` (campo "WhatsApp do administrador para avisos"), the Conta Corrente render (`gestao/contas.js`), `index.html`, `assets/css/ajustes.css`. Test: `e2e/t154-cobrar-fiado.js`.

- Só com `recebimentosAtivo('pix')`.
- Na Conta Corrente, o botão **Cobrar** aparece em cada cliente com saldo > 0, junto de um selo da cobrança aberta: "Link enviado · vence dd/mm" ou "Conferindo".
- A janela mostra:
  - o valor (do servidor);
  - **Mandar pelo WhatsApp** (WhatsApp do Commandah conectado → `whatsapp/enviar_texto`; senão `wa.me`);
  - **Copiar link**.
- **Cobrar todos com saldo** lista nomes e total e pede confirmação. Depois cria um por um, com progresso, e manda pelo WhatsApp do Commandah quando houver. Sem ele, mostra a lista de links para copiar.
- `singleFlight` em tudo que grava.
- [ ] Testes:
  - `sem Pix ativo a Conta Corrente fica igual`;
  - `Cobrar mostra o valor do servidor e o link`;
  - `copiar link`;
  - `selo da cobrança aberta`;
  - `cobrar todos confirma lista e total`;
  - `caixa com receber-fiado vê Cobrar`;
  - `pago pela página tira o selo e o saldo zera (desbloqueia)`;
  - `campo de aviso do admin grava`.
- [ ] bump-version, check-app, check-load-order, capturas claro/escuro. Commit.

### Task 5: Página pública `pagar.html`

**Files:** Create `pagar.html`, `publico/pagar.js`, `publico/pagar.css`. Test: `e2e/t155-pagar.js`.

- CSP própria: `script-src 'self' https://cdnjs.cloudflare.com`; `connect-src` com o Supabase.
- `qrcodejs` com o mesmo SRI do `index.html`. `noindex`. Sem referrer.
- Mostra:
  - o nome do clube, o primeiro nome do cliente e o valor;
  - "Vale até dd/mm";
  - o QR e o botão **Copiar código Pix**.
- Consulta a cada 5 s enquanto aberta; para quando a aba fica escondida.
- Pago: "Pagamento recebido. Obrigado!". Vencida: "Este link venceu. Peça um novo ao {clube}.". Não encontrada: "Cobrança não encontrada.".
- Tela de celular primeiro, toque de 44 px.
- [ ] Testes:
  - `abre e mostra QR e valor`;
  - `copiar código`;
  - `vira Pago sozinha`;
  - `vencida`;
  - `token inválido`;
  - `sem rolagem lateral em 360 px`.
- [ ] Commit.

### Task 6: Fechamento
- HANDOFF: acrescentar à seção Recebimentos as novidades da etapa 2 e os passos de publicação:
  1. aplicar a migration 20261218000000;
  2. `COBRANCA_SEGREDO` também na função `whatsapp`;
  3. deploy de `cobranca` e de `whatsapp` com `--no-verify-jwt`.
- Rodar tudo: db (etapas 1 e 2), fn, t152–t155, t2 (sem FAKE_STAFF_AUTH), t82, t100.
- Revisão final (sonnet) e uma passada de correções.
- PR com base em `feat/recebimentos-etapa1`.
