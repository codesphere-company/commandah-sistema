# Recebimentos etapa 3 — caixa manda o valor para a maquininha

Data: 03/12/2026. Faz parte do desenho aprovado `2026-12-01-cobranca-fiado-conectores-design.md` (item 5.2, Caixa).
Primeiro fornecedor: ConnectTEF (já publicado: #488, #494, #498). O garçom (5.3) fica para a etapa seguinte.

## Por quê

Pedido do dono (03/12, noite): "lançar, escolher a forma de pagamento e dar pagamento" e o valor ir sozinho para a
maquininha, sem o operador digitar na maquininha. Hoje o sistema só registra; o operador digita o valor à mão.
O Commandah será vendido: a peça precisa servir para qualquer TEF house cadastrada, não só para a ConnectTEF.

## Decisões do dono

1. **O sistema decide a forma e as parcelas** (03/12). O caixa escolhe forma, maquininha e parcelas como hoje; esses
   dados vão junto com o valor. A maquininha não pergunta de novo.
2. **Forma A** (03/12): dentro da tela de pagamento de hoje. Abaixo, em "Caminhos".
3. **Quem paga os juros do parcelado** é escolhido pelo dono **no cadastro de cada maquininha**, junto com as taxas
   (03/12). Não é escolha do caixa a cada venda.

## Objetivos

- No caixa, ao tocar em **Adicionar** numa forma de maquininha integrada, o valor vai à maquininha; a parte só entra
  na venda quando a maquininha aprova.
- Recusado: mostra o motivo, nada é lançado, o caixa tenta de novo ou escolhe outra forma.
- O pagamento gravado leva bandeira, autorização e NSU, além do retrato de taxa e prazo que já existe.
- Pagamento dividido continua funcionando (uma cobrança por parte).

## Fora (não-objetivos)

- Garçom (próxima etapa), cardápio (etapa 4), Pix com QR na tela do caixa (Pix do banco, outro fornecedor).
- Estorno pelo sistema: continua só na maquininha.
- Várias formas na mesma cobrança (`permitirMultiplasFormasPagamento` fica `false`).

## O que seria fracasso mesmo funcionando

- Dinheiro cobrado no cartão sem venda no sistema, sem ninguém ficar sabendo.
- Venda baixada como paga sem a maquininha ter aprovado.
- Cobrar duas vezes o mesmo cliente por toque duplo, rede lenta ou tela recarregada.
- Caixa travado sem saída quando a ConnectTEF cai.

## Caminhos considerados

| | Como é | Troca |
|---|---|---|
| **A (escolhido)** | Dentro da tela de pagamento: **Adicionar** numa forma de maquininha integrada manda a cobrança e espera | Mantém tudo de hoje (divisão, taxa, Conferência, cupom); o caixa espera a resposta na tela |
| B | Botão separado "Cobrar na maquininha" que cobra o restante e fecha a venda | Mais simples, mas não divide e duplica o fechamento da venda |
| C | Manda e libera o caixa; a venda baixa em segundo plano | Mais rápido no balcão, mas abre venda sem dinheiro e confunde o fechamento |

## Como funciona (comportamento)

### Quando a integração vale
Uma parte vai à maquininha quando **as três** coisas valem:
- a maquininha escolhida tem código em `pagamento_terminais`;
- o recebimento dela está **ativo** (não pausado);
- a opção **"Cobrar na maquininha pelo caixa"** está ligada em Configurações › Integrações › Recebimentos (nova, entra
  **desligada**, como manda o desenho: "tudo entra desligado").

Fora disso, o caixa funciona exatamente como hoje.

### Fluxo
1. O caixa escolhe forma (débito, crédito, Pix da maquininha, vale), maquininha, parcelas e valor, e toca em **Adicionar**.
2. A tela de pagamento troca o rodapé por um painel: "Aguardando na {maquininha} — R$ {valor} {forma} {parcelas}",
   com contador e **Cancelar**. Os outros botões da tela ficam travados enquanto espera.
3. O servidor cria a cobrança (`acao: "cobrar"`, `origem: "venda"`, `capacidade: "maquininha"`) com forma, parcelas e
   quem paga os juros; a ConnectTEF recebe `formaPagamento`, `parcelas` e `parcelamento`.
4. A tela pergunta a situação a cada 2 s (`acao: "consultar"`, que lê o banco; a ConnectTEF não tem consulta).
5. **Paga**: a parte entra em `tempPayments` como as outras, com `cobrancaId`, bandeira, NSU e autorização. Se a forma
   ou as parcelas que voltaram forem diferentes das enviadas, grava **as que voltaram** (com o retrato de taxa delas)
   e mostra um aviso ao caixa. Se o valor pago for diferente, grava o valor pago e avisa.
6. **Recusada**: mostra o motivo que veio da maquininha; nada entra.
7. **Expirada** (15 min sem resposta, regra já publicada): mostra "A maquininha não respondeu" e libera a tela.
8. Ao confirmar a venda, cada parte paga fica ligada à venda (ver "Pago sem venda").

### Cancelar
- A documentação da ConnectTEF lista "Remover operação da fila" (`/docs/smartpos-erp-web-api/api/remocao-fila`), mas a
  página não abriu. **O construtor confirma a rota na coleção Postman.** Se existir: Cancelar tira da fila e só libera
  a tela quando a ConnectTEF confirmar. Se não existir: Cancelar mostra "Cancele na maquininha" e a tela continua
  esperando a resposta (recusada/expirada).
- Situação desconhecida (rede caiu no meio): segue a regra já publicada — "Conferindo", não deixa cobrar de novo nessa
  maquininha; administrador encerra em Financeiro › Cobranças.

### Uma cobrança por maquininha
Maquininha com cobrança aberta: o servidor recusa outra e a tela diz "A {maquininha} está com uma cobrança de R$ X
aberta por {operador}".

### Pago sem venda
Risco principal: a maquininha aprova e a venda não é confirmada (tela fechada, aparelho caiu, comanda cancelada).
- A tela de pagamento **não fecha** com parte paga pela maquininha sem confirmar a venda; para sair, o caixa precisa
  remover a parte, e remover parte paga pede confirmação e manda a cobrança para **Conferir** ("Paga e tirada da venda").
- Ao confirmar a venda, a tela chama `acao: "vincular"` (nova) com os `cobrancaId` e o id da venda.
- Cobrança de origem `venda` paga e sem vínculo depois de 30 min vai para **Conferir** em Financeiro › Cobranças
  ("Paga sem venda"), com aviso no WhatsApp do administrador (o aviso de Conferir já existe).

### Fornecedor fora do ar
Erro ao criar a cobrança (ConnectTEF fora, credencial): a tela mostra o motivo e o botão **"Lançar sem integração"**,
que registra a parte como hoje (operador digita na maquininha). Fica no registro de atividades com o operador.

## Permite parcelar? (configuração do estabelecimento)

Pedido do dono (03/12): uma configuração do sistema para marcar se o estabelecimento **permite parcelamento**.
- **Ligada**: o crédito mostra as parcelas como hoje (as que a maquininha tem taxa cadastrada).
- **Desligada**: crédito **só à vista** em todo lugar (caixa, garçom, parcial da comanda); a escolha de parcelas some
  e o servidor recusa cobrança com `parcelas > 1`.
- Fica na central de configurações (Configurações › Financeiro ou Pagamentos, no lugar que o construtor achar no
  padrão da central), só administrador.
- Vale também sem integração (o caixa que digita na maquininha também não oferece parcelas).
- Padrão: **ligada** para quem já usa (nada muda até o dono desligar). Escolha do Claude.

## Cadastro de maquininhas (juros do parcelado)

Financeiro › Maquininhas ganha, no bloco Parcelado, **"Juros do parcelado"**: "Sem juros para o cliente (a casa paga)"
→ `estabelecimento`; "Com juros para o cliente (a administradora cobra)" → `administradora`. Padrão para maquininha
já cadastrada: `estabelecimento` (é o que as taxas 2x–12x cadastradas descrevem).
- Com `administradora`, a casa recebe como crédito à vista: o retrato do pagamento usa a taxa e o prazo do crédito à
  vista (escolha do Claude; confirmar com o dono ao ver a tela).

## Mudanças técnicas (para o plano)

- **Contrato** (`contrato.ts`): `PedidoCobranca` ganha `forma?: "debito"|"credito"|"pix"|"voucher"`, `parcelas?`,
  `parcelamento?: "estabelecimento"|"administradora"`. Fornecedor que não suporta ignora (o simulado aceita).
- **ConnectTEF** (`connecttef.ts`): manda `formaPagamento`, `parcelas` e `parcelamento` (só crédito com parcelas > 1).
  Erro `FORMA_PAGAMENTO_INVALIDA` vira mensagem clara. Implementar `cancelar` se a rota de fila existir.
- **Função** (`servico.ts`, `index.ts`): `cobrar` aceita e valida os campos novos; recusa maquininha com cobrança
  aberta; nova `vincular`; regra "paga sem vínculo há 30 min → Conferir" no `verificar` (cron de 1 min).
- **Banco**: migration com `vinculo` (texto, id da venda) e `vinculada_em` em `cobrancas`, a opção
  "Cobrar na maquininha pelo caixa" em `pagamento_uso` ou numa config do estabelecimento, e o que mais a regra de
  "uma por maquininha" precisar.
- **Tela** (`vendas/pagamento.js`): painel de espera, travas, Cancelar, "Lançar sem integração", aviso de forma
  diferente, bloqueio de fechar com parte paga. Campos novos no pagamento: `cobrancaId`, `bandeira`, `nsu`,
  `autorizacao`.
- **Maquininhas** (`cadastros/maquininhas.js`, `core/maquininhas.js`): campo de juros e o retrato com `administradora`.
- **Recebimentos** (`sistema/recebimentos.js`): a opção "Cobrar na maquininha pelo caixa".
- Conferência e cupom: mostram bandeira e NSU quando houver.
- NOVIDADES.

## Deixado para o construtor

- Nome exato dos campos novos e da opção; onde guardar a opção.
- Intervalo da consulta (2 s proposto) e texto das mensagens, no padrão das telas atuais.
- Testes na bancada (fn, db, e2e) com o fornecedor simulado e com a ConnectTEF falsa (`POS-HML-APROVADO`/`FALHA`).

## Ligar no clube

1. Publicar (às 03:00, com o "sim" do dono).
2. Dono confere o código da **Rede** em Recebimentos (03/12 o código estava na Stone; corrigir antes).
3. Ligar "Cobrar na maquininha pelo caixa", venda real de R$ 1,00 no crédito à vista e no débito, estorno na maquininha.
4. Depois a Stone (ativar a P2 pelo QR).
