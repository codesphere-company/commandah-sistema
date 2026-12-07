---
name: padrao-commandah
description: Padrão visual e de navegação do Commandah. Use SEMPRE antes de criar ou mudar qualquer tela, janela, menu, botão, lista, formulário ou relatório do sistema (assets/js, assets/css, index.html), e ao revisar uma tela que "está fora do padrão", "quebrando" ou "com disposição ruim". Diz qual molde usar, onde o item entra no menu, os tokens de cor/letra/espaço e o que conferir antes do PR.
---

# Padrão do Commandah

Regra do dono (01/12/2026): "use sempre o design do nosso sistema". Toda tela nova ou mexida usa um dos
moldes abaixo, os tokens de `assets/css/tokens.css` e o lugar certo no menu. Nada de estilo próprio solto.

## 1. Antes de escrever código

0. **Regra do dono (06/12): antes de criar, mudar ou alterar uma tela, fazer 4 visuais diferentes** (maquetes num
   artifact, todas dentro deste padrão) e apresentar. Só codar depois que o dono escolher. Correção de bug sem
   mudança visível não precisa.
1. Ache uma tela que já faz o mesmo tipo de coisa e copie o molde dela (tabela abaixo). Leia o arquivo de
   referência antes de escrever.
2. Decida onde o item entra no menu (seção 3). Se não souber, pergunte ao dono antes de criar um grupo novo.
3. Tela nova ou mudança visível: entra na Central de Ajuda (`ajuda/artigos.js`) e em NOVIDADES
   (`assets/js/sistema/novidades.js`) no mesmo PR (regra do CLAUDE.md).

## 2. Moldes (escolha um, não misture)

| Tipo de tela | Molde (classes) | Referência para copiar |
|---|---|---|
| Lista/cadastro com ações (clientes, insumos, contas bancárias) | `op-window` + `op-toolbar` + `op-btn`, tabela `finance-grid` | `cadastros/insumos.js`, `cadastros/associados.js` |
| Formulário em janela (editar, novo, confirmar) | `openModal(...)` + rodapé `consumer-modal-actions` com `consumer-back` (Voltar/Cancelar) e `consumer-save` (ação) | `cadastros/insumos.js` |
| Configuração com várias seções | `settings-window` + `settings-nav` à esquerda; ligar/desligar com `kh-ligar` | `sistema/configuracoes.js`, `sistema/recebimentos.js` (TEF) |
| Área do menu (Financeiro, Produtos, Apps, Configurações) | central com grupos, descrição de 1 linha e busca: item no `RIBBON_TABS` com `central:true` | `core/config.js`, `sistema/central-config.js` |
| Escolher uma opção por blocos (garçom, Ficha, Cofre, Caixa) | blocos grandes "clica e entra" (`cc-item`) | `operacao/caixa.js`, `operacao/cofre.js` |
| Relatório | `generic-report-layout`: filtros na coluna da esquerda (período com atalhos Hoje/Ontem/7/30 dias/Mês), resultado à direita | `gestao/relatorios.js`, `gestao/cobrancas.js` |
| Contas/pendências por prazo | abas em pílula + grupos (Vencidas / Vence hoje / Próximos 7 dias / Mais adiante) com total no cabeçalho, linha grande com botão | `gestao/contas.js` (estilo C, escolhido em 04/12) |
| Página do escritório/contador | `esc-*`, trilha e tabela do escritório | `sistema/escritorio.js` |

`pdv-shell` (só `vendas/delivery.js`) é molde antigo: não usar em tela nova.

## 3. Menu: onde cada coisa mora

Lateral (Principal): só operação do dia (Caixa, Comandas, Ficha, Cozinha, Clientes, WhatsApp...).
Gestão: Produtos (cadastro, estoque e compras), Marketing, Financeiro (Recebimentos: formas, maquininhas, TEF,
Pix, cobranças, conferência; Contas; Fiado; Fiscal: NFC-e, cupons, contador), Relatórios (Auditoria = logs),
Apps (atendimento online, Delivery = integração com iFood/99Food/parceiros, telas e monitores, ferramentas),
Configurações. Um assunto num lugar só (reorganização aprovada em 05/12, artigo `mapa-do-menu` da ajuda).
Item novo entra no grupo do seu módulo (`core/planos.js`) para a trava por plano funcionar.

## 4. Tokens (nunca cor, letra ou espaço fixo)

- Cor: `var(--c-...)`. Ação = `--c-primary` (roxo #5B2A86). Verde/amarelo/vermelho/azul só para status
  (`--c-success`, `--c-warning`, `--c-danger`, `--c-info`). O tema escuro troca os valores: nunca hex no JS/CSS de tela.
- Letra: Plus Jakarta Sans, `--fs-xs` 12 a `--fs-3xl` 28; título de tela `--fs-title` (20). Nada abaixo de 12 px.
- Espaço e canto: `--sp-1..6` (4–24), `--r-sm/md/lg/pill`. Sombra só `--sh-1..3`.
- Toque: tudo que se clica tem `--hit` (44 px) de altura; botão que fecha venda ou caixa `--hit-sale` (56 px).
  Campo no celular com letra de 16 px (o iPhone dá zoom abaixo disso).
- Ícone: `ICN.*` (SVG do sistema) com texto ao lado; botão só com ícone precisa de `aria-label`. Sem emoji como ícone.

## 5. Proibido em tela nova

- `style="..."` no HTML gerado (use classe) e `!important` novo.
- Cor, tamanho de letra ou raio em px solto.
- Tabela larga no celular sem rolagem própria: a página nunca rola para o lado.
- Botão de ação perdido no fim de uma coluna: ação principal à direita no rodapé da janela ou na barra.
- Texto em inglês, jargão técnico ou nome de tabela/função na tela.
- Lembrar a última categoria/aba quando o dono pediu abrir no início (Ficha e Novo pedido abrem nas categorias).

## 6. Conferir antes do PR

1. `node scripts/bump-version.js`, `node scripts/check-app.js`, `node scripts/check-load-order.js`.
2. Na bancada (`../auditoria-2026-11-03`): fotografar a tela em 1366x768 e 390x844, claro e escuro.
   Varredura geral: `FAKE_STAFF_AUTH=1 node e2e/cap-varredura-ds.js <repo> out-varredura` (mede estouro,
   texto cortado, alvo < 44 px e estilos inline em todas as telas do menu).
3. Olhar as fotos ao lado de uma tela vizinha do mesmo molde: mesmo cabeçalho, mesma barra, mesmo rodapé.
4. Escapar dado do usuário com `h()`/`jsArg()`; ação que grava venda passa por `singleFlight`.
