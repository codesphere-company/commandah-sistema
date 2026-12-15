# Delivery fase 1, etapa 4: Configurar e ligar item (15/12/2026)

Spec: `docs/superpowers/specs/2026-12-15-delivery-fase1-design.md` (seções 3 e 4).
Maquete escolhida pelo dono: visual A (janela com seções), https://claude.ai/artifact/4hHJwWhkGmpUJbStm1W9jy.

## O que entra

1. **Migration `20270111000000_delivery_etapa4.sql`:** RPCs `delivery_config_salvar` (dono/admin),
   `delivery_loja_ligar` (dono/admin), `delivery_vincular` e `delivery_desvincular` (dono/admin/caixa).
   Tudo `security definer`, estabelecimento por `current_tenant_id()`.
2. **Edge Function `delivery`, rota `conectar`** (dono/admin): recebe o ID da loja (UUID do Portal do Parceiro),
   confere no iFood (`GET /merchant/v1.0/merchants/{id}`, só responde se a loja autorizou o app) e liga ao
   estabelecimento. Loja já ligada a outro estabelecimento: recusa sem chamar o iFood.
3. **Decisor de aceite:** no "segurar", item ligado em `delivery_vinculos` conta como ligado.
4. **Código do item sem código externo:** EAN ou `nome:<nome em minúsculas>`, para poder ligar.
5. **Front:** `vendas/delivery-config.js` (tela Configurar, ligar pela fila), fila com aviso certo
   (`dlvSemProduto`), Reimprimir, impressora e vias da configuração (`dlvJobsImpressao`), som (`dlvBip`).
6. Ajuda (artigo `delivery-configurar`) e NOVIDADES.

## Rulings

- Configuração grava por RPC, não pela Edge Function (o spec dizia "pela Edge Function"): mesmo efeito, menos
  código; a função só é necessária onde precisa falar com o iFood (conectar). Custo se errado: nenhum.
- Conectar por ID digitado em vez de listar as lojas que autorizaram o app: a lista do iFood traz as lojas de
  todos os clientes do Commandah; mostrar a um estabelecimento seria vazar nome de outros negócios.
- "Segurar" do servidor só vê `delivery_vinculos` (o servidor não lê os produtos). Item que o processador liga
  pelo Código PDV aparece em Itens do app com o produto já sugerido; um toque em Ligar firma. Custo se errado:
  com "segurar", pedido com item só ligado pelo Código PDV espera aceite manual.
- Som toca no aparelho processador (caixa com delivery), a cada volta de 15 s, só no aceite manual.
- 99Food e Keeta aparecem como "Em breve" (iguais à maquete); Rappi fica fora da tela.

## Testes

- `npx -y deno@2 test supabase/functions/delivery/` (52).
- Bancada: `db/t-delivery-etapa4.sql`, `e2e/t248-delivery-configurar.js`, mais t244–t247.
