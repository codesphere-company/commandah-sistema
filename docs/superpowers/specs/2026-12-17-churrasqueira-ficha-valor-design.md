# Churrasqueira: ficha com valor e cobrança por item no garçom

Data: 17/12/2026. Pedido do dono. Maquete escolhida: **B (Marca e cobra)**, com o local em fundo preto e letra branca
(https://claude.ai/artifact/FbBZE5sKZmkyBrR7smqooN).

## Problema

Pedido de churrasqueira chega pelo WhatsApp (no futuro, pelo cardápio digital). O administrador lança no notebook, na
conta da churrasqueira. Várias pessoas pedem juntas e cada uma pega um produto diferente. O garçom leva os produtos e a
maquininha, e cada pessoa paga o que pegou, na hora. Hoje a ficha sai sem valor e o celular do garçom só fecha a conta
inteira: não dá para cobrar cada pessoa pelo que ela pegou.

## Decisões do dono (17/12)

1. Botão **"Imprimir com valor"** na hora de lançar. As fichas de produção saem normais em cada estação, sem valor.
   Sai **uma ficha só com valor**, na impressora que o administrador escolhe.
2. A ficha com valor traz o preço de cada item e o total. **Sem 10%** no clube.
3. O garçom cobra na maquininha integrada (Pix, crédito, débito). Ele **marca o que cada pessoa paga**.
4. O pedido **só fecha com tudo pago**. O que sobrar pode ir para a conta de um sócio.
5. Nota fiscal: uma NFC-e para o pedido inteiro, com os vários pagamentos (o dono confirma com o contador).

## O que já existe (não refazer)

| Peça | Onde | Situação |
|---|---|---|
| Divisão por produto, com parcial e maquininha integrada | `vendas/dividir-conta.js` (`dcLinhas`, `dcValor`, `dcReceber`) | Só na janela de pagamento do caixa |
| Pagamento parcial (comanda continua aberta) | `operacao/cozinha.js` `registrarParcial` | Pronto |
| Cobrança na maquininha pelo celular do garçom | `operacao/garcom.js` `gcCobrarNaMaquininha` | Pronto (conta inteira) |
| Imprimir a comanda com valores, escolhendo a impressora | `vendas/comandas.js` `imprimirComandaCompleta` | Pronto (comanda inteira, formato comprovante) |
| Parciais viram formas de pagamento no fechamento (1 NFC-e) | `vendas/pagamento.js` (OP-13) | Pronto |
| Transferir itens para outra comanda | `vendas/localizar-produto.js` `openComandaItemTransfer` | Só no computador |
| Taxa de serviço liga/desliga | `serviceChargeAmount` / Configurações | Pronto (desligada no clube) |
| Integração TEF | ConnectTEF: L400 Rede e P2 Stone | Pronto |

## O que muda

### 1. Imprimir com valor (computador do administrador)

- No **Novo pedido** da comanda, ao lado das opções de ficha, entra a chave **"Imprimir com valor"** (desligada a cada
  pedido novo). Ligada: depois das fichas das estações, abre a escolha da impressora (a mesma lista de
  `imprimirComandaCompleta`, marcada na última usada neste aparelho) e sai **uma** ficha com valor.
- A pergunta "Imprimir as fichas?" do administrador continua valendo para as fichas de produção. Se ele responder "Não
  imprimir", a ficha com valor sai mesmo assim (foi pedida de propósito).
- Na comanda, o botão **Imprimir** já existente passa a usar o mesmo modelo de ficha (reimpressão).

**Modelo da ficha (maquete B):**

```
 ███ CHURRASQUEIRA 3 ███        <- local em fundo preto, letra branca (como a mesa da ficha da estação)
PEDIDO #3301          17/12 19:42
════════════════════════════════
QTD ITEM              UN.  TOTAL
3 CERVEJA 600       14,00  42,00
1 COCA LATA          6,00   6,00
...
--------------------------------
TOTAL                R$ 120,00
8 ITENS
--------------------------------
     NÃO É DOCUMENTO FISCAL
```

- Lista os itens **ainda não pagos** da comanda (o pedido que acabou de ser lançado e o que sobrou de antes). Se já
  houver parcial, mostra "Já pago" e "Falta".
- Sem local, o topo mostra o nome do cliente ou a cota, como hoje.
- Serviço só aparece se estiver ligado no estabelecimento.

### 2. Cobrar por item (celular do garçom)

- Na comanda aberta no app do garçom, ao lado de **Fechar conta**, entra **"Cobrar por item"**.
- Tela da maquete B: título "O que esta pessoa paga?", barra "Pago X de Y" e "Falta Z", e uma linha por **unidade**
  (3 cervejas = 3 linhas), com caixa de marcar de 44 px no mínimo. Item por peso é uma linha só. O que já foi pago sai
  da lista e aparece em "Já pago: ..." no fim.
- Rodapé: **"Cobrar N itens · R$ X"** (56 px), **Marcar todos** e **Pendurar no sócio**.
- Cobrar: escolhe a forma (Pix, crédito, débito; sem dinheiro e sem fiado, como hoje no garçom) e manda para a
  maquininha ligada ao garçom. Aprovado: lança o parcial com os itens (`itens:[{key, qty, name}]`), do mesmo jeito que a
  divisão do caixa, e volta para a lista.
- Antes de cobrar, confere a comanda no servidor (item pago em outro aparelho não é cobrado de novo), como
  `dcReceber` já faz.
- Zerou: "Tudo pago" e a comanda fecha sozinha pelo fluxo atual (`gcGoCloseComanda` com total zero), emitindo a
  NFC-e com todos os pagamentos.
- Sair com coisa em aberto: a comanda continua aberta, com o "Falta" no topo.

### 3. Pendurar no sócio (celular do garçom)

- "Pendurar no sócio" abre a busca de sócio (nome ou cota). Os itens não pagos **passam para a comanda do sócio** (abre
  uma comanda para ele se não tiver), com a mesma regra de `openComandaItemTransfer`. A comanda da churrasqueira fica
  zerada e fecha.
- Só aparece para o administrador e para o colaborador marcado em Colaboradores com **"Pode pendurar na conta do
  sócio"** (nova marcação, desligada). Sócio bloqueado não aparece na busca.

### 4. Código: uma divisão só

Separar de `dividir-conta.js` o miolo que não depende de tela (linhas por unidade, valor da parte, conferência,
cobrança TEF + `registrarParcial` + vínculo da cobrança) numa função usada pela janela do caixa e pela tela do garçom.
A janela do caixa não muda para quem usa.

## Ajuda e Novidades

- Artigo novo em `ajuda/artigos.js`: "Pedido de churrasqueira: ficha com valor e cobrança por item" (lançar com
  [[Comandas › Novo pedido]], ligar "Imprimir com valor"; no celular, Cobrar por item; Pendurar no sócio).
- Entrada em NOVIDADES.

## A confirmar

- Contador: uma NFC-e com vários pagamentos para o pedido inteiro está certo? E quando alguém pede CPF na nota?
- O garçom precisa do caixa aberto para lançar parcial (`registrarParcial` usa `state.cashSession`). Conferir no plano
  se o celular do garçom já tem o caixa que vale (`caixaQueVale`), como na cobrança da conta inteira.
- Stone P2 está no ConnectTEF, mas só a Rede foi testada no clube.

## Fora deste trabalho

- Pedido vindo do cardápio digital com "Imprimir com valor" automático (fica para quando o cardápio da churrasqueira
  entrar).
- Divisão em partes iguais no garçom.
