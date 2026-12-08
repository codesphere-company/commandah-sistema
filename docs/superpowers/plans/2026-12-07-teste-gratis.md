# Teste grátis — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cadastro sem convite com 14 dias de teste; vencido vira só consulta até pagar.

**Architecture:** coluna `assinaturas.teste_ate` + situação `teste_vencido`, vencida pela rotina das 07:10.
Servidor recusa o que custa (via `plano_libera`) e a gravação de `app_data`/`sales` (via `tenant_pode_gravar`).
Navegador mostra selo/faixa e esconde o que grava. Função `cadastro` aceita Turnstile no lugar do convite.

**Tech Stack:** Postgres/RLS/plpgsql, Edge Function Deno/TS, JS clássico sem build. Bancada `../auditoria-2026-11-03`.

**Spec:** `docs/superpowers/specs/2026-12-07-teste-gratis-design.md`

## Global Constraints
- Teste = 14 dias contados do cadastro (data de Brasília); vence na rotina de 07:10 do 15º dia (`teste_ate < hoje`).
- Clube `clube-olimpico-maringa-y8mt` (`isento`) nunca é afetado; `teste` sem `teste_ate` (convites antigos) nunca vence sozinho.
- `teste_vencido`: só consulta. Pagar (`mensalidade_paga`) leva a `ativa`.
- Limite: 3 cadastros sem convite por IP por dia (Brasília).
- Migrations novas a partir de `20270102000000`; não editar migration aplicada.
- Texto da faixa: "Seu teste grátis acabou — escolha um plano para continuar." Selo: "Teste grátis: faltam N dias".
- Telas novas (formulário sem convite, faixa, selo) só depois das 4 maquetes aprovadas pelo dono.
- `node scripts/bump-version.js` após mudar `assets/js|css`; artigo em `ajuda/artigos.js` + NOVIDADES no mesmo PR.

## Review Focus
- Rotina rodando 2× no mesmo dia: não muda nada a mais (idempotente). → teste em Task 1.
- Teste vencido tentando gravar `app_data` por RPC `security definer` que pula RLS (`sales_apply`, `close_sale`, `sale_reopen`, `venda_conferencia_aplicar`): recusa. → Task 2.
- Cadastro com e-mail já existente durante o limite por IP: erro 409 sem consumir vaga. → Task 3.
- Pagou com teste vencido no meio da tela aberta: reabre ao recarregar `meu_plano_info` (sem logout). → Task 4.
- Leitura (select) de tudo continua liberada em `teste_vencido`, inclusive exportar planilha. → Task 2 e Task 4.

---

### Task 1: Banco — teste_ate, teste_vencido e rotina

**Files:**
- Create: `supabase/migrations/20270102000000_teste_gratis.sql`
- Test: `../auditoria-2026-11-03/db/t-teste-gratis.js`

**Interfaces:**
- Produces: coluna `assinaturas.teste_ate date`; situação `'teste_vencido'` no check;
  `cadastro_teste_gratis(p_user uuid, p_nome text) returns text` (tenant_id; cria estabelecimento como `cadastro_por_convite`, assinatura `plano='teste', situacao='teste', teste_ate = hoje+14` — plano `teste` libera tudo);
  `assinatura_escolher_plano(p_plano text) returns void` (dono/admin do próprio tenant; só em `teste`/`teste_vencido`; aceita `balcao|salao|clube`; grava o plano e `vence_em = hoje`, mantendo a situação, para a tela abrir a 1ª mensalidade);
  `mensalidades_rotina()` devolve também `'testes_vencidos'`; `mensalidade_paga` aceita `teste_vencido` → `ativa`;
  `meu_plano_info()` inclui `teste_ate`; `painel_salvar_assinatura` aceita `teste_vencido` e `p_teste_ate date default null`.

- [ ] **Step 1: teste que falha** — `t-teste-gratis.js`: (a) `cadastro_teste_gratis` cria assinatura `teste` com `teste_ate = hoje+14`; (b) com `teste_ate = hoje-1`, `mensalidades_rotina()` → `situacao='teste_vencido'`, `testes_vencidos=1`; 2ª chamada → `testes_vencidos=0`; (c) `teste` com `teste_ate null` e o clube `isento` não mudam; (d) `assinatura_escolher_plano('salao')` em `teste_vencido` grava plano e mantém situação; recusa em `ativa` e de outro tenant; (e) `mensalidade_paga` numa mensalidade de tenant `teste_vencido` → `ativa`.
- [ ] **Step 2:** rodar `node db/t-teste-gratis.js` na bancada → FAIL (função não existe).
- [ ] **Step 3:** escrever a migration (recriar o check de `situacao`, as funções acima com `create or replace`, mesmos `revoke/grant` das originais).
- [ ] **Step 4:** rodar `node db/t-teste-gratis.js` → PASS; `node db/t-painel-assinatura.js` e `e2e/t187-mensalidade.js` seguem verdes.
- [ ] **Step 5:** commit `feat(banco): teste grátis de 14 dias e situação teste_vencido`.

### Task 2: Servidor — só consulta em teste_vencido

**Files:**
- Modify: mesma migration da Task 1 (ou `20270102010000_teste_vencido_trava.sql`)
- Modify: `supabase/functions/cardapio/index.ts` (POST pedir/confirmar), `supabase/functions/whatsapp/index.ts` (`planoPro`)
- Test: `../auditoria-2026-11-03/db/t-teste-gratis.js` (mais casos)

**Interfaces:**
- Consumes: `teste_vencido` (Task 1).
- Produces: `tenant_pode_gravar(p_tenant text) returns boolean` (falso só em `teste_vencido`; sem linha = verdadeiro);
  `plano_libera` devolve falso para qualquer recurso em `teste_vencido`.

- [ ] **Step 1: teste que falha** — como usuário admin de tenant `teste_vencido`: insert/update em `app_data` recusado; `sales_apply`, `close_sale`, `sale_reopen`, `venda_conferencia_aplicar` levantam `TESTE_VENCIDO`; `select` em `app_data` e `sales` funciona; `plano_libera(t,'nfce')` = falso. Mesmo usuário com `teste` e o clube: tudo grava.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** recriar `app_data_insert_por_papel`/`app_data_update_por_papel` e as políticas de gravação de `sales` com `and public.tenant_pode_gravar(tenant_id)`; no início das 4 RPCs, `if not public.tenant_pode_gravar(<tenant>) then raise exception 'TESTE_VENCIDO'; end if;`. Corpo das políticas copiado da última versão (`20261108000000_perfil_garcom.sql` e a última de `sales`).
- [ ] **Step 4:** `cardapio` responde 402 "Cardápio indisponível no momento." quando `tenant_pode_gravar` falso; `whatsapp` trata `teste_vencido` como sem plano. `nfce` e `cobranca` já respeitam `plano_libera`.
- [ ] **Step 5:** rodar `t-teste-gratis.js` → PASS; CI de isolamento (`#571`) local verde; commit `feat(banco): teste vencido só consulta no servidor`.

### Task 3: Função cadastro sem convite

**Files:**
- Modify: `supabase/functions/cadastro/index.ts`
- Create: tabela `cadastro_tentativas(ip text, dia date, n int, primary key(ip,dia))` na migration da Task 1
- Test: `../auditoria-2026-11-03/e2e/t193-cadastro-teste.js` (função contra o fakesupa)

**Interfaces:**
- Consumes: `cadastro_teste_gratis` (Task 1).
- Produces: POST `{nome,email,senha,turnstile}` sem `codigo` → `{ok:true, tenant_id, teste_ate}`; com `codigo` segue o fluxo atual.
  Secret novo `TURNSTILE_SECRET` (verificação em `https://challenges.cloudflare.com/turnstile/v0/siteverify`).

- [ ] **Step 1: teste que falha** — sem token → 400 "Confirme que você não é um robô."; token inválido → 400 mesmo texto; 4º cadastro do mesmo IP no dia → 429 "Muitos cadastros hoje deste endereço. Tente amanhã ou fale com o Commandah."; e-mail existente → 409 e não conta no limite; ok → assinatura `teste` com `teste_ate`; com convite → igual ao de hoje.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar (IP de `x-forwarded-for`/`cf-connecting-ip`; contar só cadastro criado; `audit_log` "Estabelecimento criado pelo teste grátis").
- [ ] **Step 4:** rodar → PASS; commit `feat(cadastro): cadastro sozinho com teste grátis`.

### Task 4: Telas — formulário, selo, faixa e só consulta

> Só depois das 4 maquetes aprovadas.

**Files:**
- Modify: `assets/js/core/estabelecimento.js` (formulário: convite vira opcional, Turnstile), `assets/js/core/planos.js`, `assets/js/core/travas.js` (ou onde o menu é filtrado), `assets/js/sistema/assinatura.js`, `assets/css/` conforme maquete
- Modify: `assets/js/sistema/novidades.js`, `ajuda/artigos.js` (artigo `teste-gratis`), `ajuda/index.html` se mudar `?v=`
- Test: `../auditoria-2026-11-03/e2e/t194-teste-gratis-tela.js`

**Interfaces:**
- Consumes: `meu_plano_info().situacao/teste_ate`.
- Produces: `planoSoConsulta(): boolean` e `testeDiasRestantes(): number|null` em `core/planos.js`.

- [ ] **Step 1: teste que falha** — `teste` com `teste_ate` = hoje+4: selo "Teste grátis: faltam 4 dias"; com hoje+1 aviso forte. `teste_vencido`: faixa com o texto fixo e botão para Minha Assinatura; menu só Relatórios, exportações e Minha Assinatura; caixa/comandas/cadastros não abrem; exportar planilha funciona; Minha Assinatura deixa escolher Balcão/Salão/Clube e pagar. Clube: nada aparece.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3:** implementar conforme a maquete escolhida; `singleFlight` e `h()` como de costume.
- [ ] **Step 4:** rodar t194 + t186 + t187 → PASS; `node scripts/check-app.js`, `node scripts/check-load-order.js`, `node scripts/bump-version.js`.
- [ ] **Step 5:** commit `feat(tela): teste grátis — selo, faixa e só consulta`.

### Task 5: Painel da plataforma

**Files:**
- Modify: `painel/` (ficha do cliente › Assinatura)
- Test: `../auditoria-2026-11-03/e2e/t188-painel-assinatura.js` (casos novos)

**Interfaces:** Consumes `painel_salvar_assinatura(..., p_teste_ate)` e `painel_clientes` com `teste_ate`.

- [ ] **Step 1:** teste: ficha mostra "Teste até DD/MM"; mudar a data e Confirmar grava e, se era `teste_vencido` com data futura, volta a `teste`.
- [ ] **Step 2:** FAIL → implementar → PASS; commit `feat(painel): estender teste grátis`.

### Publicação (só com "sim" do dono, regra de horário)
1. `npx supabase secrets set TURNSTILE_SECRET=...` (dono cola o valor).
2. Migration(s) + `migration repair`, `notify pgrst, 'reload schema'`.
3. Deploy `cadastro`, `cardapio`, `whatsapp`.
4. Merge; conferir cadastro real com e-mail de teste e apagar o estabelecimento de teste depois.
