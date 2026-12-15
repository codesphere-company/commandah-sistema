# Delivery fase 1: pedidos do iFood, 99Food e Keeta no Commandah (design)

Data: 15/12/2026. Proposta aprovada pelo dono no chat ("aprovado a proposta"), visual A escolhido ("A").
Proposta: https://claude.ai/artifact/VW4VieuFtM7iygGJLXuazy
Maquete (visual A, com as cores das empresas): https://claude.ai/artifact/6zVNAW94REMWPxqcf7AYDG

## Por quê

O dono quer vender o Commandah para bares, restaurantes e lanchonetes que já vendem pelos apps de
entrega. Regra dele (06/12): "o delivery precisa existir apenas 1 e é integração com os parceiros".
Todos os concorrentes (Saipos, Consumer, SisFood) fazem igual: o pedido do app cai numa fila do
sistema, é aceito, sai impresso na cozinha e o status volta para o app. Primeiro prospecto: Ki Sabor
(Maringá, iFood).

## Objetivos da fase 1

1. Dois conectores: **iFood direto** e **Open Delivery** (99Food, Keeta, Rappi).
2. **Fila única** em Apps › Delivery, no visual A (grupos por etapa, estilo C).
3. **Aceite configurável**: automático (padrão) ou manual com rede de segurança (3 min, ajustável
   de 1 a 4, ou desligada). Recusa sempre com motivo da lista da plataforma.
4. **Impressão automática** do pedido aceito, pelo agente que já existe (`print_jobs`).
5. **Vínculo de produtos**: item do app ligado a um produto do Commandah. Item sem vínculo chega
   com aviso e nunca some do pedido.
6. **Status nos dois sentidos**: aceito, em preparo, pronto, saiu/entregue ao entregador, concluído,
   cancelado.
7. **Pedido de cancelamento do cliente**: aviso com o prazo da plataforma; manter ou aceitar.
8. **Venda no caixa**: pedido concluído vira venda `type:'delivery'` com a plataforma e a forma de
   pagamento; entra no caixa, relatórios e baixa de estoque como qualquer venda.

Fora (fase 2): cardápio sincronizado, abrir/pausar loja nas plataformas, chamar entregador, conferir
repasses, relatório de taxas por plataforma.

## Regras das plataformas que mandam no desenho

- Pedido não aceito em **5 minutos** é cancelado pela plataforma (iFood, 99Food, Keeta). Loja que
  deixa pedidos sem resposta pode ser fechada pelo iFood.
- iFood: consulta de eventos a cada **30 s** (`GET /events/v1.0/events:polling`, cabeçalho
  `x-polling-merchants` com até 100 lojas), confirmar (ack) todos os eventos logo depois; evento não
  confirmado some em 8 h. Homologação exige app completo, CNPJ com CNAE de tecnologia. Credencial
  **centralizada** (uma para o Commandah; a loja autoriza o app no Portal do Parceiro).
- A fila de eventos do iFood é por loja, não por credencial: **dois ambientes lendo a mesma loja
  roubam eventos um do outro**. Produção só lê lojas reais; teste só a loja de teste.
- Open Delivery 2.0 (Abrasel): um padrão para 99Food, Keeta e Rappi. O credenciamento com cada
  plataforma vem depois do iFood e ganha um design curto próprio (etapa 6).

## Como funciona hoje (o que reaproveitar)

- `vendas/delivery.js`: tela antiga de delivery manual (`pdv-shell`, molde que não deve mais ser
  usado). Vendas `type:'delivery'` com `deliveryStatus` (iniciado, preparando, pronto, saiu, entregue).
- Cardápio digital: a Edge Function grava em `cardapio_pedidos`; um computador "processador"
  (`cardapioSouProcessador`, `operacao/cardapio-pedidos.js`) pega os pedidos novos, cria a venda no
  `state` e conclui pela RPC `cardapio_pedido_concluir`. **O delivery segue o mesmo modelo.**
- Impressão: o agente lê `print_jobs` no servidor; o front monta a ficha (ficha por impressora).
- Agendamentos: `pg_cron` + `pg_net` chamando Edge Function com segredo do vault
  (`20261128010000_notas_entrada_cron.sql`).

## Desenho

### 1. Banco (migration nova `20270108000000_delivery_fase1.sql`)

| Tabela | Para quê | Campos principais |
|---|---|---|
| `delivery_config` | ajustes da loja (lidos pelo servidor) | `tenant_id` pk, `aceite` (`auto`/`manual`), `rede_seg` (int segundos, 0 = desligada, padrão 180), `impressora`, `vias` (1–3), `som` (bool), `sem_vinculo` (`aceitar`/`segurar`) |
| `delivery_lojas` | conexão por plataforma | `tenant_id`, `plataforma` (`ifood`/`99food`/`keeta`/`rappi`), `merchant_id`, `ligado`, `ambiente` (`producao`/`teste`), `conectado_em`; único (`plataforma`, `merchant_id`) |
| `delivery_pedidos` | a fila | `id`, `tenant_id`, `plataforma`, `ext_id` (único com plataforma), `codigo_curto`, `status` (`novo`, `aceito`, `preparo`, `pronto`, `saiu`, `concluido`, `recusado`, `cancelado`), `cancel_pedido_ate` (timestamptz, cliente pediu cancelamento), `cliente` jsonb (nome, doc, telefone mascarado), `endereco` jsonb, `entrega_por` (`plataforma`/`loja`), `pagamento` jsonb (`app`/`entrega`, forma, troco), `itens` jsonb (ext_codigo, nome, qtd, preço, obs, opções, `product_id` ou null), `total`, `taxa_entrega`, `desconto`, `obs`, `prazo_aceite`, `aceito_em`, `aceito_por` (`auto`/`rede`/id do colaborador), `sale_id`, `order_number`, `bruto` jsonb, `criado_em` |
| `delivery_eventos` | idempotência e auditoria | `plataforma`, `evento_id` (único), `tenant_id`, `tipo`, `recebido_em`, `processado` |
| `delivery_vinculos` | item do app ligado à mão | `tenant_id`, `plataforma`, `ext_codigo`, `product_id`; único (`tenant_id`, `plataforma`, `ext_codigo`) |

RLS: leitura por estabelecimento (papéis owner/admin/caixa/cozinha, mesmo padrão de `print_jobs`);
nenhuma escrita direta do front: tudo pela Edge Function ou RPC. Entra no teste de isolamento.
Limpeza diária (cron) de `delivery_eventos` com mais de 7 dias e de `bruto` com mais de 90 dias.

### 2. Edge Function `delivery`

Arquivos: `supabase/functions/delivery/index.ts` (rotas), `ifood.ts`, `opendelivery.ts`,
`regras.ts` (funções puras: mapear pedido, decidir aceite, vincular itens), `regras_test.ts`.

Cada conector cumpre a mesma interface: `buscarEventos(lojas)`, `confirmarEventos(ids)`,
`pedido(extId)`, `aceitar`, `recusar(motivo)`, `motivosRecusa`, `preparo`, `pronto`, `despachar`,
`cancelamentoAceitar`, `cancelamentoRecusar`.

Rotas:
- `buscar` (cron a cada 30 s, segredo `delivery_segredo` do vault): para cada plataforma, busca
  eventos das lojas ligadas do ambiente, grava pedido novo (`delivery_pedidos`, status `novo`,
  `prazo_aceite` = chegada + 5 min), atualiza status vindos do app (cancelado, pedido de
  cancelamento, concluído), confirma os eventos. Depois roda o **decisor de aceite** (abaixo).
- `acao` (do front, JWT do colaborador, confere estabelecimento e papel): aceitar, recusar,
  preparo, pronto, despachar, concluir, manter pedido, aceitar cancelamento, vincular item.
  Chama a plataforma e só muda o status no banco se a plataforma respondeu ok.
- `conectar` (do front, dono/admin): lista as lojas que autorizaram o Commandah no iFood e liga
  a escolhida ao estabelecimento.

**Decisor de aceite** (puro, testado com relógio fixo), para cada pedido `novo`:
- `aceite = auto` → aceita já, `aceito_por = 'auto'`.
- `aceite = manual` e `rede_seg > 0` e passou `rede_seg` desde a chegada → aceita, `aceito_por = 'rede'`.
- Nunca aceita se **nenhum computador do Commandah deu sinal nos últimos 2 min** (o processador
  grava um "estou vivo"). Aceitar pedido que ninguém vai ver é pior que deixar o app cancelar.
  Nesse caso o pedido fica `novo` e a fila mostra o aviso quando alguém abrir.
- `sem_vinculo = segurar` e o pedido tem item sem vínculo → não aceita sozinho.

### 3. Computador processador (front)

Novo `operacao/delivery-processador.js`, mesmo modelo de `cardapio-pedidos.js` (um computador por
estabelecimento, eleito como no cardápio):
- a cada 10 s grava o sinal de vida e lê `delivery_pedidos` com `status = 'aceito'` e `sale_id` nulo;
- cria a venda `type:'delivery'`, `origem:{plataforma, extId, codigoCurto, pagoNoApp}`, itens pelos
  vínculos, `orderNumber` do Commandah; item sem vínculo entra como item avulso com o nome do app e
  o preço do app (aviso na fila);
- manda a ficha pela impressão automática que já existe (impressora e vias de `delivery_config`);
- grava `sale_id` e `order_number` pela RPC `delivery_pedido_ligar_venda`;
- toca o som de pedido novo quando há pedido `novo` (modo manual).

Concluir: pedido pago no app fecha a venda com a forma de pagamento "Pago no <plataforma>" (criada
sozinha em Recebimentos na primeira vez, como forma de pagamento que não entra no dinheiro do
caixa); pedido "na entrega" abre a janela de pagamento normal. Cancelado pelo app: a venda é
cancelada e o estoque volta, como no cancelamento de hoje.

### 4. Tela Apps › Delivery (visual A)

Substitui a tela antiga (`renderDelivery` em `vendas/delivery.js`). Molde estilo C de
`gestao/contas.js`, copiando a maquete inteira:
- cabeçalho "Delivery"; barra com as plataformas ligadas (nome na cor da empresa, bolinha de
  ligado), o modo de aceite, "Pedidos do dia" e "Configurar";
- quatro números do dia: pedidos, vendido, tempo médio de preparo, recusados ou cancelados;
- grupos com quantidade e total no cabeçalho: **Aguardando aceite** (borda vermelha, contagem até o
  prazo), **Cliente pediu cancelamento**, **Em preparo**, **Pronto**, **Saiu para entrega**;
- linha: tempo, `#código · cliente`, itens, pílulas (plataforma na cor dela, pagamento, quem
  entrega), aviso de item sem vínculo com "Ligar a um produto", valor e o botão da próxima ação.
  Ações: Recusar / Aceitar e imprimir; Manter pedido / Aceitar cancelamento; Reimprimir / Marcar
  pronto; Entregue ao entregador (entrega da plataforma) ou Saiu para entrega (entrega da loja);
  Concluir;
- no celular cada linha vira cartão (`.cel-cartoes`).

Cores das empresas (pedido do dono, 15/12): tokens novos em `tokens.css`, iguais nos dois temas:
`--c-plat-ifood:#EA1D2C` (texto branco), `--c-plat-99food:#FFDD00` (texto preto),
`--c-plat-keeta:#3DD46E` (texto preto), `--c-plat-rappi:#FF441F` (texto branco; cor escolhida pelo
Claude, confirmar com o dono). São a única exceção à regra "cor só para status".

"Configurar" abre `settings-window` com seções: Plataformas (conectar/desligar cada uma, lembrete de
desligar o aceite e a impressão no painel da plataforma para não sair em dobro), Aceite, Impressão,
Itens sem vínculo. A configuração grava em `delivery_config` pela Edge Function.

Menu: Apps › Delivery (já existe, PR #553). Módulo/plano: `core/planos.js` (módulo delivery).
Ajuda e NOVIDADES no mesmo PR da tela.

### 5. Nota fiscal

A NFC-e do pedido é do restaurante, pelo valor cheio, com o app como **intermediador**
(`indIntermed=1`, `infIntermed` com CNPJ do app e o id da loja no app). O tipo da operação
(presencial sem cliente ou entrega a domicílio com endereço) e a taxa de entrega esperam a resposta
do contador (mensagem enviada em 15/12). **Até lá a emissão automática de NFC-e fica desligada
para pedidos de app**; o piloto só começa com isso resolvido.

## Segurança e ambientes

- Credencial do iFood e segredos no vault; nada no front. Dados do cliente: só o necessário para a
  entrega e a nota; telefone mascarado como vem do iFood.
- `acao` confere JWT, estabelecimento (`tenant_pode_gravar`) e papel; ação de venda passa por
  `singleFlight` no front.
- Cron de produção só no projeto de produção; o preview usa a loja de teste do iFood.

## Testes

- `deno test` das regras puras: mapear pedido do iFood (fixtures do portal), decisor de aceite com
  relógio fixo (auto, rede, sem computador vivo, segurar sem vínculo), vínculo de itens.
- Teste de isolamento com as tabelas novas.
- Bancada: tela com pedidos falsos em todos os grupos, 1366 e 390, claro e escuro; processador
  criando a venda e a ficha.
- Loja de teste do iFood: o roteiro da homologação inteiro antes de pedir a homologação.

## Etapas (um PR cada)

1. Banco + tokens de cor + tela da fila com pedidos de demonstração (sem conector).
2. Edge Function com conector iFood e cron, na loja de teste.
3. Processador: venda, impressão, conclusão e cancelamento.
4. Configurar (plataformas, aceite, impressão, sem vínculo) e vincular item.
5. Homologação do iFood (exige o CNPJ com CNAE de tecnologia).
6. Open Delivery (design curto próprio depois do credenciamento na 99Food e na Keeta).
7. NFC-e com intermediador, depois da resposta do contador. Piloto no Ki Sabor.

## Perguntas em aberto

- Contador: Paraná aceita NFC-e de entrega? Sem CPF sai como presencial? Taxa de entrega na nota?
- CNAE do MEI do dono serve para a homologação do iFood?
- Cor da Rappi.
