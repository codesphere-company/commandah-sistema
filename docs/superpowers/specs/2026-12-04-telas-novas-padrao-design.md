# Telas novas de 03–04/12 no padrão do sistema — desenho (04/12/2026)

**Pedido do dono (04/12):** "as de ontem quero que elas pertençam ao mesmo padrão do sistema, e quero que o cadastro de ativar maquininhas fique em app TEF". Maquetes aprovadas ("pode seguir assim, faz tela por tela"): https://claude.ai/artifact/AN3WibQ9WpjXwRv2EnjEVB

**Por quê:** telas novas saíram com estilo próprio (formulário corrido, cartões estreitos, campos pequenos). Na ativação por QR, o dono ativou a Rede na linha da Stone porque o formulário misturava fornecedor e maquininhas.

## Abordagens
- **A (escolhida):** maquete primeiro, depois um PR por tela, reaproveitando os moldes que já existem.
- B: direto nos PRs com prints antes/depois (mais risco de refazer).
- C: só cores/botões, sem reorganizar (não resolve o formulário comprido).

## O que muda (uma tela por PR, nesta ordem)
1. **Apps › TEF** (`sistema/recebimentos.js`), molde das Configurações (`settings-window` / `settings-nav` / `settings-pane`): menu à esquerda com
   - **Maquininhas** (abre aqui): grade `op-grid` com Maquininha, Fornecedor, Código, Situação (Ativada / Não ativada) e Ações na linha (Ativar pela maquininha; Trocar; Desativar = apagar o código).
   - **Fornecedores**: grade com Apelido, Fornecedor, Atende, Ambiente, Situação; Novo / Editar / Testar conexão / Pausar. Novo e Editar abrem o formulário de hoje dentro da parte, com ‹ Voltar (sem a seção de códigos das maquininhas, que passa para Maquininhas).
   - **Qual atende cada uso**: os três selects lado a lado.
   - **No caixa**: a opção "Cobrar na maquininha pelo caixa" com o texto abaixo.
   Sem nenhum fornecedor: Maquininhas mostra o aviso e o botão para cadastrar o fornecedor.
2. **Financeiro › Maquininhas** (`cadastros/maquininhas.js`): grade `op-window` como Contas Bancárias (Pesquisar, Editar, Nova maquininha; colunas Débito, Crédito à vista, Parcelado, Pix, Vale, TEF, Situação; duplo clique edita; ativar/desativar pela edição). Janela Editar no molde `crud-modal`: Nome + CNPJ; uma linha por forma (faz / taxa / dias); juros do parcelado na linha; taxas por parcela abaixo; situação no TEF; "Maquininha ativa".
3. **Relatório dos Caixas** (`gestao/relatorio-caixas.js`): molde `generic-report-layout` (Opções de Pesquisa à esquerda com atalhos de período, De, Até, Caixa, Pesquisar; grade dos turnos; linha "Geral de todos os caixas"; transações abrindo na linha; Atualizar, Exportar CSV, Imprimir).
4. **Cobranças e Conta Corrente**: filtros de Cobranças na coluna Opções de Pesquisa; "Cobrar por Pix" e "Cobrar todos" com ícone.

## Não muda
Regras, dados, permissões (TEF e Cobranças só administrador; operador vê só o próprio caixa), a janela do QR Code, a janela "Aguardando na maquininha" e o `pagar.html`.

## Decisões do Claude
- Taxas e prazos seguem em Financeiro › Maquininhas; só a ativação vai para o TEF.
- "Desativar" no TEF apaga o código da maquininha (mesma gravação de hoje, terminal em branco).
- Publicação às 03:00, uma tela por PR, cada um com novidade e `?v=` novo.
