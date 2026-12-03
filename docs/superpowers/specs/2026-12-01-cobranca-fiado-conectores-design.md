# Recebimentos integrados (fiado, caixa, garçom e cardápio), sem depender do fornecedor

Data: 01/12/2026; revisado em 02/12/2026. **Aprovado pelo dono em 03/12/2026** (caminho B). Etapa 1 em construção (plano
`docs/superpowers/plans/2026-12-03-recebimentos-etapa1.md`). TEF que roda no PC do caixa (DLL pelo agente) fica fora (dono, 03/12).

Pedidos do dono:
- 01/12: "quando eu fecho o fiado, ele tem que mandar para o cara pagar, e eu conseguir identificar esse pagamento seja
  por Pix, débito ou crédito automático e desbloqueie". Configurável por estabelecimento, "todas as máquinas e bancos".
- 02/12: pagar na maquininha direto pelo app do garçom e pelo caixa, confirmar os Pix e desbloquear as contas; pagar no
  cardápio digital; e deixar o desenho pronto qualquer que seja a solução escolhida.

## 1. Objetivo

1. **Fiado**: cobrar o cliente por um link (WhatsApp); pago, o extrato e o bloqueio se acertam sozinhos.
2. **Caixa e garçom**: "Cobrar na maquininha" manda o valor; o retorno registra o pagamento, sem digitar.
3. **Pix no caixa e no garçom**: QR com o valor exato na tela, confirmado sozinho.
4. **Cardápio digital**: pedir e pagar (Pix ou cartão), para sócio e visitante. Só pedido pago vai para a cozinha.

**Sucesso (proposta):** nenhum valor digitado duas vezes; nenhum Pix conferido no extrato; trocar de fornecedor sem
mexer nas telas.

Fora do escopo: boleto, cartão recorrente, divisão entre contas (split), Pix direto na chave sem o QR (não dá para saber
com segurança de quem é).

**O que não pode acontecer:** cobrar duas vezes; dar por pago sem confirmação do fornecedor; perder uma venda paga;
número de cartão passar pelo Commandah; fornecedor fora do ar parar a venda (a forma manual de hoje continua).

## 2. Abordagens consideradas

| | Prós | Contras |
|---|---|---|
| A. Integrar direto o primeiro fornecedor | menos código no começo | cada troca refaz telas e regras; depende da escolha |
| **B. Conector com contrato único (proposta)** | telas, regras e testes prontos antes da escolha; vários fornecedores juntos | um pouco mais de desenho no começo |
| C. Contratar um agregador que já fala com todos | menos integrações | mais um intermediário e custo; nenhum avaliado cobre tudo |

O dono pediu o desenho independente do fornecedor em 02/12 e aprovou a B em 03/12 ("precisamos conseguir cadastrar a que nos
interessar mais": o software será vendido a outros estabelecimentos).

## 3. Conector

Cada estabelecimento cadastra os seus em **Configurações › Integrações › Recebimentos** e escolhe qual atende cada uso.

| Capacidade | Uso | Candidatos (nenhum contratado) |
|---|---|---|
| `pix` | QR com valor exato | API Pix do Itaú, Itaú Checkout, Mercado Pago, Asaas |
| `link_cartao` | página do fornecedor (crédito; débito quando aceito) | Itaú Checkout, Pagar.me, Mercado Pago, Asaas |
| `maquininha` | valor enviado ao terminal | Stone Connect, Laranjinha Smart com TEF, Mercado Pago Point, outro TEF |

Um fornecedor pode ter mais de uma capacidade. O estabelecimento pode misturar (ex.: um na maquininha e outro no Pix).

**Contrato** que todo conector cumpre (no servidor):
- `criar(cobrança)`: devolve a referência do fornecedor e o que mostrar (QR, link ou "enviado ao terminal");
- `consultar(referência)`: situação atual;
- `cancelar(referência)`: cancelado, ou "não dá mais" (já pago ou já no terminal);
- `devolver(referência, valor)`: quando o fornecedor permitir;
- `ler_aviso(requisição)`: confere a autenticidade e devolve a referência; a situação vem sempre de `consultar`;
- `testar()`: credenciais válidas ou o motivo.

Situações comuns: `criada`, `aguardando`, `paga`, `recusada`, `cancelada`, `expirada`, `devolvida`, `desconhecida`.
Cada fornecedor traduz as suas para estas. Capacidade que falta (ex.: devolver) some da tela.

**Fornecedor simulado**: cumpre o contrato e só existe na bancada de teste. Permite construir e testar tudo, inclusive
recusa, demora, aviso repetido e queda, **antes** de escolher o fornecedor real. Nunca aparece em produção.

**Segredos**: ficam no servidor, cifrados (Supabase Vault), por estabelecimento; não voltam ao navegador nem aos
registros. A tela mostra "configurado em dd/mm" e permite trocar. Teste e produção são separados.

## 4. Regras comuns

1. **Uma cobrança, um pagamento.** A chave de idempotência nasce antes do envio; repetir o envio usa a mesma chave.
2. **Pago só com confirmação do fornecedor** (consulta, ou aviso conferido por consulta). Nunca pela tela de retorno.
3. **Baixa única**: uma função do banco, numa transação, trava a cobrança, confere valor e estabelecimento e lança uma
   vez só. Aviso repetido não faz nada. Valor diferente não baixa: vai para "Conferir".
4. **Três caminhos de confirmação**: aviso do fornecedor; consulta com a tela aberta; verificação no servidor para as
   pendentes. Sem aviso, os outros dois bastam.
5. **Situação desconhecida** (a rede caiu no meio): a tela mostra "Conferindo" e **não deixa cobrar de novo** até
   consultar. Só administrador encerra à mão, com registro de quem e por quê.
6. **Cancelar**: se o fornecedor diz que já está no terminal ou paga, a cobrança segue até a situação final.
7. **Pagou depois de expirar ou cancelar**: nunca some; vai para "Conferir", para devolver ou aproveitar.
8. **Devolução ou contestação**: registra, reabre o valor (fiado) ou marca a venda, e avisa o administrador.
9. **Fornecedor fora do ar**: aviso claro e o caminho manual de hoje (digitar na maquininha e confirmar).
10. **Registro de atividades** em criar, pagar, cancelar, devolver e encerrar à mão.

## 5. Fluxos

### 5.1 Fiado
- **Financeiro › Conta Corrente**: **Cobrar** no cliente; **Cobrar todos com saldo**, confirmando a lista e o total.
- WhatsApp do estabelecimento: "Olá, {nome}. Seu saldo no {clube} é R$ {valor}. Pague aqui: {link}. Vale até {data}."
  Sem WhatsApp, o link aparece para copiar.
- Página pública (token aleatório): nome, valor, **Pix primeiro**; cartão, se ligado, na página do fornecedor.
- Pago: lança em `member_debt_entries` (tipo `payment`), o saldo recalcula e o bloqueio segue a regra atual
  (`memberBlockedByDebt`). WhatsApp "Recebemos R$ {valor}. Obrigado!".
- Uma cobrança aberta por cliente; cobrar de novo cancela a anterior **antes** de criar outra. Pagou no caixa com
  cobrança aberta: ela é cancelada; se já estava paga, vai para "Conferir".
- Gastou mais depois do link: o pagamento quita o valor do link e o resto segue devido.

### 5.2 Caixa
- Na tela de pagamento, com conector de maquininha ativo: forma, maquininha, **Cobrar na maquininha**. A tela mostra
  "Aguardando na {maquininha}" com Cancelar. Aprovado: entra como pagamento, com bandeira, parcelas, NSU e autorização
  quando o fornecedor mandar. Recusado: mostra o motivo e nada é lançado.
- Pix: QR na tela, com contador.
- Pagamento dividido: uma cobrança por parte. Cancelar venda com parte paga exige devolver ou aproveitar antes.
- Taxa e prazo continuam os do cadastro de **Maquininhas**, que ganha o vínculo com o conector e o terminal.

### 5.3 Garçom
- O mesmo, no celular, escolhendo a maquininha (proposta: a última usada por ele já vem marcada).
- Um terminal atende uma cobrança por vez; ocupado, a tela avisa com quem está.
- O garçom pode sair da tela: a cobrança segue e a comanda mostra "aguardando".
- A forma manual continua disponível.

### 5.4 Cardápio digital
- **Pagar agora** (Pix com validade de 5 minutos, já decidida, ou cartão na página do fornecedor) ou, para o sócio,
  marcar na cota como hoje.
- Antes de cobrar, o servidor confere preço, item em falta e caixa aberto. O pedido fica `aguardando_pagamento`.
- Pago: entra na fila que o Caixa já usa. **Muda o que existe hoje:** a fila só aceita pedido de até 3 minutos e exige
  sócio (`member_id` obrigatório em `cardapio_pedidos`). O prazo passa a contar do pagamento e o visitante entra sem sócio.
- **Pedido pago não expira sozinho**: sem caixa para pegar, alerta no Caixa e mensagem ao cliente; dá para devolver.
- Item acabou depois de pago: o Caixa troca ou devolve (parcial, se o fornecedor permitir), com aviso ao cliente.
- A venda é fechada com esse pagamento e gera NFC-e pela regra atual.

### 5.5 Conferência e fechamento
- Recebido por conector não passa pela gaveta: fica fora do dinheiro esperado e aparece separado no fechamento.
- **Financeiro › Cobranças**: período, situação, forma, origem (fiado, caixa, garçom, cardápio), total e fila "Conferir".

## 6. Dados e servidor

- `pagamento_conectores`: estabelecimento, fornecedor, capacidades, apelido, ambiente, situação, dados públicos,
  referência dos segredos.
- `pagamento_terminais`: maquininha cadastrada, conector e código do terminal.
- `cobrancas`: estabelecimento, origem (`fiado`, `venda`, `cardapio`) e id da origem, valor, capacidade, conector,
  terminal, situação, chave de idempotência (única), referência do fornecedor (única por conector), token público,
  expira_em, pago_em, dados da autorização (sem número de cartão), criada_por.
- `cobranca_eventos`: o que aconteceu e quando (aviso, consulta, mudança), sem segredos.
- RLS por estabelecimento. Só o servidor grava; quem recebe lê o que precisa; a página pública vê só a própria cobrança,
  pelo token, com limite de chamadas.
- Edge Function `cobranca`: criar, consultar, cancelar, devolver e avisos por fornecedor. A verificação das pendentes roda
  agendada no banco.
- Aviso com mTLS (API Pix dos bancos): a Edge Function não faz mTLS de entrada. Começa por consulta; se valer a pena, um
  proxy na VPS repassa o aviso. Certificado de saída: confirmar em teste na função antes de prometer.
- O fechamento da venda continua na função atual; a baixa da cobrança e o pagamento na venda usam a mesma chave.

## 7. Telas (no padrão visual do sistema; toque mínimo de 44 px)

1. Configurações › Integrações › Recebimentos: conectores, Testar conexão, pausar, qual atende cada uso.
2. Financeiro › Conta Corrente: Cobrar, Cobrar todos, situação da cobrança.
3. Financeiro › Cobranças e fila Conferir.
4. Caixa e garçom: Cobrar na maquininha e QR Pix.
5. Página pública de pagamento e Pagar agora no cardápio.
6. Maquininhas: vínculo com o conector e o terminal.

Sem conector ativo, nenhuma tela muda. Permissões: as atuais para receber; cadastrar conector e encerrar à mão, só
administrador.

## 8. O que se sabe dos fornecedores em 02/12/2026 (a confirmar com cada um)

- **Stone Connect 2.0**: API da Pagar.me, pedido direto ao terminal; precisa do programa de parceiros (cadastro em
  andamento). Pela pesquisa de 01/12, sem ambiente de teste e Pix no Connect em desenvolvimento.
- **Laranjinha Smart com TEF (Conexão Itaú)**: cadastro em andamento. Número lógico gerado em 02/12, desativado se não
  usado em 30 dias. Falta saber qual TEF usa, se funciona nas smart atuais, manual e custo. Nas páginas públicas lidas, o
  portal da Rede não tem API que mande valor à maquininha.
- **e.Rede**: a Rede avisa que será **desativado ao longo de 2027**; não construir nele. O sucessor é o **Itaú Checkout**
  (cartão, Pix, carteiras), documentação ainda não lida.
- **API Pix do Itaú**: credenciais, certificado, chave e tarifa a pedir pelo estabelecimento.
- **Mercado Pago**: documentação aberta (Point por API Orders, Pix, página hospedada). Exige maquininha Point e conta do
  estabelecimento; um terminal por caixa; as fontes divergem sobre Pix no modo integrado, por isso o QR sai na nossa tela.
  As taxas publicadas são piores que as da Stone no 2x e no Pix.
- **Asaas**: indicado para a mensalidade do Commandah; reserva para o Pix do fiado.
- Conta e contrato de recebimento são **do estabelecimento**. O Commandah não recebe o dinheiro do clube.

## 9. Ordem de entrega

| Etapa | O que | Depende de fornecedor? |
|---|---|---|
| 1 | Contrato, tabelas, regras, função, fornecedor simulado, Cobranças e Conferir | Não |
| 2 | Pix do fiado: cobrar, página e desbloqueio | Só para ligar: o primeiro Pix |
| 3 | Caixa e garçom: maquininha e QR | Só para ligar: a primeira maquininha e o Pix |
| 4 | Cardápio: Pagar agora | Só para ligar: Pix; cartão depois |
| 5 | Cada fornecedor novo | Sim, uma tarefa cada, sem mexer nas telas |

Tudo entra **desligado**. Para ligar um conector: teste real de valor pequeno, devolução desse valor e um caixa por vez.

## 10. Testes

Bancada com o simulado: aprovado, recusado, demora, aviso repetido e fora de ordem, aviso falso, valor diferente, queda no
meio, dois caixas no mesmo terminal, pago depois de expirar, cancelado já pago, fiado pago no caixa com link aberto, item
em falta depois de pago, estabelecimento A não vê cobrança do B, e o sistema sem conector igual ao de hoje.

## 11. Respostas do dono (03/12/2026)

1. Validade do link do fiado: **3 dias**.
2. "Cobrar todos": **só quando alguém mandar**.
3. Taxa: **por conta do clube** (não repassada).
4. Aviso ao administrador por WhatsApp: **só para Conferir e devoluções**.
5. Cartão no link do fiado: **começar só com Pix**.
6. Visitante no cardápio: **nome e celular obrigatórios**; CPF opcional.
