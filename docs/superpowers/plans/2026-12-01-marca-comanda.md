# Marca nova (comanda digital) — plano

> Execução nativa (mudança pequena, só arquivos de marca). Spec: `docs/superpowers/specs/2026-12-01-marca-comanda-design.md`.

**Objetivo:** trocar o símbolo "C com ponto" pela comanda digital em uva `#5B2A86`, lima `#A3D139` e tinta `#24123A`, sem mexer na cor do estabelecimento.

## Restrições

- Símbolo desenhado em grade 48×48 (fundo `rect` rx 12 uva; comanda branca, traço 3; três linhas traço 2.6; selo lima r 7 em (33,33) com check tinta).
- Nome escrito: mesmo `path#logotipo`; tinta `#24123A` nos arquivos claros, `#F5F6F8` nos escuros (sem mudança).
- Lima nunca como texto sobre fundo claro.
- Nada em `downloads/`, `applyBranding`, `--amber`/`--navy`.

## Tarefa 1: SVGs

- [ ] Script no scratchpad troca o `<g id="simbolo">` de `horizontal-cor*.svg` pelo símbolo novo (escala 64/48) e o `fill` do logotipo claro para `#24123A`; `logotipo-cor.svg` idem na cor.
- [ ] `favicon.svg` = símbolo novo em viewBox 0 0 48 48.
- [ ] Conferir: abrir os 5 SVG no navegador (claro/escuro).

## Tarefa 2: código

- [ ] `ICN.brandmark(ring, dot, size)` em `assets/js/core/config.js`: mesma assinatura; desenha o símbolo novo (`ring` = fundo, `dot` = selo; padrão `var(--c-mark)` / `var(--c-mark-lima)`).
- [ ] `tokens.css`: `--c-mark:#5B2A86; --c-mark-ink:#24123A; --c-mark-lima:#A3D139` (claro e escuro).
- [ ] `sw.js`: subir a versão do cache. `node scripts/bump-version.js`.
- [ ] `node scripts/check-app.js` e `node scripts/check-load-order.js` passam.

## Tarefa 3: PNGs

- [ ] Gerar com navegador headless a partir do `favicon.svg`: 16, 32, 180, 192, 512; maskable 512 com o símbolo em 80% sobre fundo uva cheio.

## Tarefa 4: conferência e PR

- [ ] Capturas: login claro/escuro, tela de descanso, login com logo do estabelecimento ("Commandah" pequeno), aba 16 px ao lado do Consumer.
- [ ] Commit, push, PR; mostrar capturas ao dono; merge só com "pode publicar".

## Pontos de atenção

1. Aparelho com o service worker antigo continua mostrando o ícone velho até recarregar.
2. Ícone do celular (PWA já instalado) só troca quando o sistema operacional atualiza o atalho.
3. `ICN.brandmark` chamado com cores explícitas em algum lugar: conferir com grep.
