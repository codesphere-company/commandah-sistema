# iFood Merchant API — resumo para o Commandah

Fonte: developer.ifood.com.br (lido em 15/12/2026, logado). Base: `https://merchant-api.ifood.com.br`.
O site bloqueia leitura automática (verificação anti-robô); para reler, abrir no navegador.

## Autenticação (app centralizado)

```
POST /authentication/v1.0/oauth/token
Content-Type: application/x-www-form-urlencoded
grantType=client_credentials&clientId=...&clientSecret=...
```

- Resposta traz `accessToken` e `expiresIn` (segundos; padrão 3 h). Renovar pelo `expiresIn`, nunca por tempo fixo.
- Não gerar token novo antes de expirar (excesso bloqueia o app). Em 401, pedir token novo.
- Nova loja autorizada: pedir token novo (propagação até 10 min).
- HTTPS TLS 1.2+. Algumas redes de hospedagem podem tomar 403 (ver "Endereço IP de saída").

## Eventos (polling)

```
GET  /order/v1.0/orders:polling            (limit, padrão 100)
POST /order/v1.0/orders:acknowledgment     {"acknowledgedEventIds":["..."]}  -> 202
```

- A cada 30 s. Só confirmar (ack) evento processado; o que não for confirmado volta no próximo polling.
- Há também a forma `GET /events/v1.0/events:polling` + header `x-polling-merchants` e
  `POST /events/v1.0/events/acknowledgment` (corpo = lista de ids ou os eventos). Duas páginas da
  documentação divergem; conferir qual a loja de teste aceita.
- Evento: `{id, code, fullCode, orderId, merchantId, salesChannel, category, createdAt, metadata}` (datas UTC).

Códigos que importam para restaurante (FOOD):

| code | fullCode | o que fazer |
|---|---|---|
| PLC | PLACED | pedido novo: buscar detalhes, aceitar em até **8 min** ou o iFood cancela |
| CFM | CONFIRMED | aceito (resultado do /confirm) |
| RTP | READY_TO_PICKUP | pronto |
| DSP | DISPATCHED | saiu / cliente retirou |
| CON | CONCLUDED | concluído |
| CAR | CANCELLATION_REQUESTED | cancelamento pedido; aguardar CAN ou CARF |
| CAN | CANCELLED | cancelado (metadata.CANCEL_CODE, CANCEL_REASON, CANCEL_ORIGIN) |
| CARF | CANCELLATION_REQUEST_FAILED | nosso cancelamento recusado |
| ADR/GTO/AAO/CLT/AAD | entregador iFood | informativo |
| OPA | ORDER_PATCHED | cliente mudou itens |
| DAR | DELIVERY_ADDRESS_CHANGE_REQUESTED | endereço mudou |
| HSD/HSS | disputa pós-entrega | Plataforma de negociação (fora da fase 1) |

## Ações do pedido (todas `POST /order/v1.0/orders/{id}/...`, resposta 202; resultado chega como evento)

- `confirm` — aceitar (até 8 min).
- `startPreparation` — em preparo.
- `readyToPickup` — pronto (obrigatório em DELIVERY, TAKEOUT, DINE_IN).
- `dispatch` corpo `{"deliveredBy":"MERCHANT"}` — só entrega própria, depois do readyToPickup.
- `GET cancellationReasons` → `{reasons:[{code,description}]}`; `requestCancellation` corpo `{"reason":"501"}`.
  Códigos: 501 sistema, 502 duplicado, 503 indisponível, 504 sem entregador, 505 cardápio, 506 fora de área,
  507 fraudulento, 508 fora de horário, 509 erro interno, 511 risco, 512 abre depois.
  Cancelar demais gera penalidade.

## Detalhes do pedido `GET /order/v1.0/orders/{id}`

- Geral: `id`, `displayId`, `orderType` (DELIVERY|TAKEOUT|DINE_IN), `orderTiming` (IMMEDIATE|SCHEDULED),
  `createdAt`, `preparationStartDateTime`, `isTest`, `extraInfo`, `salesChannel`, `category`.
- `merchant{id,name}`.
- `customer{id,name,documentNumber?,phone{number,localizer,localizerExpiration}?}` — phone opcional (0800 + localizador).
- `items[]{index,id,uniqueId,externalCode?,ean?,name,quantity,unit,unitPrice,price,optionsPrice,totalPrice,observations?,options[]}`;
  `options[]{name,groupName,externalCode?,quantity,unitPrice,addition,price,customization[]}`.
- `total{subTotal,deliveryFee,benefits,additionalFees,orderAmount}`; orderAmount = subTotal + deliveryFee + additionalFees − benefits.
- `payments{prepaid,pending,methods[{value,type: ONLINE|OFFLINE,method: CASH|CREDIT|DEBIT|MEAL_VOUCHER|FOOD_VOUCHER|GIFT_CARD|DIGITAL_WALLET|PIX|OTHER,card{brand},cash{changeFor},transaction{authorizationCode,acquirerDocument}}]}`.
- `benefits[]{value,target: CART|DELIVERY_FEE|ITEM|PROGRESSIVE_DISCOUNT_ITEM,sponsorshipValues[{name: IFOOD|EXTERNAL|MERCHANT|CHAIN,value}]}`.
  **A partir de 01/01/2027** subsídio IFOOD em item/carrinho vira desconto no cupom fiscal (antes: forma de pagamento).
  Subsídio em DELIVERY_FEE nunca entra no cupom.
- `additionalFees[]` — receita do iFood, não vai para a nota.
- `delivery{deliveredBy: IFOOD|MERCHANT,pickupCode,deliveryDateTime,observations,deliveryAddress{formattedAddress,neighborhood,complement,reference,city,state,postalCode}}`.
- `takeout{takeoutDateTime,observations}`, `schedule{deliveryDateTimeStart,deliveryDateTimeEnd}`.
- Comanda: não imprimir CPF nem endereço em papel para parceiro de entrega.
