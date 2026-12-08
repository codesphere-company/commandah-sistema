# Venda sem internet — Fase 1 (só o computador do caixa)

Data: 08/12/2026 · Pedido do dono (item 2 da ordem de 07/12) · Visual escolhido: **A · Faixa no topo**
(maquete: https://claude.ai/artifact/D74TjqzHfGMU81wotH4dvA).

## Objetivo

Quando a internet cai, o computador do caixa continua vendendo: Ficha, Comandas, Caixa e impressão. As vendas
ficam guardadas no computador e sobem sozinhas quando a internet volta, sem duplicar e sem perder nada, inclusive
se o navegador for recarregado ou o computador desligado no meio.

Fora da Fase 1: celular do garçom, cardápio do QR, totem, delivery (ficam parados até a internet voltar). A Fase 2
(caixa como centro da rede local para os celulares) vem depois e aproveita esta base.

## O que já existe (e evita trabalho)

- **Gravação por diferença.** `save(chave)` manda ao servidor só o que mudou desde a última leitura (`salesBase`,
  `cashMovementsMap`, `insumos`...). Quase todas as chamadas são "dispara e segue": sem internet a venda continua na
  tela e a diferença fica esperando a próxima gravação. Falta: guardar essa diferença no disco e tentar de novo sozinho.
- **Conflito entre aparelhos já resolvido.** `sales_apply` recebe a versão base e devolve conflito; o aparelho junta
  (`mergeSaleThreeWay`). Venda fechada só muda por administrador (`reason:'fechada'`).
- **Abrir sem internet.** `sw.js` guarda o aplicativo. `CopiaLocal` (cadastros, 3 dias) e `VendasCache` (vendas)
  ficam no IndexedDB.
- **Impressão local.** O agente atende `POST http://localhost:9123/print` (reserva quando a fila da nuvem falha,
  `LocalServer.cs`). No computador do caixa, a ficha pode ir direto ao agente.
- **Lição do "Modo Local" antigo:** gravava no localStorage e nunca subia (avisos.js só resgata as sobras). Aqui a
  regra é a oposta: **nada fica só no aparelho**; tudo vai para uma fila com envio automático e tela de conferência.

## Peças

### 1. Fila de envio no disco (`core/fila-envio.js`, novo)
- IndexedDB próprio (`commandah-fila`), uma entrada por estabelecimento + chave de dados (`sales`, `cashMovements`,
  `cashSession`/`cashTurnos`, `stockMovements`, `insumos`, `orderCounter`), com o estado local que ainda não subiu e a
  base lida do servidor.
- Toda `save()` que falha por rede grava a entrada; toda `save()` que dá certo apaga.
- Ao abrir o sistema: se há fila, o estado local da fila vale sobre a cópia do servidor (é mais novo), e o envio é
  tentado logo.
- Envio automático: no evento `online`, a cada 15 s enquanto houver fila, e no poll de 6 s. Ordem: caixa (abertura),
  vendas, movimentos de caixa, estoque. Usa as mesmas funções de hoje (`pushSales` etc.), então conflito e recusa
  seguem as regras atuais.
- Venda recusada pelo servidor (`venda_divergente`, `fechada`, sem permissão) não some: vai para "Precisam de
  conferência" na tela de vendas guardadas.

### 2. Abrir e recarregar sem internet
- Boot com falha de rede e sessão já aberta neste computador: abre com `CopiaLocal` + `VendasCache` + fila, em vez da
  tela de erro. Sem cópia local (primeiro uso do aparelho), continua a tela de conexão de hoje.
- **Login com PIN:** ver decisão D2.

### 3. Numeração da ficha sem internet
- Hoje o número vem do servidor (`next_order_number`). Ver decisão D1.

### 4. Impressão
- Sem internet, a ficha vai direto ao agente do próprio computador (`localhost:9123/print`), pelo mesmo texto de hoje.
- Impressora em outro computador da rede não recebe na Fase 1 (aviso na faixa: "fichas para outros computadores
  saem quando a internet voltar" ou leve até a estação).

### 5. Pagamento
- Dinheiro e "Maquininha (cobrar no chip dela)" funcionam.
- TEF e Pix integrados ficam apagados com "volta com a internet".
- Fiado/cota do sócio: confere pelo saldo da cópia local; ao subir, o servidor confere de novo e o que passar do
  limite vai para "Precisam de conferência".

### 6. Nota fiscal (NFC-e)
- O emissor (Brasil NFe) é na nuvem: **sem internet não dá para emitir**. A contingência offline legal (tpEmis 9)
  exige assinar o XML no próprio computador com o certificado, que não temos. Ver decisão D3.

### 7. Tela (visual A)
- **Faixa âmbar no topo** de todas as telas, sobre o `localModeRoot`: "Sem internet · pode continuar vendendo neste
  computador · N vendas guardadas" + botão **Ver**. Ao voltar: faixa verde "Internet de volta · enviando N vendas
  guardadas… X de N", some sozinha 5 s depois de zerar.
- Rodapé do menu: "● Sem internet" (âmbar) no lugar de "Conectado".
- **Vendas guardadas** (abre pelo Ver; molde estilo C, `ag-lista`): grupos Aguardando internet (qtd · total),
  Enviadas hoje, Precisam de conferência (com o motivo e o que fazer).
- Pagamento: botões TEF/Pix integrados apagados com o texto "volta com a internet".
- A faixa substitui o aviso atual de "sincronização parada" quando a causa é falta de internet.

## Decisões do dono (08/12/2026)

Escolhidas: **D1 faixa reservada**, **D2 quem já entrou neste computador nos últimos 3 dias**, **D3 emitir a nota quando a internet voltar** (confirmar com o contador).

- **D1. Número da ficha sem internet.** Recomendado: cada computador de caixa reserva uma faixa de números quando
  está online (ex.: 20 por vez) e usa a faixa sem internet; a ficha sai com o número normal. Precisa de uma função
  nova no banco (migration, aplicação só com "sim"). Alternativa sem banco: ficha sem internet sai com letra
  ("S-01", "S-02").
- **D2. Trocar de operador sem internet.** Recomendado na Fase 1: quem já está logado continua; trocar de PIN sem
  internet só para quem entrou neste computador nos últimos 3 dias (conferência local do PIN, com bloqueio por
  tentativas). Alternativa mais segura: sem internet ninguém novo entra.
- **D3. Nota fiscal sem internet.** Recomendado: a venda fecha com "nota pendente" e o sistema emite sozinho quando a
  internet volta (dentro do mesmo dia), imprimindo o cupom fiscal depois. Confirmar com o contador se a emissão
  posterior é aceita; a alternativa legal completa (contingência offline com certificado no computador) é um projeto
  à parte.

## Testes (bancada)
- Derrubar a rede no Playwright (`context.setOffline(true)`): vender 3 fichas (dinheiro), recarregar a página sem
  rede, conferir que as 3 continuam, voltar a rede e conferir no banco 3 vendas, sem duplicar, com a faixa verde.
- Conflito: mesma comanda mexida no caixa offline e em outro aparelho online → junta como hoje.
- Recusa do servidor → aparece em "Precisam de conferência", nunca some.
- Impressão: com rede caída, ficha vai ao agente local (servidor falso na porta 9123).
- Clube e contas sem queda: nada muda (sem faixa, sem fila).

## Ajuda e Novidades
Artigo novo "O que fazer quando a internet cai" (substitui a parte de internet de `caiu-internet`), entrada em
NOVIDADES no mesmo PR.
