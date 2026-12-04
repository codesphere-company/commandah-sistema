# Auditoria de design system — rodada 2 (04/12/2026): telas do usuário final

Rodada 1 (03/12): #484 (acessibilidade), #490 (letras e cantos na escala), #491 (cardápio com a cor da marca).

## Escopo

Telas que o cliente do estabelecimento usa, com foco no celular:

- Cardápio digital (`cardapio.html`, `publico/cardapio.css|js`): mesa, quem é, categorias, produtos, folha de opções, sacola, pagamento.
- Link de pagamento (`pagar.html`, `publico/pagar.css|js`).
- App do garçom (`assets/js/operacao/garcom.js`): início, categorias, produtos, revisar, comanda, avulso.
- Totem, Monitor de Pedidos e Painel de Senhas (`totem.js`, `monitor-pedidos.js`, `painel-senhas.js`).

## Como foi medido

Bancada local (`auditoria-2026-11-03`), script novo `e2e/t-ds2-usuario-final.js`. Ele abre cada tela em 390x844
(celular, toque) e em 1366x768, no claro e no escuro, e mede na tela renderizada:

- largura maior que a tela (rolagem lateral);
- alvo de toque menor que 44 px (só no celular);
- campo com letra menor que 16 px (o iPhone dá zoom ao tocar);
- contraste de texto abaixo do AA;
- controle sem nome para leitor de tela.

O pagar.html também foi medido em 360x740. Capturas e `relatorio.json` ficam em `out-ds2/antes`, `out-ds2/antes-pagar`
e `out-ds2/depois-*`.

## Achados

### Alta

1. **Cardápio: a busca e a observação do pedido davam zoom no iPhone.** Os dois campos herdavam 15 px do `body`.
   Medido: `.busca` 15 px (categorias), `#obs` 15 px (sacola), no claro e no escuro. Corrigido no lote 1 (16 px).
2. **Cardápio: alvos de toque pequenos no fluxo de pedido.** "‹ Voltar" com 64x39 em todas as telas internas, "×" da
   folha com 34x34, "−" e "+" dos copos e da sacola com 36x36. "Mandar outro código" e os botões de tamanho também
   ficavam abaixo de 44 px (lidos no CSS, fora do caminho medido). Corrigido no lote 1 (44 px).

### Média

3. **Cardápio e pagar.html usavam `100vh`.** No iPhone, 100vh conta a área sob a barra do Safari: a pergunta
   "Você está na mesa?" (`.passo-mesa`, centralizada em `calc(100vh - 40px)`) fica abaixo do meio do que se vê, e a página
   rola sem ter o que mostrar. A folha de opções (`max-height:86vh`) pode passar da área visível. Corrigido no lote 1:
   `dvh`, com o `vh` antes como reserva. O Chrome da bancada não tem a barra do Safari, então não dá para mostrar a
   diferença na captura; a medição continua igual no Chrome, como esperado.
4. **Totem em tela estreita (390 px): o botão "Cancelar" saía cortado à direita.** O título e os dois botões ficam numa
   linha `flex` sem quebra, com estilo escrito no JS. Captura: `out-ds2/antes/totem-cel-claro.png`. Lote 2.
5. **Totem: os campos de nome e observação sem `autocomplete="off"`.** Num totem compartilhado, o navegador sugere
   nomes digitados por clientes anteriores. Lote 2.

### Baixa

6. **Cardápio: observação do pedido sem nome para leitor de tela** (só placeholder). Lote 1: `aria-label`.
7. **Campos de busca sem `enterkeyhint`** (cardápio e início do garçom): o teclado mostra "Enter" em vez de "Buscar".
   Lote 1 (cardápio) e lote 2 (garçom).
8. **Totem: fotos dos produtos sem `width`/`height` nem `decoding="async"`** (são data URL guardadas no banco). Lote 2.

### Sem problema medido

- **pagar.html:** sem rolagem lateral em 360 e 390 px, botão de copiar com 52 px, contraste AA no claro e no escuro.
- **App do garçom:** sem alvo < 44 px, sem campo < 16 px, sem rolagem lateral, nas 6 telas, claro e escuro.
  Os avisos de contraste do script no garçom e nos botões primários do escuro são falso positivo. O medidor não lê a cor
  de fundo de botão com transição/gradiente e compara com o fundo da página. As capturas mostram texto legível.
- **Monitor de Pedidos e Painel de Senhas:** foram feitos para TV. Em 390 px cabem sem rolagem lateral. O aviso
  `.selo-obra` é do menu lateral escondido (falso positivo).
- **Safe-area do iPhone:** o cardápio e o pagar.html usam `viewport-fit=cover` e já somam `env(safe-area-inset-*)` no topo,
  no rodapé e nas laterais. O `index.html` (garçom, totem) não usa `viewport-fit=cover`, então o iPhone já deixa a margem
  sozinho.
- **Inputs:** cota e código com `inputmode="numeric"`, código com `autocomplete="one-time-code"`, nome com
  `autocomplete="given-name"`, troco do garçom com `type="number" inputmode="decimal"`.
- **Imagens do cardápio:** `loading="lazy"`, `decoding="async"` e tamanho fixo.

## Fica como proposta (não mexido)

- **Os `!important` do garçom em `componentes.css` (linhas 133–157, cerca de 40).** Estão ali para vencer as regras
  antigas de `estrutura.css` (`.gc-tile`, `.gc-cat-tile`, `.gc-prod-tile`). Tirar exige juntar as duas fontes da regra
  e conferir as 6 telas nos dois temas. Proposta para um lote só disso, no padrão dos lotes 12–14 da Central.
- **Estilos escritos no JS do totem e do painel de senhas** (20 e 2 `style="..."`). O lote 2 só tira o que causava
  o corte. Passar o resto para classes com tokens fica para quando o totem for redesenhado.
- **`viewport-fit=cover` no `index.html`** (para o garçom usar a tela inteira do iPhone). Precisaria de padding com
  `env(safe-area-inset-*)` na barra e no rodapé do garçom e mexe no app todo. Sem ganho claro hoje.
- **Cores próprias do cardápio e do pagar.html** (`--bg`, `--brand` etc.) repetem os tokens do sistema em vez de
  carregar `assets/css/tokens.css`. É de propósito: as páginas públicas não carregam o app. Manter os dois em sincronia
  à mão.
- **Barra de status do app (rodapé "Usuário… Conexão… Caixa: Fech…")** corta em 390 px. É da casca do sistema (tela do
  operador), fora do escopo desta rodada.

## Lotes

- Lote 1: cardápio digital e pagar.html no celular (achados 1, 2, 3, 6 e 7 do cardápio).
- Lote 2: totem em tela estreita e busca do garçom (achados 4, 5, 7 do garçom e 8).
