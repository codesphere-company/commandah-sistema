# Modelo da ficha por impressora (design curto)

Data: 04/12/2026. Aprovado pelo dono no chat ("A", depois "sim").
Desenhos: https://claude.ai/artifact/L1gQkmQeX6PXgWzZsrXBd5 (Opção A).

## Por quê

O dono quer personalizar a ficha de cada impressora: cozinha, churrasqueira, bar e caixa saem
diferentes. Hoje existe um só modelo (`settings.ticketConfig`) para todas. Pedidos que chegaram
junto: a observação sai pequena demais e não dá para mudar o tamanho dela. Um usuário também
reclamou que, com 10 unidades do mesmo produto, aparece o valor unitário. Ainda não se sabe
onde ele viu isso: o dono está esperando a resposta.

## Objetivos

- Tela com abas: **Padrão** + uma aba para cada impressora cadastrada (`state.impressoras`).
- Cada impressora começa **usando o Padrão**. "Personalizar esta impressora" copia o Padrão e
  daí em diante ela tem a ficha própria. "Voltar a usar o Padrão" apaga a ficha própria.
- "Copiar de" puxa a ficha de outra aba.
- A prévia mostra a aba aberta, na largura do papel da impressora (`larguraPapel`).
- Compatibilidade (fonte A, letra grande dupla, sem GS !, corte e linhas antes do corte) passa
  a ser de cada impressora. Na aba de uma impressora que usa o Padrão, continua o ajuste
  "Corte desta impressora" (é o `cortePorImpressora` de hoje).
- Opções novas (Padrão e cada impressora):
  - tamanho da observação do item: normal / um pouco maior / grande 2x;
  - tamanho da observação do pedido: normal / um pouco maior / grande 2x;
  - preço na linha: não mostrar / total da linha (R$ 80,00) / detalhado (10 × 8,00 = 80,00).
    Vale onde a ficha mostra preço (comprovante, ou estação com "Preço nas estações");
  - linha separando os produtos (liga/desliga).
- Quem usa a ficha da impressora de destino: impressão automática (`printSingleTicket`),
  comprovante do caixa (`printCaixaReceipt`), "Imprimir comanda" e o corte do cupom da NFC-e.

## Não objetivos

- Número de cópias (estava no desenho e saiu).
- Mudar a impressora no Windows (texto simples): ela segue sem tamanho e sem negrito.
- Corrigir o "valor unitário" numa tela: espera a resposta do usuário.

## Anti-objetivos

- Nenhuma ficha impressa pode mudar sozinha depois da publicação: o que está salvo vira o
  Padrão, e todas as impressoras continuam no Padrão até alguém personalizar.
- Não pode quebrar o corte que já foi acertado por impressora (Bematech em `bema`, linhas).

## Abordagens consideradas

- **A. Uma aba para cada impressora (escolhida).** É a tela de hoje com abas. É a mais parecida
  com o que já existe e a mais rápida de fazer.
- B. Modelos com nome, ligados às impressoras. É boa quando muitas impressoras saem iguais, mas
  tem um passo a mais (criar o modelo e ligar).
- C. Editor clicando na ficha. É a mais visual e a mais cara. Fica para depois, se precisar.

## Como guardar (decisão do Claude)

- `settings.ticketConfig` continua sendo o Padrão (mesmo formato de hoje, mais os campos novos:
  `tamanhoObs`, `tamanhoObsPedido`, `precoLinha`, `separarProdutos`).
- `settings.ticketConfig.porImpressora = { "<chave>": <modelo completo> }`, onde a chave é
  `chaveCorteImpressora(ip, osName)`, a mesma do corte por impressora. Sem entrada, a
  impressora usa o Padrão.
- `fichaConfig(raw)` segue normalizando um modelo. Função nova `fichaConfigDaImpressora(imp)`:
  devolve o modelo próprio normalizado, ou o Padrão.
- Valores padrão das opções novas reproduzem a ficha de hoje: obs normal e negrito,
  `precoLinha:'total'` (a linha de preço de hoje já é preço × quantidade) e separação desligada.

## Fica com o construtor

- Como passar a impressora até `buildTicketText`/`buildTicketLines`/`ticketLinesToEscPos`
  (parâmetro novo opcional; sem impressora, vale o Padrão).
- Como o corte da impressora personalizada entra em `corteDaImpressora` sem quebrar o cupom da
  NFC-e e o teste de impressão.
- Classes de CSS: reaproveitar as da tela atual (`fc-*`, `ps-*`) e as abas já usadas no sistema.
- Entrada em NOVIDADES (`sistema/novidades.js`) e `bump-version`.
