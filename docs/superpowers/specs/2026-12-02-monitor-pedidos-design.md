# Monitor de Pedidos (02/12/2026)

**Por quê:** o dono quer uma TV para o cliente, parecida com a do Burger King, ligada ao Monitor de Cozinha e com animações. O protótipo foi aprovado em 02/12.

- Tela nova em Apps › Ferramentas, com a permissão do Painel de Senhas. O Painel de Senhas continua (decisão do dono).
- Três colunas só com o nome: Na fila (pendente), Em preparo e Pronto. Embaixo, os últimos chamados.
- "Iniciar preparo": o nome salta para Em preparo. "Pronto": o nome explode, ocupa a tela, cai nos últimos chamados e aparece em Pronto.
- Uma explosão por vez; com fila, cada uma fica menos tempo. Aba em segundo plano: muda sem animar.
- O nome fica em Pronto pelo tempo configurado (padrão 10 min) ou até "Entregue".
- Fundo: Brasa, Piscina ou foto. A foto fica em `settings.monitorPedidos`, reduzida (até 1280 px, cerca de 200 KB).
- Sem mudança no banco. A tela recebe os pedidos na sincronização de 6 s.

**Abordagens:** (1) tela própria montada uma vez, que recebe só as mudanças: escolhida, porque refazer o HTML mataria as animações; (2) trocar o Painel de Senhas: descartada pelo dono; (3) página separada sem login: descartada, exigiria acesso público aos pedidos.
