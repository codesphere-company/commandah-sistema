# Apps › TEF no padrão das Configurações — plano (tela 1 de 4)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans (execução direta, pedido do dono: economizar). Steps use checkbox (`- [ ]`).

**Goal:** a tela de Recebimentos (Apps › TEF) passa ao molde das Configurações, com a ativação das maquininhas numa lista própria, uma linha por maquininha.

**Architecture:** só `assets/js/sistema/recebimentos.js` (+ CSS mínimo em `assets/css/ajustes.css` se faltar algo). Reaproveita `settings-window` / `settings-layout` / `settings-nav` / `settings-pane` (Configurações) e `op-grid` / `op-btn` / `tag` (cadastros). Função `cobranca` não muda (o `salvar` já aceita `terminais` opcional e só grava o que vem).

**Tech Stack:** JS clássico global, sem build. Bancada: `../auditoria-2026-11-03` (Postgres local + fakesupa + Playwright).

**Spec:** `docs/superpowers/specs/2026-12-04-telas-novas-padrao-design.md` (item 1). Maquetes: https://claude.ai/artifact/AN3WibQ9WpjXwRv2EnjEVB

## Global Constraints
- Só administrador (`config-sistema` + `isAdminUser()`), só na nuvem — mensagens de hoje mantidas.
- Escape com `h` / `jsArg`; gravações por `singleFlight`; nada de dado cru no HTML.
- Textos em português, sem `!important` novo, sem `style=""` novo no JS.
- `node scripts/bump-version.js` + entrada em NOVIDADES; publicar às 03:00.

## Review Focus
1. Sem nenhum fornecedor com Maquininha: a parte Maquininhas avisa e oferece "Cadastrar fornecedor" (não mostra Ativar quebrado).
2. Fornecedor sem `ativarPorQr` (simulado, outros): a linha mostra "Informar código" (janela com campo), não o QR.
3. Dois fornecedores com Maquininha: a ativação usa o escolhido em "Qual atende cada uso › Maquininha"; sem escolha, o primeiro ativo.
4. "Desativar" apaga só o código daquela maquininha (os outros ficam).
5. Editar um fornecedor e salvar não apaga códigos das maquininhas (o formulário não manda mais `terminais`).

---

### Task 1: TEF com menu à esquerda e as quatro partes

**Files:**
- Modify: `assets/js/sistema/recebimentos.js` (render, lista, formulário, ativação)
- Test: `../auditoria-2026-11-03/e2e/t168-tef-padrao.js` (novo); ajustar `t152-recebimentos-config.js`, `t159-connecttef-config.js`, `t163-connecttef-ativar.js` aos seletores novos

**Interfaces:**
- Produz: `let recebimentosAba = 'maq'` ('maq' | 'forn' | 'uso' | 'caixa' | 'avisos'); `recebimentosIrAba(aba)`; `recebimentosSelecionado` (id do fornecedor marcado na grade).
- Muda: `recebimentosAtivar(maquininhaId, conectorId)`; `recebimentosTestar(id)`; `recebimentosPausar(id)`; novos `recebimentosDesativarMaq(maquininhaId, conectorId)` e `recebimentosInformarCodigo(maquininhaId, conectorId)` (janela com campo; grava via `salvar` com `terminais:[{maquininhaId,codigo}]`).
- `recebimentosConectorMaq()` → conector ativo com Maquininha (o de `usos.maquininha`, senão o primeiro), ou null.
- `recebimentosSecao` continua ('' | 'novo' | id) e só vale dentro da parte Fornecedores (formulário com trilha "‹ Fornecedores").

- [ ] **Step 1: teste t168 (falha antes)** — com Stone e Rede em `cantina2:maquininhas`, fornecedor simulado com Maquininha e código só na Stone:
  - `#view-recebimentos .settings-nav button` tem 5 itens: Maquininhas, Fornecedores, Qual atende cada uso, No caixa, Avisos; Maquininhas ativo.
  - grade `#recMaqGrade tbody tr` = 2 linhas; Stone com `.tag` "Ativada" e código; Rede "Não ativada" e botão `[data-rec-informar="rd"]` (simulado não tem QR).
  - `recebimentosInformarCodigo('rd', k)` + preencher `#recCodigoNovo` = 'R1' + `#recCodigoSalvar` → banco tem terminal rd=R1 e st continua.
  - `[data-rec-desativar="st"]` → terminal st some; rd fica.
  - aba Fornecedores: `#recFornGrade tbody tr` = 1; dblclick abre formulário sem `#recTerminais`; salvar não mexe nos terminais.
  - sem conectores: parte Maquininhas mostra "Cadastrar fornecedor" (`#recMaqSemForn`).
  - Rodar: `cd ../auditoria-2026-11-03 && FAKE_STAFF_AUTH=1 BENCH_PG_LOG=db/pg-rec.log REPO=<worktree> node e2e/t168-tef-padrao.js` → FALHA.
- [ ] **Step 2: implementar** a casca `settings-window` (título "TEF" no `op-titlebar` com o × de `closeOperationalWindow`), o menu e as cinco partes conforme as maquetes; o formulário perde a seção de terminais e `recebimentosDoForm` deixa de mandar `terminais`; ConnectTEF (`ativarPorQr`) mostra "Ativar pela maquininha" / "Trocar" (gera QR de novo) e "Desativar".
- [ ] **Step 3: rodar t168, t152, t159, t163** → todos ok (ajustar seletores antigos dos três).
- [ ] **Step 4: `node scripts/check-app.js`, `node scripts/check-load-order.js`, `node scripts/bump-version.js`, NOVIDADES**, captura 1366 e 390 px conferida.
- [ ] **Step 5: commit, PR empilhado no #506**, etiqueta só depois do ok do dono.
