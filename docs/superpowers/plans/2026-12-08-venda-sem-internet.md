# Plano — Venda sem internet, Fase 1

Spec: `docs/superpowers/specs/2026-12-08-venda-sem-internet-design.md`. Decisões: D1 faixa reservada, D2 PIN de quem
entrou neste computador nos últimos 3 dias, D3 nota emitida quando a internet voltar.

Entrega em PRs pequenos, cada um testado na bancada com a rede derrubada (`context.setOffline(true)`):

## PR 1 — Fila no disco e envio automático (base, sem tela nova)
1. `assets/js/core/fila-envio.js` (novo, depois de `dados.js`): IndexedDB `commandah-fila`; `FilaEnvio.guardar(chave)`,
   `apagar(chave)`, `ler()`, `pendentes()`; entrada = `{ tenant, chave, estado, base, em }`.
2. `save()` (core/dados.js): falha de rede → `FilaEnvio.guardar(chave)`; sucesso → `apagar(chave)`. Falha que não é de
   rede (recusa, teste vencido) segue como hoje.
3. Envio automático: evento `online`, timer de 15 s enquanto houver fila, e depois do poll que der certo.
4. Abertura: fila do estabelecimento aplicada sobre o estado carregado (vendas por id; listas por id) antes do
   primeiro render; dispara o envio.
5. Bancada: vender offline, recarregar offline (com sessão), voltar a rede, conferir no banco sem duplicar.

## PR 2 — Abrir sem internet e PIN local (D2)
1. Boot com falha de rede + cópias locais válidas: abre com `CopiaLocal` + `VendasCache` + fila.
2. PIN: ao entrar com internet, guardar `PBKDF2(pin, sal, 100k)` do colaborador neste computador com validade de 3
   dias; sem internet, confere por ele; 5 erros = bloqueio de 15 min no aparelho. Admin/dono também.
3. Bancada: login offline de quem entrou antes; quem nunca entrou recebe "precisa de internet".

## PR 3 — Número da ficha (D1) — precisa de migration (aplicar só com "sim")
1. Migration `reservar_numeros_pedido(p_qtd int)`: mesmo contador de `next_order_number`, soma `p_qtd` de uma vez e
   devolve o primeiro número da faixa.
2. Front: com internet, manter 20 números reservados por computador (localStorage por estabelecimento); sem internet,
   `nextOrderNumber()` usa a faixa; acabou a faixa → letra "S-" como reserva de emergência.
3. Teste de isolamento no CI (mexe em migration).

## PR 4 — Impressão, pagamento e nota (D3)
1. Sem internet, ficha vai direto ao agente local (`localhost:9123/print`); impressora de outro computador: aviso.
2. Tela de pagamento: TEF e Pix integrados apagados "volta com a internet"; "Maquininha (cobrar no chip dela)".
3. NFC-e: venda fecha com `nfcePendente:true`; ao voltar a internet, emite em ordem e imprime o cupom; erro vai para
   "Precisam de conferência".

## PR 5 — Tela (visual A) + Ajuda + Novidades
1. Faixa âmbar/verde no `localModeRoot`, rodapé "● Sem internet".
2. Tela "Vendas guardadas" (molde estilo C): Aguardando internet / Enviadas hoje / Precisam de conferência.
3. Artigo "O que fazer quando a internet cai" e NOVIDADES.

Publicação: tudo junto depois do PR 5 (ou PR a PR atrás de uma chave desligada `settings.semInternet`), com teste
real no clube derrubando o Wi-Fi do caixa num horário calmo.
