# Marca nova do Commandah: comanda digital, uva e lima

Data: 01/12/2026. Aprovado pelo dono no chat.

## Por quê

O símbolo atual (um "C" grosso aberto com um ponto redondo no meio) é a mesma construção da logo do Consumer, sistema de PDV concorrente; muda só a cor. Na aba do navegador, lado a lado, ficam quase iguais.

## O que o dono quer

Algo que remeta a tecnologia, mas voltado a bares, lanchonetes e clubes de associados.

## Decisões

- **Símbolo:** comanda digital — comanda de papel com o serrilhado embaixo, três linhas de pedido e um selo redondo de "confirmado" no canto. Escolhido entre 4 rascunhos (comanda, tampinha, copo com sinal, cartão de sócio).
- **Cores (paleta "Uva e lima"):** uva `#5B2A86` (fundo do símbolo), lima `#A3D139` (selo), tinta `#24123A` (check do selo e nome escrito no claro). O lima nunca é usado como texto sobre fundo claro (contraste ruim); só no selo e em detalhes.
- **Escopo: só a marca do Commandah.** A cor de cada estabelecimento (`applyBranding`, `--amber`/`--navy`, Configurações) não muda; o clube continua com as cores de hoje.
- **Nome escrito:** o mesmo desenho de "Commandah", na cor tinta no claro e branco no escuro.

## Abordagens consideradas

1. Só a marca do Commandah em uva e lima (escolhida): seguro no primeiro dia de produção do clube; não toca nas telas.
2. Marca + cor padrão de estabelecimento novo: adiada. Se o clube nunca salvou cor própria, ele usa o padrão e mudaria junto; a consulta ao banco para conferir não foi feita.
3. Sistema todo em uva e lima, clube incluído: descartada por agora (mexe em `tokens.css` e em todas as telas).

## O que muda

- `assets/marca/*.svg`: `horizontal-cor`, `horizontal-cor-escuro`, `logotipo-cor`, `logotipo-cor-escuro`, `favicon.svg`.
- `assets/marca/*.png`: favicon 16/32, apple-touch 180, ícones 192/512 e maskable 512, gerados a partir do SVG.
- `ICN.brandmark` (`assets/js/core/config.js`): passa a desenhar a comanda.
- `--c-mark` / `--c-mark-ink` (`assets/css/tokens.css`): uva e lima/tinta.
- `sw.js`: versão nova do cache, para os aparelhos pegarem o ícone novo; `node scripts/bump-version.js`.

## Fora

Cor padrão de estabelecimento novo; cores do sistema; `downloads/` e o ícone do agente de impressão (.exe); cardápio público.

## Conferência

Aba do navegador ao lado do Consumer (16 px), login claro e escuro, tela de descanso, "Commandah" pequeno no login com logo do estabelecimento, ícone do PWA. Capturas para o dono antes do PR; merge só com "pode publicar".
