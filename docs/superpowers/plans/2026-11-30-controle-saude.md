# Centro de controle: saúde do sistema + Grafana — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Centro de controle mostra só a saúde do sistema (comanda que não chegou, impressão, lentidão, aparelhos), sem vendas; os servidores (Supabase, Evolution/VPS, Cloudflare) ficam num painel do Grafana Cloud alimentado por um agente Alloy na VPS.

**Architecture:** Parte 1 estende o sinal de 60 s do aparelho (`aparelho_sinal`) com comandas recusadas e tempos de resposta; `controle_achados` ganha dois incidentes; a tela perde os blocos de vendas. Parte 2 é configuração versionada em `infra/grafana/` e instalada na VPS: Alloy raspa VPS, contêineres, Evolution, Supabase (metrics) e Cloudflare, e manda para o Grafana Cloud.

**Tech Stack:** JS puro sem build, Postgres/Supabase (plpgsql), Grafana Alloy, Grafana Cloud (grátis).

**Spec:** `docs/superpowers/specs/2026-11-30-controle-saude-design.md`

## Global Constraints
- Worktree `.claude/worktrees/controle-saude`, branch `feat/controle-saude`. Bancada em `../auditoria-2026-11-03` (caminho relativo à pasta principal do repo).
- Funções novas/trocadas: `security definer set search_path to ''`, `revoke all ... from public, anon, authenticated`; leitura do painel só com `eh_operador_plataforma()`.
- Migration nova: `supabase/migrations/20261208000000_controle_saude.sql`. Não editar migration aplicada. Ao trocar uma função, partir da **última** definição dela (`controle_resumo`/`controle_cliente` em `20261201000000_controle_detalhe.sql`; `aparelho_sinal`, `controle_achados`, `controle_texto`, `controle_avaliar` em `20261129000000_centro_controle.sql`).
- Limites do sinal: no máximo 20 comandas recusadas por sinal; textos `left(..., 60)` (erro `left(..., 120)`); tempos 0–120000 ms; contagem de lentas 0–1000.
- Lentidão: atenção com média > 2000 ms **ou** ≥ 3 chamadas > 5000 ms no minuto, por 3 minutos seguidos (`lento_desde <= now() - 2 min`); crítico se `lento_desde <= now() - 10 min`.
- Garçom não vê mensagem nova; a anotação é silenciosa.
- Depois de mexer em `assets/js`/`assets/css`: `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
- Chave de serviço do Supabase e chave da Cloudflare **nunca** no repo nem no Grafana Cloud: só em `/opt/commandah-alloy/.env` (root, chmod 600) na VPS.
- Migration, merge, mexer na VPS: só com "sim" do dono. Execução direta na sessão + uma revisão final.

## Review Focus
1. Garçom reenvia o mesmo pedido e passa → o alerta some (não pode ficar crítico mandando WhatsApp por 2 h). Teste no Task 2 (`batchId` limpa) e no Task 1 (sinal com lista vazia fecha o incidente em 3 min).
2. Aparelho sem internet: falhas de rede não podem virar "lentidão" (timeout de rede ≠ servidor lento) nem dobrar como queda. Teste no Task 2: fetch que rejeita não entra na média.
3. O próprio `aparelho_sinal` e o Realtime (websocket) não entram na medição. Teste no Task 2.
4. Aparelho antigo (versão sem os campos novos) continua mandando sinal sem erro. Teste no Task 1: sinal sem os campos novos → ok, colunas com padrão.
5. Incidente que sobe de atenção para crítico precisa passar a avisar (o `controle_avaliar` só atualizava `detalhe`). Teste no Task 1.

---

### Task 1: Banco — sinal estendido, incidentes novos, vendas fora

**Files:**
- Create: `supabase/migrations/20261208000000_controle_saude.sql`
- Test: `../auditoria-2026-11-03/db/t-controle-saude.js` (copiar o cabeçalho/helpers de `db/t-controle.js`)

**Interfaces:**
- Produces (colunas em `aparelhos_sinal`): `comandas_recusadas jsonb not null default '[]'`, `resp_media_ms int`, `resp_pior_ms int`, `resp_lentas int not null default 0`, `lento_desde timestamptz`.
- Produces (campos aceitos em `aparelho_sinal(p jsonb)`): `comandasRecusadas: [{at, local, quem, itens, erro, batchId}]`, `respMediaMs`, `respPiorMs`, `respLentas`, `lentoDesde`.
- Produces (incidentes em `controle_achados`): `comanda_nao_chegou` (chave `''`, crítico, detalhe `{aparelhos, comandas, locais, quem, desde}`), `sistema_lento` (chave `''`, gravidade `atencao` ou `critico`, detalhe `{aparelhos, mediaMs, piorMs, desde}`).
- Produces (`controle_resumo()` por cliente): sem `hoje`, `horas`, `top`; cada aparelho ganha `mediaMs`, `piorMs`, `lento` (bool). Topo ganha `lentidaoGeral` (bool: ≥ 2 clientes com `sistema_lento` aberto).
- Produces (`controle_cliente(p_tenant)`): sem `hoje`, `antes`, `horas`, `top`; aparelhos com os mesmos campos novos.
- Remove: `controle_vendas`, `controle_horas`, `controle_top` (`drop function`).

- [ ] **Step 1: Escrever o teste** `db/t-controle-saude.js` com os casos:
  - `sinal antigo sem campos novos → ok, comandas_recusadas = []`, `resp_lentas = 0`.
  - `sinal com 25 recusadas guarda só 20`; `erro com 500 chars guarda 120`; `respMediaMs 999999 → 120000`; `respMediaMs -5 → 0`.
  - `recusada há 1 min com caixa aberto → controle_achados tem comanda_nao_chegou critico`, detalhe `comandas = 1`.
  - `lista vazia no sinal seguinte → incidente fecha após 3 min de ausência` (usar `ausente_desde` recuado como os testes da etapa 1).
  - `lento_desde = now()-3min → sistema_lento atencao`; `now()-11min → critico`; `now()-1min → nada`.
  - `controle_avaliar: incidente sistema_lento aberto como atencao vira critico no achado seguinte → gravidade = 'critico' e avisos = 1`.
  - `controle_resumo() como op: cliente sem chave 'hoje'/'horas'/'top'`; `aparelho tem mediaMs`; `lentidaoGeral true com 2 clientes lentos`.
  - `controle_cliente('t-a') sem 'hoje'`; `como caixa → erro sem permissão`.
  - `controle_texto('comanda_nao_chegou', ...)` contém `não chegou ao servidor`; `controle_texto('sistema_lento', ...)` contém `lento`.

- [ ] **Step 2: Rodar e ver falhar**
Run: `cd ../auditoria-2026-11-03 && REPO=../commandah-sistema/.claude/worktrees/controle-saude bash db/up.sh > db/up.log 2>&1 </dev/null && node db/t-controle-saude.js`
Expected: falha em `column "comandas_recusadas" does not exist`.

- [ ] **Step 3: Escrever a migration**
  - `alter table aparelhos_sinal add column if not exists ...` (colunas acima).
  - `aparelho_sinal`: mesma função da etapa 1 + os campos novos no insert/update (validação pelos limites globais; lista cortada com `jsonb_path_query_array` ou subselect `with ordinality where i <= 20`, cada item reduzido a `{at, local, quem, itens, erro, batchId}` com `left()`).
  - `controle_achados`: dois CTEs novos com a mesma regra de cliente monitorado (`mon`); `comanda_nao_chegou` quando algum aparelho visto há < 5 min tem `jsonb_array_length(comandas_recusadas) > 0`; `sistema_lento` quando algum aparelho visto há < 5 min tem `lento_desde <= now() - interval '2 minutes'` (crítico se `<= 10 minutes`).
  - `controle_texto`: `comanda_nao_chegou` → `'comanda da mesa ' || local || ' não chegou ao servidor (' || quem || ', ' || aparelho || ')'` (com `coalesce`; várias → `'N comandas não chegaram ao servidor (...)'`); `sistema_lento` → `'sistema lento (média ' || s || ' s, ' || aparelho || ')'`; `venda_nao_subiu` → `'comanda/venda parada no aparelho (...)'`.
  - `controle_avaliar`: no passo 1 (presente), `set ausente_desde = null, detalhe = a.detalhe, gravidade = a.gravidade`.
  - `controle_resumo`/`controle_cliente`: tirar vendas; acrescentar campos dos aparelhos e `lentidaoGeral`.
  - `drop function if exists public.controle_top(...), public.controle_horas(...), public.controle_vendas(...)` depois de trocar quem as usa.

- [ ] **Step 4: Rodar e ver passar** — mesmo comando. Expected: todos os casos ok. Rodar também `node db/t-controle.js`, `db/t-controle-tela.js`, `db/t-controle-detalhe.js` e ajustar só os asserts de vendas que deixaram de existir (remover, não afrouxar outros).

- [ ] **Step 5: Commit** `git add supabase/migrations/20261208000000_controle_saude.sql && git commit` (teste fica na bancada, fora do repo).

### Task 2: Aparelho — anotar comanda recusada e medir tempo de resposta

**Files:**
- Modify: `assets/js/operacao/cozinha.js` (`sendItemsToKitchen`, bloco `catch` e sucesso)
- Modify: `assets/js/core/sinal.js` (anotações, medição, campos no `rpc`)
- Modify: `assets/js/core/boot.js:53` (passar `global.fetch` medido ao `createClient`)
- Test: `../auditoria-2026-11-03/e2e/t107-controle-saude-aparelho.js` (padrão de `t106`, `FAKE_STAFF_AUTH=1`)

**Interfaces:**
- Produces em `sinal.js`: `sinalAnotarRecusa({local, quem, itens, erro, batchId})`, `sinalLimparRecusa(batchId)`, `sinalRecusas() -> array` (localStorage `commandah:recusas`, máx. 20), `fetchMedido(input, init) -> Promise<Response>`, `sinalTempos() -> {mediaMs, piorMs, lentas, lentoDesde}` (zera a janela a cada envio).
- Consumes: `aparelho_sinal` com os campos do Task 1.
- Regras: `fetchMedido` ignora URL com `/rpc/aparelho_sinal` e `/realtime/`; rejeição (rede) não entra na média; minuto é "lento" com média > 2000 ou ≥ 3 lentas (> 5000); `lentoDesde` = início da sequência de minutos lentos, `null` no primeiro minuto bom. Recusa sem `batchId` igual sai 30 min depois de um envio bem-sucedido do mesmo aparelho.
- `fetchMedido` precisa ser declarado antes de `boot.js` (sinal.js já vem antes; conferir com `check-load-order`).

- [ ] **Step 1: Escrever o teste** t107:
  - `insert em orders falha (rota interceptada 500) → toast igual ao de hoje e localStorage commandah:recusas tem 1 item com local e batchId`.
  - `reenvio do mesmo carrinho com sucesso → recusas vazia`.
  - `próximo sinal leva comandasRecusadas` (interceptar o corpo do `rpc/aparelho_sinal`).
  - `respostas atrasadas 2500 ms por 3 sinais (relógio falso) → lentoDesde preenchido`; `fetch que rejeita não altera mediaMs`; `chamada a rpc/aparelho_sinal não conta`.

- [ ] **Step 2: Rodar e ver falhar**
Run: `cd ../auditoria-2026-11-03 && FAKE_STAFF_AUTH=1 node e2e/t107-controle-saude-aparelho.js ../commandah-sistema/.claude/worktrees/controle-saude`
Expected: falha em `commandah:recusas` vazio.

- [ ] **Step 3: Implementar** as funções acima; em `cozinha.js` chamar `sinalAnotarRecusa` no `catch` (mensagem do erro cortada) e `sinalLimparRecusa(batchId)` após `OrdersStore.create` dar certo (guardar com `typeof ...==='function'`); em `boot.js` `createClient(URL, KEY, { global: { fetch: fetchMedido } })`; em `enviarSinalAgora` mandar `comandasRecusadas: sinalRecusas(), ...sinalTempos()`.

- [ ] **Step 4: Rodar e ver passar** — t107 ok; `node scripts/bump-version.js && node scripts/check-app.js && node scripts/check-load-order.js` sem erro; rodar `t102`/`t103` (sinal da etapa 1) sem regressão.

- [ ] **Step 5: Commit**

### Task 3: Tela — sem vendas, alertas novos, botão Grafana

**Files:**
- Modify: `assets/js/sistema/controle.js` (topo, cartão, detalhe, servidores, textos)
- Modify: `assets/css/` (arquivo onde estão as classes `ctl-*`; tirar só as classes que ficarem sem uso)
- Modify: `assets/js/core/config.js` (constante `CONTROLE_GRAFANA_URL = ''`, preenchida no Task 4)
- Test: ajustar `../auditoria-2026-11-03/e2e/t104-controle-tela.js`, `t105-controle-detalhe.js`, `t106-controle-servidores.js`

**Interfaces:**
- Consumes: formato do `controle_resumo`/`controle_cliente` do Task 1.
- `controleTextoIncidente` ganha `comanda_nao_chegou` e `sistema_lento`; `venda_nao_subiu` passa a dizer "comanda/venda parada no aparelho".
- Cartão: ordem comandas → impressão → lentidão → aparelhos; sem "vendas hoje"/faturamento. Topo (`.ctl-sub`): sem total de vendas; faixa amarela "Lentidão geral — provável servidor" quando `lentidaoGeral`.
- Detalhe: tira "Vendas por hora", "Mais vendidos" e comparação; chip do aparelho mostra `média X s` (amarelo se `lento`).
- Servidores: `controleServidoresHtml` vira um botão `Servidores (Grafana)` (`<a target="_blank" rel="noopener">`) se `CONTROLE_GRAFANA_URL`; vazio → bloco some. Tirar `controleLerServidores`, faixa de servidores e funções só usadas por eles. Link não precisa de CSP (navegação, não fetch).

- [ ] **Step 1: Ajustar os testes** t104–t106: remover asserts de vendas/horas/top/cartões Supabase-VPS; acrescentar `texto "não chegou ao servidor" com incidente comanda_nao_chegou`, `faixa "Lentidão geral" com lentidaoGeral`, `chip com "média 2,5 s"`, `sem texto "Vendas" na tela`, `botão Servidores (Grafana) com href quando a constante existe`, captura 1366 e 390.
- [ ] **Step 2: Rodar e ver falhar** — `FAKE_STAFF_AUTH=1 node e2e/t104-controle-tela.js <worktree> <pasta-capturas>` (e t105, t106). Expected: falham nos textos novos.
- [ ] **Step 3: Implementar** a tela.
- [ ] **Step 4: Rodar e ver passar** — t104–t107 ok; bump + checks; olhar as capturas 1366/390 (claro e escuro).
- [ ] **Step 5: Commit**

### Task 4: Grafana — Alloy na VPS, painel e alertas

**Files:**
- Create: `infra/grafana/config.alloy`, `infra/grafana/README.md`, `infra/grafana/painel-servidores.json`, `infra/grafana/alertas.md`
- Modify: `infra/coletor/README.md` (nota: substituído pelo Alloy; como desligar)

**Interfaces:**
- `.env` na VPS (`/opt/commandah-alloy/.env`, chmod 600): `GCLOUD_PROM_URL`, `GCLOUD_PROM_USER`, `GCLOUD_TOKEN` (só escrita de métricas), `SUPABASE_REF`, `SUPABASE_SECRET` (chave de serviço ou chave secreta nova só para isto), `CF_API_TOKEN` (Analytics Read), `CF_ZONE` (commandah.com.br), `EVOLUTION_URL`, `EVOLUTION_KEY`.
- `config.alloy`: `prometheus.exporter.unix` (CPU, mem, disco, rede), `prometheus.exporter.cadvisor` ou `discovery.docker` (contêineres evolution, caddy, postgres, redis), `prometheus.scrape` do Supabase `https://${SUPABASE_REF}.supabase.co/customer/v1/privileged/metrics` com basic auth `service_role`/`${SUPABASE_SECRET}`, `prometheus.exporter.cloudflare` com `CF_API_TOKEN`, Evolution: `/metrics` se a versão expõe, senão `prometheus.exporter.blackbox` no estado das instâncias; tudo com `scrape_interval = "60s"` → `prometheus.remote_write` para o Grafana Cloud. Limite de memória do serviço: `MemoryMax=200M` no systemd.
- Painel: linhas VPS, Evolution, Supabase (com limites 8 GB banco, conexões máx.), Cloudflare (requisições, banda, 4xx/5xx).
- Alertas (e-mail do dono no Grafana): VPS sem dados 5 min; disco VPS > 85%; contêiner parado 5 min; instância WhatsApp desconectada 10 min; CPU Supabase > 80% por 10 min; conexões > 80% do máximo; 5xx Cloudflare > 1% das requisições por 10 min.

- [ ] **Step 1:** Escrever `config.alloy` + README (instalação: repositório apt do Grafana, `alloy` como serviço, `.env`, `MemoryMax`) e validar localmente com `alloy fmt infra/grafana/config.alloy` (ou na VPS depois do "sim").
- [ ] **Step 2:** Dono cria a conta Grafana Cloud e o token da Cloudflare (Analytics Read); Claude guia pelo navegador se pedido.
- [ ] **Step 3 (com "sim"):** instalar na VPS pelo README; conferir no Grafana Explore que chegam `node_cpu_seconds_total`, métricas `pg_*` do Supabase e `cloudflare_*`; conferir `systemctl status alloy` e memória < 200 MB.
- [ ] **Step 4:** importar `painel-servidores.json`, criar os alertas de `alertas.md`, testar um alerta (parar o redis por 6 min fora do horário do clube **só com "sim"**, ou usar "Test" da regra).
- [ ] **Step 5:** pôr a URL do painel em `CONTROLE_GRAFANA_URL` (bump + checks), desligar o cron do coletor antigo (`/opt/commandah-coletor`), commit.

### Task 5: Revisão final e publicação

- [ ] **Step 1:** Uma revisão final do branch inteiro (subagente, foco em segurança do sinal e chaves).
- [ ] **Step 2:** Atualizar `docs/HANDOFF.md` (estado do centro de controle) no branch.
- [ ] **Step 3 (com "sim"):** aplicar a migration 20261208000000 + repair; merge do PR; conferir `commandah.com.br/?controle` com a conta dona (sem vendas, botão Grafana).
- [ ] **Step 4:** Atualizar a memória `controle-saude`.
