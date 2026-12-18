# Commandah — guia rápido

Comanda/PDV de bares e lanchonetes, em produção. Estado atual e decisões: `docs/HANDOFF.md`. Arquitetura: `docs/ARQUITETURA.md`.

## Stack
- Front: HTML/CSS/JS puro, **sem build, sem npm**. Bibliotecas por CDN com versão fixa + SRI: supabase-js, qrcodejs, Turnstile. A SheetJS (xlsx) fica no próprio site, em `assets/vendor/` (versão no nome do arquivo, sem `?v=`).
- Back: Supabase (Postgres + RLS + RPCs + Edge Functions em Deno/TS). Agente de impressão em C# (Windows).
- Deploy: **merge na `main` = produção na hora.** Endereço oficial do sistema `https://app.commandah.com.br` (t-app, 09/12); `https://commandah.com.br` é o site de vendas (pasta `vendas/`, `worker.js`) desde 10/12, com o sistema antigo em `/sistema` só para a mudança dos aparelhos (Cloudflare Workers, publicado pelo workflow `publicar-cloudflare.yml` com `wrangler.jsonc`); o GitHub Pages (`https://codesphere-company.github.io/commandah-sistema/`) ainda publica junto até o redirecionamento. Sem prévia de PR.

## Comandos
- Rodar local: `npx serve .` ou `python -m http.server` na raiz e abrir `http://localhost:<porta>/` (login real precisa do domínio publicado por causa do Turnstile).
- Checar (o mesmo que o CI faz): `node scripts/check-app.js` e `node scripts/check-load-order.js` (precisa de `npm i --no-save acorn@8.14.0 acorn-walk@8.3.4`).
- Depois de mudar qualquer arquivo de `assets/js` ou `assets/css`: `node scripts/bump-version.js` (troca o `?v=`; o CI recusa o PR sem isso).
- Teste de isolamento entre estabelecimentos no CI (`teste-isolamento.yml`) em todo PR que mexe em migration; local: `bash scripts/banco-teste/montar.sh` + `node scripts/test-isolamento.js` (PGHOST/PGPORT/PGUSER do Postgres local, `npm i --no-save pg@8`). Fora isso, não há testes automáticos nem lint. Mudança de tela: conferir no Chrome (captura) e na bancada local (`../auditoria-2026-11-03`) antes do merge, e no site oficial logo depois.
- Migrations e Edge Functions: ver "Como o Claude trabalha aqui" em `docs/HANDOFF.md` (CLI do Supabase desta máquina).
- Edge Functions só aceitam chamada de navegador vinda de `https://app.commandah.com.br`, `https://commandah.com.br` e `www` (fixos em `_shared/cors.ts`, SEG-0412) e das origens do secret `ALLOWED_ORIGINS`. Para testar de outra origem (localhost, prévia), acrescente no secret (separado por vírgula, sem barra no fim).

## Mapa das pastas
Área por pasta em `assets/js/` (core, cadastros, vendas, operacao, fiscal, impressao, gestao, sistema); CSS em `assets/css/` na ordem tokens → estrutura → componentes → ajustes. Para achar código: `graphify query` ou `grep -rn "function nome" assets/js`.

## Regras dos scripts (importante)
- Todos são **scripts clássicos** (não `type="module"`), síncronos, e compartilham o escopo global. Os `onclick="..."` do HTML gerado chamam funções globais: **não** transformar em módulo.
- A ordem das tags em `index.html` é a ordem de execução. Código que roda no carregamento (fora de função) só pode usar o que já foi declarado em arquivo anterior. `core/travas.js` e `core/boot.js` são sempre os últimos.
- Arquivo novo: criar na pasta da área, acrescentar a tag com o mesmo `?v=` no lugar certo da ordem e rodar as checagens.
- Achar uma função: `grep -rn "function nome" assets/js`. Cada arquivo começa com o marcador `/* ============ SEÇÃO ============ */`.

## Central de Ajuda (regra do dono, 05/12/2026)
- Página pública em `ajuda/` (https://commandah.com.br/ajuda/): `artigos.js` (conteúdo), `ajuda.js` (motor), `ajuda.css`.
- **Toda regra, função ou tela nova (ou mudança de uma existente) entra na Central de Ajuda no mesmo PR**: artigo novo ou atualizado em `ajuda/artigos.js`, com `atualizado:'DD/MM/AAAA'`, junto da entrada em NOVIDADES (`assets/js/sistema/novidades.js`). Mudou `ajuda/*.css|js`? Troque o `?v=` em `ajuda/index.html`.
- Texto para quem opera (caixa, garçom, administrador): caminho do menu em `[[Menu › Tela]]`, passos curtos. Nada de detalhe interno (tabelas, funções, segredos, dados do clube).

- Código, comentários, UI e commits em **português**. Nomes de função em camelCase inglês/misto, como já existe (ex.: `renderComandas`, `gcConfirmOrder`).
- Comentários citam o ID da auditoria/tarefa (SEG-12, PROD-17, t207...) com o porquê.
- Ações que gravam venda/pedido passam por `singleFlight` (trava de duplo clique).
- Escape de HTML/atributos com os helpers existentes (`h`, `jsArg`); nunca concatenar dado do usuário cru.
- Endereço externo novo no código = acrescentar na meta CSP do `index.html`.

## Diretrizes de design e UI/UX (obrigatório em toda tela nova ou mexida)
Detalhe dos moldes e conferência: skill `.claude/skills/padrao-commandah/SKILL.md` (carregar antes de mexer em tela).

**Antes de codar:** 4 visuais diferentes (maquetes num artifact) para o dono escolher; o código copia a maquete
escolhida inteira (faixa, barra, rodapé, textos). Correção de bug sem mudança visível não precisa.

### 1. Stack de UI
- CSS puro, sem framework, sem build. Arquivos em `assets/css/` na ordem `tokens.css` → `estrutura.css` → `componentes.css` → `ajustes.css`.
- Componentes próprios (classes já existentes), nada de biblioteca de UI. Moldes: lista `op-window` + `op-toolbar` + `op-btn` (helpers `listaPadraoHtml`/`listaCel`/`listaAcoes` em `core/crud.js`); janela `openModal(...)` com rodapé `consumer-modal-actions` (`consumer-back` + `consumer-save`); configuração `settings-window` + `settings-nav`; área do menu `central:true`; blocos `cc-item`; relatório `generic-report-layout`; contas por prazo estilo C (`gestao/contas.js`). `pdv-shell` é antigo: não usar.
- Ícones: só `ICN.*` (SVG do sistema), sempre com texto ao lado; botão só com ícone leva `aria-label`. Sem emoji como ícone.
- Gráficos: sem biblioteca; barras e números em HTML/CSS com os tokens.

### 2. Cores (sempre `var(--c-...)` de `assets/css/tokens.css`; nunca hex no JS/CSS de tela, o tema escuro troca os valores)
- Ação principal: `--c-primary` #0F766E (hover `--c-primary-hover`, fundo suave `--c-primary-soft`, texto `--c-primary-text`).
- Marca (logo e detalhes, não botão): `--c-mark` roxo #5B2A86, `--c-mark-lima` #A3D139, `--c-mark-tinta` #24123A; moldura `--c-frame` (navy #24123A).
- Fundo: `--c-bg` #F4F6F8 (escuro #14171C). Superfície: `--c-surface` #FFFFFF (escuro #1C2027), faixas `--c-surface-2`, áreas afundadas `--c-surface-3`.
- Texto: `--c-text`, `--c-text-2`, `--c-text-3` (mínimo 4,5:1). Bordas: `--c-border` #E5E7EB, `--c-border-strong`; campo `--c-border-input`; botão secundário/chip `--c-border-control`.
- Status (só para status): sucesso `--c-success` #1B6E45, alerta `--c-warning` #8A4B00, erro `--c-danger` #B42318, informação `--c-info` #2456A6, cada um com `-soft` para fundo.

### 3. Tipografia
- Fonte: `--font-sans` (Plus Jakarta Sans). Valores, totais e números: classe `mono` (alinhados).
- Escala: `--fs-xs` 12, `--fs-sm` 13, `--fs-md` 14, `--fs-lg` 16, `--fs-xl` 18, `--fs-2xl` 22, `--fs-3xl` 28; título de tela `--fs-title` 20. Nada abaixo de 12 px. Campo no celular com 16 px (o iPhone dá zoom abaixo disso).
- Texto em português simples para caixa, garçom e administrador. Sem inglês, jargão ou nome de tabela/função na tela.

### 4. Espaço, cantos e sombra
- Espaço: `--sp-1..6` (4, 8, 12, 16, 24 px). Grupos com flex/grid + `gap`.
- Cantos: `--r-sm` 8 (botão, campo), `--r-md` 12 (cartão, janela), `--r-lg` 16, `--r-pill` (etiqueta, chip).
- Sombra: só `--sh-1` (leve), `--sh-2` (cartão em destaque), `--sh-3` (janela, menu suspenso). Preferir borda sutil.

### 5. Componentes e comportamento
- Botões: um único botão principal por área, à direita no rodapé da janela ou na barra; os outros são secundários. Tudo que se clica tem `--hit` (44 px); botão que fecha venda ou caixa `--hit-sale` (56 px).
- Formulário: `.field` com `<label for>` visível acima do campo; erro em `toast(...)` ou texto em `--c-danger` junto do campo.
- Lista vazia: `.empty-state` com frase curta do que fazer e botão para a ação (ex.: Cadastrar mesas).
- Feedback: toda ação de criar, editar ou excluir dá `toast(...)` (`toast(msg,'erro')` para falha); confirmação com `askConfirm(...)`, nunca `confirm()` do navegador.
- Ação que grava venda/pedido: `singleFlight`. Dado do usuário: `h()`/`jsArg()`.
- Item novo no menu: no grupo do seu módulo (`core/planos.js`); operação do dia na lateral, o resto em Gestão/Configurações.

### 6. Celular e acessibilidade
- Toda tela funciona de 360 px a 1366 px. A página nunca rola para o lado: tabela larga ganha rolagem própria ou vira cartões (`.cel-cartoes`).
- Foco visível: `outline: 2px solid var(--c-focus)` com `outline-offset: 2px`. Controles reais (`<button>`, `<a>`, `<input>` + `<label>`), nunca `onclick` em `div`.
- Antes do PR: fotografar 1366x768 e 390x844, claro e escuro, na bancada (`e2e/cap-varredura-ds.js`).

### 7. Não fazer
- `style="..."` no HTML gerado (use classe), exceto valor calculado na hora (largura de barra, posição).
- `!important` novo; cor, tamanho de letra ou raio em px solto.
- Instalar biblioteca de UI, ícones, fontes ou gráficos sem perguntar.
- Mudar `assets/css/tokens.css` sem autorização do dono.

## Não fazer sem perguntar
- Merge na `main` (publica na hora), aplicar migration em produção, deploy de Edge Function.
- Editar migration já aplicada (crie uma nova). Mexer em `downloads/`, nas chaves do Supabase ou na meta CSP.
- Renomear o workflow/job `syntax-check` (é o check exigido pela proteção da main).

## Não ler (caro e inútil)
`node_modules/`, `downloads/`, `assets/vendor/`, `assets/marca/*.png`, `graphify-out/graph.json` (use os comandos do graphify), `.claude/worktrees/`, `supabase/.temp/`, `.local-backups/`, `agente-impressao/dist/`. `docs/historico/` só quando precisar de uma decisão antiga.

## graphify
O mapa do código fica em `graphify-out/` (local, não versionado). Para perguntas sobre o código, rode antes `graphify query "<pergunta>"`; `graphify path "<A>" "<B>"` para relações e `graphify explain "<conceito>"`. Depois de mudar código: `graphify update .`.
