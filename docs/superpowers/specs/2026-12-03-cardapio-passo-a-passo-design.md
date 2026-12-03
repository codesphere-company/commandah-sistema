# Cardápio digital em passo a passo — desenho

03/12/2026. Aprovado em conversa pelo dono (telas: rascunho `passo-a-passo.html` no visual companion, "está perfeito, pode seguir dessa forma").

## Por quê

Hoje o QR da mesa abre o cardápio solto: boas-vindas, categorias, sacola, e só no fim a cota. O dono quer que o cliente seja guiado, passo a passo, do QR até o pagamento, como num app de pedido: primeiro confirma onde está e quem é, depois escolhe, depois paga. Sócio devendo não pede: vê o que deve e acerta.

## Objetivos

1. Passo 1 — confirmar a mesa. Logo do estabelecimento, número da mesa grande, "Você está na mesa X?" com Sim / Não. Não abre a câmera na própria página para ler o QR certo.
2. Passo 2 — "Você é sócio?". Sim: digita a cota (e o código do WhatsApp, que já existe). Não: digita o nome. Botão "Próximo passo".
3. Passo 3 — cardápio como o app do garçom: categorias, depois lista com foto à esquerda, nome e descrição à direita, **preço embaixo da descrição** (opção A, escolhida). Tocar no item soma 1 na sacola; tocar de novo soma mais 1. Produto com opções/tamanhos abre a escolha; bebida pergunta quantos copos. Barra "Ir para pagamento" embaixo.
4. Passo 4 — pagamento. Sócio: "Marcar na cota", Pix, Débito, Crédito. Visitante: sem "Marcar na cota".
5. Passo 5 — sócio com conta em aberto não chega ao cardápio: vê a(s) comanda(s) em aberto no formato da comanda impressa, as formas de pagamento e o botão Pagar.
6. **Impressão e lançamento seguem a mesma regra do app do garçom** (pedido do dono, 03/12): mesma divisão por estação, mesma escolha de impressora, mesma ficha (copos, observação do pedido, levar junto), mesma regra de colaborador sem impressão.

## Não objetivos

- Pagamento online de verdade. Pix, débito e crédito pelo celular dependem do Itaú/Stone (ver `docs/superpowers/specs/2026-12-01-cobranca-fiado-conectores-design.md`). Até lá aparecem marcados **"em breve"** e a tela diz: "Pagamento pelo celular chega em breve. Chame o garçom." (decisão do dono, 03/12).
- Mudar banco de dados. Nenhuma migration.
- Mudar o app do garçom, a cozinha ou o KDS.
- Pedido por quilo pelo celular (continua "Peça ao garçom").

## Anti-objetivos (seria falha mesmo funcionando)

- Pedido de visitante, ou de sócio devendo, chegando à cozinha sem pagamento.
- Alguém pedindo na cota de outro só por saber o número (o código do WhatsApp continua obrigatório).
- Mostrar o consumo de um sócio antes de ele provar que é dono da cota.
- Ficha do cardápio saindo diferente da ficha do garçom (outra impressora, sem copos, observação em lugar diferente).

## Abordagens consideradas

| | Como | Troca |
|---|---|---|
| **A — refazer as telas do cardápio atual (escolhida)** | Reescrever o fluxo de `publico/cardapio.js` (+ `cardapio.css`), acrescentar uma ação na função `cardapio` e alinhar o processador `operacao/cardapio-pedidos.js` ao garçom. | Reaproveita QR, endereço, código WhatsApp, bloqueio por dívida, conferência de preço e aviso na hora. Um PR. |
| B — página nova separada | Outro endereço e outro JS. | Duplicaria pedido, código e bloqueio; dois cardápios para manter. Descartada. |
| C — dentro do app do garçom | Abrir o app com um "modo cliente". | Carrega o sistema inteiro no celular do cliente e exige login. Descartada. |

O dono deixou o "como" comigo; A é o único caminho sensato.

## Desenho

### Fluxo (cliente)

```
QR → [1] Mesa X? ──Não──→ [1b] câmera lê o QR → [1]
          │Sim
          ▼
     [2] Sócio? ──Não──→ nome ──→ [3] cardápio → [4] pagamento (só "em breve") 
          │Sim
          ▼
     cota → código WhatsApp → (dependentes? "Quem está pedindo?")
          │
          ├─ conta em aberto → [5] acertar a conta ("em breve", chame o garçom)
          ▼
     [3] cardápio → [4] pagamento: Marcar na cota → envia → acompanhar
```

O voltar do celular volta um passo (o `history` que já existe). Sessão de sócio (4 h) e sacola continuam guardadas como hoje: quem reabre o QR com sessão válida na mesma mesa pula o passo 2.

### Passo 1 — mesa

- Tela: logo (`fotoUrl('logo')` ou letra), nome do estabelecimento, "MESA" pequeno e o número grande (texto do local, ex. "Mesa 12" → "12"; se o nome não terminar em número, mostra o nome inteiro), pergunta e Sim / Não.
- QR sem mesa (balcão/QR geral): pula o passo 1.
- Não → tela 1b com câmera:
  - `BarcodeDetector` quando o navegador tem (Chrome/Android); senão um leitor JS pequeno copiado para `publico/` (ex. jsQR, ~130 KB, servido pelo próprio site por causa da CSP `script-src 'self'`; carregado só quando a câmera abre).
  - Lido um endereço do próprio cardápio (`/cardapio?c=…&m=…`) do mesmo estabelecimento: troca a mesa e volta ao passo 1. Outro endereço: "Este QR não é de uma mesa daqui."
  - Câmera negada ou sem câmera: "Use a câmera do celular para ler o QR da mesa."
  - Precisa liberar a câmera na CSP/Permissions (`getUserMedia` só em https; conferir cabeçalho `Permissions-Policy` do site).

### Passo 2 — quem é

- "Você é sócio?" Sim / Não (botões que ficam marcados).
- Sim: campo "Número da cota" → Próximo passo → `acao:'codigo'` (já existe) → tela do código → `acao:'confirmar'` (já existe). Dependentes que podem pedir: tela "Quem está pedindo?" (já existe, `telaQuem`), antes do cardápio.
- Não: campo "Seu nome" (obrigatório, até 60 letras; guardado só no aparelho) → Próximo passo.
- Estabelecimento sem pedido pelo celular ligado (`dados.pedir` falso): pula direto ao cardápio só para olhar, como hoje.

### Passo 5 — conta em aberto (antes do cardápio)

- A resposta de `confirmar` passa a trazer `bloqueado:true` quando `motivoDoSocio` acusa fiado. Hoje vira só erro; agora a página vai para a tela 5.
- Ação nova na função `cardapio`: `acao:'em_aberto'` com a sessão do sócio. Devolve as comandas em aberto do fiado: para cada lançamento `member_debt_entries` tipo `debt` não estornado e ainda não quitado, a venda (`sales` por `sale_id`) com número, local, data, itens (quantidade, nome, total da linha), subtotal, serviço e valor em aberto; mais o total geral. Mesma conta que a Conta Corrente usa ("Ver comanda", #457) — o construtor deve reusar a regra de quitação dela em vez de inventar outra.
- Só responde com sessão válida (código do WhatsApp conferido). Nada de custo, CPF ou telefone.
- Tela: aviso vermelho "Há uma conta em aberto. Acerte para pedir de novo.", comanda(s) em papel (uma embaixo da outra), Pix / Débito-Crédito "em breve", aviso "Chame o garçom para acertar", botão "Pagar R$ X" desligado.
- Quando o caixa der baixa, o sócio reabre o QR (ou toca "Já acertei") e entra normalmente.

### Passo 3 — cardápio

- Categorias em grade com foto (como hoje e como o garçom), busca no topo, barra fixa "N itens · Ir para pagamento · R$ X" quando a sacola tem item.
- Lista: foto 74 px à esquerda; à direita nome, descrição (até 3 linhas) e, **embaixo**, preço à esquerda e quantidade à direita (bolinha verde com o número; "+" quando zero).
- Toque no card: sem opções, sem tamanhos e sem copos → soma 1. Com tamanhos/opções e/ou bebida → abre a folha de baixo: tamanho, grupos (mínimo/máximo/incluídos, já existe em `telaEscolha`) e "Quantos copos?" com − / + (começa em 1). "Adicionar · R$ X". Cada toque seguinte abre a folha de novo (opções podem mudar).
- Copos: mesma regra do garçom (`productAsksCopos`: `askCopos` 'sim' / 'nao' / 'auto' = bebida pela estação Bar, categoria ou nome). `montarCardapio` passa a mandar `copos:true` no produto público. Para não duplicar `productIsDrink`, levar a regra para um lugar só usado pelos dois (ou copiar com teste igual nos dois lados).
- A sacola (tela de revisão antes do pagamento) mantém o que já tem: mudar quantidade, tirar, observação do pedido e, se houver bebida e comida, "Trazer a bebida junto com a comida" (mesma regra do `levarJuntoBox` do garçom).
- Cozinha fechada / produto por quilo: como hoje.

### Passo 4 — pagamento

- Resumo: itens, serviço (se o estabelecimento cobra) e total.
- Sócio: "Marcar na cota NNNN" (marcado) + Pix, Débito, Crédito "em breve" (desligados). "Enviar pedido" → `acao:'pedir'` como hoje → tela de acompanhar (já existe).
- Visitante: só Pix, Débito, Crédito "em breve", aviso "Pagamento pelo celular chega em breve. Por enquanto, chame o garçom e mostre esta tela." e "Enviar pedido" desligado. Nada é gravado no servidor.
- "Retirar no balcão" (decisão de 26/11) continua como opção pequena nesta tela.

### Lançamento e impressão iguais ao garçom

Hoje o processador do cardápio (`cardapioProcessarPedido`) difere do garçom: não manda copos, põe a observação dentro da anotação do primeiro item (o garçom usa `applyObsPedido`), não tem levar junto e escolhe impressora sempre com origem fixa `'app'`.

Regra nova: **extrair do `gcConfirmOrder` uma função comum** (ex. `enviarPedidoComanda(sale, items, { who, cota, local, obsPedido, levarJunto, origem, doCardapio })`) que faz, na ordem: `applyLevarJunto` → `applyObsPedido` → `sendItemsToKitchen` → marcar enviados → `commitSaleChange` → agrupar por `estacao` → `resolvePrinterFor(estacao, origem)` → `printNovoPedidoTickets`. O garçom e o cardápio chamam a mesma função. Diferenças que ficam:
- Origem da impressora: `'app'` (mesma do garçom no celular) — o pedido do cardápio sai nas mesmas impressoras que o pedido do garçom no app.
- `doCardapio:true` continua: o aparelho que processa imprime mesmo se o colaborador dele for "sem impressão" (#461), porque o pedido não é dele.
- `cartAddLine(cart, prod, choice, qtd, copos)` recebe os copos vindos do celular.

Pedido: o item no celular e no servidor ganha `copos` (inteiro 0–20, só aceito em produto que pergunta copos) e `levarJunto` (booleano). `conferirItens` valida. Como o formato muda, subir `requer` para 3 e `CARDAPIO_PROCESSADOR_VERSAO` para 3: aparelho com versão velha não pega pedido novo (mecanismo de #382).

### Arquivos

- `publico/cardapio.js`, `publico/cardapio.css`, `cardapio.html` (versão `?v=`), `publico/` + leitor de QR.
- `supabase/functions/cardapio/index.ts` (ação `em_aberto`, `bloqueado` no confirmar, `requer:3`), `montar.ts` (`copos`), `pedido.ts` (`copos`, `levarJunto` em `conferirItens`) + testes.
- `assets/js/operacao/garcom.js` (extrair função comum), `assets/js/operacao/cardapio-pedidos.js` (usar a função, versão 3).
- `sw.js` só se a lista de arquivos ignorados precisar do leitor novo.
- `assets/js/sistema/novidades.js`: entrada nova.

### Testes

- Função: `conferirItens` com copos/levarJunto válidos e inválidos; `em_aberto` sem sessão (recusa), com sessão (só as vendas do sócio), cota sem dívida (lista vazia).
- Garçom: pedido com bebida (copos), obs e levar junto imprime igual antes da extração (mesmas fichas, mesmas impressoras).
- Cardápio no celular (Android e iPhone): mesa Sim/Não/câmera, sócio com código, dependente, visitante, sócio devendo, item simples (toque soma), item com opções, bebida com copos, sacola, pagamento.
- Ficha do cardápio vs ficha do garçom com o mesmo pedido: iguais (exceto quem lançou).

### Publicação

Um PR, sem migration. Função `cardapio` redeployada e site publicado juntos, às 03:00 ou com "sim" do dono. Aparelhos de caixa precisam recarregar (o `aparelhoParado` cuida); enquanto não recarregam, pedidos novos ficam esperando (requer 3) — por isso publicar fora do movimento.

## Calls do Claude (conferir)

1. Visitante monta a sacola mas nada vai à cozinha até haver pagamento online.
2. Tela da dívida vem logo após o código do WhatsApp, antes do cardápio.
3. Leitor de QR: nativo quando existe, senão jsQR copiado para o site.
4. Copos começam em 1 na folha de escolha.
5. "Quem está pedindo?" (dependentes) e "Retirar no balcão" continuam.
6. Sessão válida na mesma mesa pula o passo 2.
7. "Levar junto" e observação do pedido iguais ao garçom.

## Fica para o construtor

Textos finais, animação entre passos, tamanho exato das fotos, onde a regra de copos fica compartilhada, nome da função comum.
