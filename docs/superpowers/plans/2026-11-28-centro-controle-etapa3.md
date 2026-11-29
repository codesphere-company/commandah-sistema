# Centro de controle — Etapa 3 (resumos e detalhe do cliente)

**Spec:** `docs/superpowers/specs/2026-11-27-centro-de-controle-design.md`, seção 5. **Maquete:** https://claude.ai/artifact/D4CHMFNFerXTJyXo1pP8ZQ (artboards Main e Detalhe).

## O que entra
- **Cartão do cliente:** vendas de hoje por hora (mini gráfico) e os 3 mais vendidos (nome e quantidade). Botão "Ver detalhe".
- **Detalhe** (`controle_cliente(tenant)`, também aberto pelo "Ver cliente" da faixa vermelha):
  - números de hoje comparados com o mesmo dia da semana passada até a mesma hora ("+12% vs. sexta passada");
  - comandas abertas (quantidade e valor);
  - problemas do dia (abertos e resolvidos, com duração) e quedas de internet do dia;
  - vendas por hora, hoje × semana passada (dia inteiro);
  - os 10 mais vendidos com quantidade e valor;
  - tabela de aparelhos (quem está, tela, último sinal, esperando enviar, versão) e agentes.

## Decisões (calls do Claude, 28/11)
- Venda conta: fechada, não cancelada, sem `deleted_at`, `closedAt` no período (hora de São Paulo). Item cancelado não conta. Item por peso conta 1 unidade (valor = qty × price). Texto estranho vira 0: `controle_num`.
- Gráfico das 10h às 23h, esticando para qualquer hora com venda.
- A comparação "até agora" evita que o meio do dia pareça queda contra o dia inteiro da semana passada. Ticket menor não fica em amarelo, porque não é sinal de problema.
- "Na cozinha" (da maquete) ficou fora: não estava no spec.
- O detalhe é lido a cada 15 s junto com o resumo (as faixas e o som continuam valendo para todos os clientes). Cliente que perde a assinatura volta para a lista.
- Funções internas (`controle_vendas`, `controle_horas`, `controle_top`, `controle_agentes`, `controle_num`) sem grant para o cliente.

## Arquivos
- `supabase/migrations/20261201000000_controle_detalhe.sql`
- `assets/js/sistema/controle.js`, `assets/css/ajustes.css`

## Bancada
- `db/t-controle-detalhe.js` 9/9; `db/t-controle-tela.js` 14/14; `db/t-controle.js` 32/32.
- `e2e/t105-controle-detalhe.js` 23/23; t104 29/29; t102 13/13.

## Publicação (só com o "sim" do dono)
1. Aplicar a migration `20261201000000` e rodar `migration repair`.
2. Fazer o merge.
