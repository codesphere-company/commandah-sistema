# Recebimentos etapa 3 (caixa) — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no caixa, "Adicionar" numa forma de maquininha integrada manda valor, forma e parcelas para a maquininha e só lança a parte quando ela aprova; mais a opção "Permite parcelar" e os juros do parcelado por maquininha.

**Architecture:** a função `cobranca` (já publicada) ganha forma/parcelas/parcelamento no contrato, trava de uma cobrança aberta por maquininha (índice no banco), `vincular` e a regra "paga sem venda → Conferir". O site ganha `vendas/cobranca-maquininha.js` (fala com a função e espera) e o painel de espera dentro de `openPaymentModal`. Configurações ficam em `state.settings`.

**Tech Stack:** JS clássico sem build; Supabase (Postgres, Edge Function Deno/TS); bancada em `../auditoria-2026-11-03` (Postgres local, `fakesupa.js`, Chrome sem janela).

**Spec:** `docs/superpowers/specs/2026-12-03-recebimentos-etapa3-caixa-design.md`

## Global Constraints

- Português em código, comentários, UI e commits; comentários citam `t-rec3` e o porquê.
- Sem build, scripts clássicos, funções globais; arquivo novo entra no `index.html` na ordem certa; `node scripts/bump-version.js` depois de mexer em `assets/`.
- Escape com `h`/`jsArg`; gravações por `singleFlight`.
- Valores da ConnectTEF exatos: `formaPagamento` ∈ `credito|debito|pix|voucher`; `parcelas` inteiro; `parcelamento` ∈ `estabelecimento|administradora`, só com crédito e `parcelas > 1`.
- Tudo entra desligado: `state.settings.maquininhaNoCaixa` padrão `false`; `state.settings.permiteParcelar` padrão `true` (só `=== false` desliga).
- Juros por maquininha: `maq.parcelado.juros` ∈ `estabelecimento|administradora`, ausente = `estabelecimento`.
- "Paga sem venda": cobrança `origem='venda'`, `situacao='paga'`, sem `vinculo`, `pago_em` há mais de **30 min** → `conferir='paga_sem_venda'`.
- Consulta da tela a cada **2 s**; expiração continua a regra publicada (15 min, `SEM_AVISO_MS`).
- Nada é publicado sem o "sim" do dono, às 03:00 (migration + repair, deploy da função, depois merge).

## Review Focus

1. Toque duplo em Adicionar ou rede lenta: uma cobrança só (chave estável por parte + `singleFlight`) — teste no Task 4.
2. Maquininha já ocupada por outro caixa: segunda cobrança recusada com a mensagem de quem ocupa — teste no Task 1 (índice) e Task 2 (mensagem).
3. Fechar a tela/Esc com parte paga pela maquininha: não fecha sem confirmar ou tirar a parte — teste no Task 4.
4. Forma ou parcelas devolvidas diferentes das enviadas: grava as devolvidas com o retrato delas e avisa — teste no Task 4.
5. "Permite parcelar" desligado com maquininha que tem parcelado: tela só oferece 1x e o servidor recusa `parcelas > 1` — testes nos Tasks 2 e 3.

---

### Task 1: Banco — vínculo, "paga sem venda" e uma cobrança aberta por maquininha

**Files:**
- Create: `supabase/migrations/20261222000000_recebimentos_caixa.sql`
- Test: `../auditoria-2026-11-03/db/t-recebimentos-caixa.js` (molde: `db/t-recebimentos.js`)

**Interfaces:**
- Produces:
  - colunas `cobrancas.vinculo text` (até 120), `cobrancas.vinculada_em timestamptz`;
  - `conferir` aceita também `'paga_sem_venda'`;
  - índice único parcial `cobrancas_terminal_aberta` em `(terminal_id) where terminal_id is not null and situacao in ('criada','aguardando','desconhecida')`;
  - `public.cobranca_vincular(p_tenant text, p_ids uuid[], p_vinculo text, p_por text) returns integer` (quantas ligou; só `origem='venda'` do tenant, sem vínculo; registra evento);
  - `public.cobranca_pagas_sem_venda(p_limite integer) returns setof cobrancas` e `public.cobranca_marcar_sem_venda(p_id uuid) returns void` (põe `conferir='paga_sem_venda'` se ainda sem vínculo e sem conferir);
  - todas `security definer`, `grant execute ... to service_role` apenas; cabeçalho com ROLLBACK.

- [ ] **Step 1:** Testes: `vincular liga só origem venda do próprio tenant`; `vincular duas vezes não troca o vínculo`; `segunda cobrança aberta no mesmo terminal falha com unique_violation`; `terminal libera quando a primeira fica paga`; `pagas_sem_venda devolve só paga há >30 min sem vínculo nem conferir`; `marcar_sem_venda não mexe em cobrança já vinculada`; `authenticated não executa as RPCs novas`.
- [ ] **Step 2:** Rodar `BENCH_PG_LOG=db/pg-rec.log node db/t-recebimentos-caixa.js` (banco recriado com a migration nova fora) → FAIL.
- [ ] **Step 3:** Escrever a migration.
- [ ] **Step 4:** Recriar o banco da bancada e rodar o teste → PASS; rodar `db/t-recebimentos.js` e `db/t-recebimentos-fiado.js` → sem regressão.
- [ ] **Step 5:** Commit `Recebimentos etapa 3: banco (vínculo, paga sem venda, uma por maquininha)`.

### Task 2: Função `cobranca` — forma, parcelas, ocupada, vincular, paga sem venda

**Files:**
- Modify: `supabase/functions/cobranca/contrato.ts` (`PedidoCobranca`), `connecttef.ts` (`criar`, `cancelar`), `simulado.ts` (aceita os campos), `servico.ts` (`cobrar`, `vincular`, `verificar`, `traduzir`), `index.ts` (`case "vincular"`, `banco.permiteParcelar`)
- Test: `../auditoria-2026-11-03/fn/t-cobranca-caixa.test.mts`; estender `fn/t-connecttef.test.mts`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `PedidoCobranca` ganha `forma?: "debito"|"credito"|"pix"|"voucher"; parcelas?: number; parcelamento?: "estabelecimento"|"administradora"`.
  - `acao:"cobrar"` aceita no corpo `forma`, `parcelas`, `parcelamento` (repassados ao conector).
  - `Banco.permiteParcelar(tenantId: string): Promise<boolean>` — lê `app_data` `key='cantina2:settings'`, `value->>'permiteParcelar' is distinct from 'false'`.
  - `acao:"vincular"` `{ ids: string[], vinculo: string }` → `{ ligadas: number }` (quem pode receber).
  - Resposta de erro 409 "A {nome do terminal} está com uma cobrança de R$ X aberta por {criada_por}." quando o índice da Task 1 recusa.

- [ ] **Step 1:** Testes em `t-cobranca-caixa.test.mts`: `forma inválida → 400`; `parcelas > 1 sem crédito → 400`; `crédito 3x sem parcelamento → 400`; `permiteParcelar false recusa parcelas 2 → 400 "Este estabelecimento não parcela"`; `terminal ocupado → 409 com valor e operador`; `vincular devolve ligadas`; `verificar marca paga sem venda depois de 30 min`. Em `t-connecttef.test.mts`: `criar manda formaPagamento, parcelas e parcelamento`; `débito não manda parcelamento`; `erro FORMA_PAGAMENTO_INVALIDA vira mensagem clara`.
- [ ] **Step 2:** `REPO=<worktree> node --test fn/t-cobranca-caixa.test.mts fn/t-connecttef.test.mts` → FAIL.
- [ ] **Step 3:** Implementar. `verificar` chama `cobranca_pagas_sem_venda(50)` e `cobranca_marcar_sem_venda` para cada uma (o aviso de Conferir ao administrador já existente cobre o WhatsApp; conferir no código se o gatilho olha `conferir` e acrescentar `paga_sem_venda` se for lista fechada).
- [ ] **Step 4:** Cancelar da fila: ler a coleção Postman da ConnectTEF (link no guia `connecttef.com.br/docs/smartpos-erp-web-api`). Se a rota "Remover operação da fila" existir, `cancelar(referencia)` a chama e devolve `{ cancelado: true }` só com 2xx; teste `cancelar remove da fila`. Se não existir, deixar como está e anotar no PR.
- [ ] **Step 5:** Rodar todos os `fn/t-cobranca*.test.mts` e `fn/t-connecttef.test.mts` → PASS.
- [ ] **Step 6:** Commit `Recebimentos etapa 3: função cobra com forma e parcelas, uma por maquininha, vincular`.

### Task 3: Configurações — "Permite parcelar", "Cobrar na maquininha pelo caixa" e juros por maquininha

**Files:**
- Modify: `assets/js/sistema/configuracoes.js` (salvar), `assets/js/sistema/central-config.js` (onde a central mostra Pagamentos/Financeiro), `assets/js/sistema/recebimentos.js` (opção do caixa), `assets/js/core/maquininhas.js`, `assets/js/cadastros/maquininhas.js`
- Test: `../auditoria-2026-11-03/e2e/t166-parcelar-juros.js`

**Interfaces:**
- Produces:
  - `permiteParcelar(): boolean` em `core/maquininhas.js` (`state.settings.permiteParcelar !== false`).
  - `opcoesDeParcelas(maq)` devolve só `[1]` (ou `[]` sem crédito à vista) com `permiteParcelar()` falso.
  - `jurosDoParcelado(maq): "estabelecimento"|"administradora"`.
  - `retratoMaquininha(method, id, parcelas)` com `administradora` e `parcelas > 1` usa taxa/prazo de `maq.credito` e mantém `parcelas: n`; ganha `juros` no retorno quando crédito.
  - `maquininhaNoCaixa(): boolean` (`state.settings.maquininhaNoCaixa === true`), lido pela Task 4.

- [ ] **Step 1:** Testes t166: admin desliga "Permite parcelar" → no caixa o crédito só mostra "À vista"; liga → volta 2x..; maquininha com "Com juros para o cliente" grava taxa do crédito à vista numa venda 3x; maquininha antiga sem `juros` age como `estabelecimento`; opção "Cobrar na maquininha pelo caixa" aparece em Recebimentos só para admin e grava `maquininhaNoCaixa`.
- [ ] **Step 2:** Rodar `node e2e/t166-parcelar-juros.js` (banco no ar, `REPO=<worktree>`) → FAIL.
- [ ] **Step 3:** Implementar no padrão visual das telas (memória "design do sistema"); textos do spec: "Sem juros para o cliente (a casa paga)" / "Com juros para o cliente (a administradora cobra)".
- [ ] **Step 4:** Rodar t166 e `t118`–`t122` (maquininhas) → PASS.
- [ ] **Step 5:** `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js` → ok. Commit `Configurações: permite parcelar, juros do parcelado e maquininha no caixa`.

### Task 4: Caixa — mandar para a maquininha e esperar

**Files:**
- Create: `assets/js/vendas/cobranca-maquininha.js` (entra no `index.html` antes de `vendas/pagamento.js`)
- Modify: `assets/js/vendas/pagamento.js` (`addCurrentPayment`, fechar/Esc, `finalizeSale`), CSS no arquivo de componentes do pagamento
- Test: `../auditoria-2026-11-03/e2e/t167-caixa-maquininha.js` (fakesupa com a função `cobranca` real e a ConnectTEF falsa respondendo `pagamento.aprovado`/`recusado` pelo aviso)

**Interfaces:**
- Consumes: Task 2 (`cobrar`, `consultar`, `cancelar`, `vincular`), Task 3 (`maquininhaNoCaixa`, `retratoMaquininha`, `permiteParcelar`).
- Produces:
  - `terminalDaMaquininha(maquininhaId): Promise<{id,codigo}|null>` — lê `pagamento_terminais` (cache por abertura da tela de pagamento).
  - `cobrarNaMaquininha({ terminalId, valorCentavos, forma, parcelas, parcelamento, chave, aoMudar }): { promessa: Promise<{situacao, cobranca}>, cancelar(): Promise<void> }` — cria, consulta a cada 2 s até situação final.
  - `formaConnect(method): "debito"|"credito"|"pix"|"voucher"|null` (de `blocoDoMetodo`: `vale→voucher`).
  - Parte paga em `tempPayments` ganha `cobrancaId`, `bandeira`, `nsu`, `autorizacao`.

- [ ] **Step 1:** Testes t167: `aprovado → parte entra com bandeira e NSU e venda fecha com vínculo`; `recusado → mostra motivo e nada entra`; `toque duplo em Adicionar cria uma cobrança só`; `Esc/× com parte paga não fecha; tirar a parte pede confirmação e manda para Conferir`; `forma devolvida diferente (débito enviado, crédito voltou) grava crédito com a taxa do crédito e avisa`; `ConnectTEF fora → "Lançar sem integração" registra como hoje e grava log`; `maquininhaNoCaixa falso → fluxo de hoje, nenhuma chamada à função`; `maquininha ocupada → mensagem do 409`.
- [ ] **Step 2:** Rodar `node e2e/t167-caixa-maquininha.js` → FAIL.
- [ ] **Step 3:** Implementar. Em `addCurrentPayment`, quando `maquininhaNoCaixa()` e a maquininha escolhida tem terminal: trocar o rodapé pelo painel "Aguardando na {maquininha} — R$ {valor} {forma} {parcelas}" com contador e Cancelar, travar os botões da tela, e só dar `tempPayments.push` na resposta `paga`. Chave da cobrança: `venda:{comandaId||rascunho}:{índice da parte}:{uuid gerado uma vez por toque}`. "Paga e tirada da venda" e "Lançar sem integração" chamam `logAction`. Depois de `finalizeSale` gravar, chamar `vincular` com os `cobrancaId` e o id da venda (falha não desfaz a venda; o cron cuida).
- [ ] **Step 4:** Rodar t167 e os fluxos do caixa (`npm run fluxos`, `t15`, `t18`) → PASS.
- [ ] **Step 5:** bump + checagens; captura do painel em 1366 e 390 px. Commit `Caixa: cobrar na maquininha integrada (ConnectTEF)`.

### Task 5: Conferência, cupom, NOVIDADES e HANDOFF

**Files:**
- Modify: Financeiro › Conferência (coluna/detalhe com bandeira e NSU quando houver), `gestao/cobrancas.js` (rótulo "Paga sem venda" no Conferir), `sistema/novidades.js` (entrada no topo), `docs/HANDOFF.md` (passos de publicação)
- Test: estender t167 (Conferência mostra NSU; Cobranças mostra "Paga sem venda")

- [ ] **Step 1:** Testes acima → FAIL. **Step 2:** Implementar. **Step 3:** PASS + bump + checagens.
- [ ] **Step 4:** NOVIDADES: "Cobrar na maquininha pelo caixa" (onde: Configurações › Integrações › Recebimentos; perms `config-sistema`) e "Permite parcelar" e "Juros do parcelado".
- [ ] **Step 5:** HANDOFF: ordem de publicação — migration 20261222000000 + repair; `npx supabase functions deploy cobranca --project-ref ezfoymdesmarpunmixbs --use-api --no-verify-jwt --yes`; merge; ligar no clube (spec, "Ligar no clube"). Commit e PR (não mergear: precisa do "sim" do dono às 03:00).

## Depois

Revisão final do branch inteiro (uma, com o modelo mais capaz), correções, PR.
