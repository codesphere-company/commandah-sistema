# Centro de controle — Etapa 4 (uso dos servidores) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** bloco "Servidores" no Centro de controle com o uso do Supabase (banco, arquivos, MAU, conexões; egress por link) e da VPS do WhatsApp (CPU, memória, disco, serviços), histórico diário e faixa amarela quando há problema.

**Architecture:** o Supabase é lido por SQL em `controle_servidores()`. A VPS manda `vps_sinal(p_segredo, p)` a cada 5 min por `infra/coletor/coletor.sh` (cron do root). O pg_cron diário grava a foto em `plataforma_uso_diario`. A tela lê `controle_servidores()` junto com o resumo.

**Tech Stack:** Postgres (plpgsql, vault, pg_cron), bash + curl na VPS, JS clássico; bancada `../auditoria-2026-11-03`.

**Spec:** `docs/superpowers/specs/2026-11-28-centro-controle-etapa4-design.md`

## Global Constraints
- Migration `supabase/migrations/20261202000000_controle_servidores.sql`; aplicar só com "sim".
- Limites do Pro em `plataforma_limites`: `banco` 8 GB (8589934592 bytes), `arquivos` 100 GB (107374182400 bytes), `mau` 100000. Conexões contra `current_setting('max_connections')` (hoje 60).
- Cores: verde < 70%, amarelo 70–90%, vermelho > 90%.
- Faixa amarela: VPS sem sinal há mais de 15 min, disco da VPS acima de 85%, serviço parado, recurso do Supabase acima de 90%.
- Link do egress: `https://supabase.com/dashboard/org/vnshlsvnbtiloynzgdqu/usage`.
- Segredo da VPS no vault `vps_segredo` e em `/opt/commandah-coletor/.env` (chmod 600); nunca no repositório.
- `vps_sinal` aceita até 10 serviços, nome até 40 caracteres; números limitados (CPU 0–1000%, tamanhos ≥ 0).

## Review Focus
- Segredo errado ou vazio em `vps_sinal` → erro genérico, nada gravado (teste em Task 1).
- Vault sem `vps_segredo` (banco local ou ainda não criado) → `vps_sinal` recusa sempre, nunca aceita segredo vazio (Task 1).
- VPS que nunca mandou sinal → cartão "VPS sem sinal ainda", sem quebrar a tela (Task 2).
- Cliente (dono, admin) chamando `controle_servidores` → "sem permissao" (Task 1).
- Foto diária rodando duas vezes no mesmo dia → atualiza, não duplica (Task 1).

---

### Task 1: Banco

**Files:** Create `supabase/migrations/20261202000000_controle_servidores.sql`. Test `../auditoria-2026-11-03/db/t-controle-servidores.js`.

**Interfaces (produz):**
- Tabelas `plataforma_limites(recurso pk, limite numeric, unidade text)`, `plataforma_vps(id smallint pk check (id = 1), cpu numeric, mem_usada_mb, mem_total_mb, disco_usado_gb, disco_total_gb numeric, servicos jsonb, visto_em timestamptz)`, `plataforma_uso_diario(dia date, recurso text, valor numeric, pk(dia, recurso))`. RLS ligada, sem grant.
- `vps_sinal(p_segredo text, p jsonb) returns jsonb`, grant anon e authenticated. Compara com `vault.decrypted_secrets` `vps_segredo`; vault vazio ou diferente → `raise exception 'recusado'`. Campos de `p`: `cpu`, `memUsadaMb`, `memTotalMb`, `discoUsadoGb`, `discoTotalGb`, `servicos: [{nome, ok}]`.
- `controle_servidores() returns jsonb`, só operador: `{agora, supabase:{banco, arquivos, mau, conexoes, maxConexoes, limites:{banco, arquivos, mau}}, vps: null | {cpu, memUsadaMb, memTotalMb, discoUsadoGb, discoTotalGb, servicos, vistoEm}, historico:{<recurso>:{d7, d30}}}`; `d7` e `d30` = valor de hoje menos a foto mais próxima de 7 e 30 dias atrás (null sem foto).
- `plataforma_uso_foto()`: upsert da foto do dia (`banco`, `arquivos`, `mau`, `vps_disco`, `vps_mem`); cron `plataforma-uso-diario` `50 7 * * *` (guardado por `pg_available_extensions`, como na etapa 1). `controle_limpar` apaga fotos com mais de 90 dias.
- `storage.objects` ausente → arquivos = 0 (`to_regclass`).

- [ ] Testes: cliente recusado; segredo certo grava e atualiza (1 linha); segredo errado/vazio/vault sem segredo recusa; números fora da faixa limitados; 11 serviços → 10; operador lê supabase com banco > 0 e maxConexoes; vps null sem sinal; foto 2x no dia = 1 linha por recurso; historico d7 com foto de 7 dias atrás.
- [ ] `REPO=<worktree> bash db/up.sh` + `node db/t-controle-servidores.js` → FAIL; escrever a migration; → PASS; `t-controle*` continuam verdes.
- [ ] Commit `feat(controle): uso do Supabase e sinal da VPS no banco`.

### Task 2: Tela

**Files:** Modify `assets/js/sistema/controle.js` (lê `controle_servidores` em `controleLer`, guarda em `controleServidores`; `controleServidoresHtml()` desenha o bloco depois da grade de clientes, só na lista), `assets/css/ajustes.css` (`.ctl-srv*`). Test `../auditoria-2026-11-03/e2e/t106-controle-servidores.js`.

- [ ] Teste t106: dois cartões (Supabase com 4 barras + link do egress com o slug; VPS com CPU/memória/disco e os 4 serviços); barra de 75% amarela e de 95% vermelha; VPS com `visto_em` de 20 min → faixa amarela "VPS do WhatsApp sem sinal há 20 min"; serviço `ok:false` → faixa; disco 90% → faixa; sem linha em `plataforma_vps` → "sem sinal ainda"; crescimento "+N em 7 dias" com foto antiga; celular sem rolagem lateral; sem erro na página.
- [ ] Rodar → FAIL; implementar; → PASS; t104 e t105 verdes; `check-app`, `check-load-order`, `bump-version`.
- [ ] Commit `feat(controle): bloco Servidores no painel`.

### Task 3: Coletor da VPS

**Files:** Create `infra/coletor/coletor.sh`, `infra/coletor/README.md`.

- `coletor.sh` lê `/opt/commandah-coletor/.env` (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VPS_SEGREDO`). Calcula CPU = `loadavg` de 5 min ÷ `nproc` × 100, memória (`free -m`: total e total − available), disco (`df -BG /`) e `docker ps -a --format '{{.Names}} {{.State}}'` para os 4 serviços `evolution-evolution-1`, `evolution-caddy-1`, `evolution-postgres-1`, `evolution-redis-1`. Faz POST em `/rest/v1/rpc/vps_sinal` com `curl -m 20`; falha em silêncio.
- README: instalar (copiar para `/opt/commandah-coletor`, `.env` com chmod 600, cron `*/5 * * * * /opt/commandah-coletor/coletor.sh >/dev/null 2>&1`) e criar o segredo no vault.
- [ ] Testar o script contra a bancada (Postgres local com `vps_sinal`) usando um `.env` de teste; conferir a linha em `plataforma_vps`.
- [ ] Commit `feat(controle): coletor da VPS`.

### Publicação (só com o "sim")
1. Gerar o segredo, gravar `vps_segredo` no vault.
2. Aplicar a migration e rodar `migration repair`.
3. Instalar o coletor na VPS e conferir o primeiro sinal.
4. Fazer o merge.
