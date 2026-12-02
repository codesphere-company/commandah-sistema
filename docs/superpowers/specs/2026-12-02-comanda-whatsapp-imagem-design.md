# Comanda em imagem no WhatsApp (02/12/2026)

Tela aprovada pelo dono em 02/12 (opção A): https://claude.ai/artifact/QnaZjWymerQP466edKbDpa

## Por quê

A conta ia em texto. O dono pediu que ela tivesse cara de comanda (como um comprovante), com o QR e o código Pix para copiar e colar.

## O que muda

- Ordem das mensagens: imagem da comanda (com o QR dentro e uma legenda curta), código Pix sozinho, pedido do comprovante.
- Vale para a conta da comanda, a cobrança do fiado e o fiado automático.
- A logo do estabelecimento (tema claro) sai ao lado do nome; sem logo, só o nome.
- O papel diz "Não é documento fiscal". A NFC-e continua separada.
- Serviço, crédito, conta anterior e já pago só aparecem quando existem. No fiado, os itens são das comandas fechadas hoje no fiado, e as linhas somam sempre o saldo em aberto.
- Sem Pix configurado: imagem sem QR e sem código.

## Abordagens

- **A (escolhida):** imagem PNG desenhada no aparelho que envia (`vendas/conta-whatsapp-imagem.js`). O cliente vê na conversa, sem abrir arquivo.
- B: PDF. Parece mais um documento, mas o cliente precisa abrir o arquivo.

## Decisões do construtor

- O aparelho manda a imagem e também o texto e o QR de antes. A função antiga ignora a imagem; a nova usa a imagem e ignora o resto. Assim, a ordem de publicação não quebra nada.
- Se o aparelho não conseguir desenhar (sem a biblioteca de QR, comanda enorme), a conta vai em texto, como antes.
- O Pix continua estático: não confirma o pagamento; o caixa confere o comprovante.
