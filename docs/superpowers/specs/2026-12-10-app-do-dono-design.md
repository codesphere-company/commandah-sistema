# App do dono (`/dono/`) — desenho

Data: 10/12/2026. Item 2 da ordem do dono ("faz o 3 2 1"). Etapa 1 de 2: a página. A etapa 2 (avisos no
WhatsApp) terá desenho próprio e reaproveita os cálculos daqui.

## Por quê
Dono, 10/12: "preciso de dados para o dono ter o controle de longe". Quer olhar no celular a qualquer hora (esta
etapa) e ser avisado no WhatsApp quando algo sair do normal (etapa 2). Hoje os números existem (Meu Negócio,
Resumo do Dia), mas dentro do sistema, atrás do login do estabelecimento e do PIN, feitos para o computador e
calculados no aparelho (que baixa as vendas).

## Decisões do dono
- Jeito **A**: página própria em `app.commandah.com.br/dono/`, separada do sistema (como `painel/`), leve, sem PIN,
  instalável no celular, números calculados no banco.
- Visual **A** das maquetes (https://claude.ai/artifact/5KwffDZiQ5BAnSyruowATb, artboard "A — Uma página só"):
  uma página que rola, cartões empilhados nesta ordem. O código copia a maquete inteira (cabeçalho, cartões,
  textos, botão "Pessoas com acesso" no fim).
- **Quem entra:** o dono (conta de `tenant_owners`) e gerentes que ele liberar. Só leitura; gerente vê o mesmo que
  o dono.
- **Gerente entra como o escritório de contabilidade:** o dono gera um código (uso único, vence em 7 dias); o
  gerente cria a conta com e-mail, senha e o código; **código do aplicativo autenticador obrigatório** para o
  gerente; o dono vê quem tem acesso e remove a qualquer hora. Entrar com PIN de longe foi descartado (PIN de 6
  números pela internet é fácil de adivinhar).
- **"Hoje" vira às 05:00**, configurável por estabelecimento: das 05:00 de um dia às 04:59 do seguinte é um dia
  só (a noite do bar não parte à meia-noite). Vale só para a página do dono; Resumo do Dia e relatórios ficam
  como estão.

## Objetivos
- Abrir no celular, no 4G, e ver em segundos como está o dia.
- Mostrar o que dá controle: cancelamentos, descontos, estornos e diferença de caixa, com quem fez.
- Servir qualquer estabelecimento (bar, lanchonete, clube), não só o clube.

## Não objetivos (desta etapa)
- Avisos no WhatsApp (etapa 2).
- Mudar qualquer coisa: a página não grava venda, caixa nem cadastro. Só lê (e o dono gerencia acessos).
- Vários estabelecimentos por conta de dono (hoje é 1:1). O gerente pode ter mais de um, ver abaixo.
- Separar o que o gerente vê do que o dono vê.

## Anti-objetivos
- Número diferente do sistema. Vendido, formas e cancelamentos têm de bater com o Resumo do Dia quando o período
  é o mesmo (00:00–23:59). Se bater só "mais ou menos", o dono perde a confiança.
- Um gerente ver outro estabelecimento. Isolamento entre estabelecimentos vale aqui como em todo o banco.
- Página pesada: nada de baixar as vendas para o celular.

## Abordagens consideradas
1. **Escolhida — página própria + RPCs no banco.** `dono/` com sessão própria (storageKey própria), números
   prontos vindos de funções do banco. Leve, sem PIN, base para os avisos.
2. Tela nova dentro do sistema — reaproveita código, mas carrega o sistema inteiro (100+ arquivos), passa pelo PIN
   e calcula no aparelho.
3. Deixar o Meu Negócio bom no celular — o mais barato, mas sem "agora", sem atenção, atrás do PIN, sem servir
   aos avisos.

## A página (visual A)

Cabeçalho: "Quarta, 10/12 · atualizado 21:42" e o nome do estabelecimento; botão de menu (Sair; trocar de
estabelecimento se a conta tiver mais de um). Cartões, nesta ordem:

1. **Vendido hoje, até agora** (cartão roxo): total; "+15% sobre ontem nesta hora (R$ 2.980,00)"; Pedidos ·
   Ticket médio · Abertas (quantidade · valor a receber).
2. **Pontos de atenção · N** (borda vermelha; some ou fica "Nada fora do normal hoje" quando N = 0):
   cancelamentos (quantidade, valor, quem e quantos cada um, o último com hora, produto e mesa/comanda),
   descontos (quantidade, valor), estornos (quantidade, valor), caixa fechado com diferença (o último fechamento
   do dia anterior e os do dia, com valor).
3. **Caixa**: cada caixa aberto (nome, hora, quem abriu, "Aberto"); dinheiro esperado na gaveta; sangrias do dia
   (quantidade e valor); Cofre.
4. **Formas de pagamento** do dia (Pix, Crédito, Débito, Dinheiro, Fiado e as formas próprias do estabelecimento,
   pelo nome cadastrado).
5. **Mais vendidos hoje**: 3 primeiros (posição, nome, quantidade · valor) e "Ver todos" (abre a lista completa).
6. **Por garçom**: vendido por pessoa, do maior ao menor.
7. **Últimos 7 dias**: barras por dia (hoje em destaque) e "Mês até hoje".
8. Botão **Pessoas com acesso** (só o dono vê).

Atualiza sozinha a cada 60 s com a página visível (e ao voltar para ela); "atualizado HH:MM" mostra a hora da
última leitura. Sem internet: mostra os últimos números com o aviso "Sem internet — números de HH:MM".

### Pessoas com acesso (só o dono)
Lista de gerentes (nome, e-mail, desde quando, Remover). Botão "Gerar código para um gerente": mostra o código
`XXXX-XXXX-XXXX` e o texto pronto para mandar ("Entre em app.commandah.com.br/dono, toque em 'Sou gerente' e use
o código…"). Gerar outro invalida o anterior não usado (como no escritório).

### Entrada
- Dono: e-mail e senha (Turnstile como nas outras entradas) e **código do autenticador obrigatório** (dono, 10/12:
  "pode exigir"). Motivo: os aparelhos do estabelecimento entram com o e-mail e a senha da conta dona, então a
  equipe pode conhecer a senha. Sem fator ligado, a página pede para ligar o autenticador na primeira entrada
  (mesmo passo a passo de `core/dono-mfa.js`). Os aparelhos do estabelecimento não mudam.
- Gerente: "Sou gerente" → entrar (e-mail, senha) ou primeiro acesso (código do dono, nome, e-mail, senha);
  cadastro do autenticador obrigatório na primeira entrada, código nas seguintes (mesmo fluxo da página do
  escritório).
- Conta que não é dono nem gerente: "Esta conta não tem acesso à página do dono".

## Definições dos números (o que o builder não pode adivinhar)

**Dia** do estabelecimento: de `HH:00` do dia D às `HH:00` de D+1 em horário de Brasília, `HH` = virada
configurada (padrão 5). "Ontem nesta hora" = mesmo intervalo deslocado 24 h, cortado na mesma hora de agora.

Fonte: tabela `sales` (`data` jsonb), mesmas regras do Resumo do Dia (`renderDailySummaryReport` em
`gestao/relatorios.js`) e da página do escritório (`_escritorio_valor_pago`, `_escritorio_metodo`,
`_escritorio_formas` em `20261206000000_escritorio_leitura.sql`), que o builder reaproveita ou generaliza:
- **Vendido** = soma dos pagamentos não estornados das vendas fechadas no dia (pela hora do fechamento), sem as
  vendas canceladas; o fiado entra como forma "Fiado".
- **Pedidos** = vendas fechadas no dia, não canceladas. **Ticket médio** = Vendido ÷ Pedidos.
- **Abertas** = vendas com `status` aberto agora (qualquer dia), quantidade e valor a receber.
- **Cancelamentos** = itens com `canceled` (`canceledBy`, `canceledAt`, `canceledReason`) no dia + vendas
  inteiras canceladas (`sale.canceled`), valor = preço × quantidade do item.
- **Descontos** = vendas do dia com `discount > 0` (`discountKind`, `discountBy`); cupom conta como desconto.
- **Estornos** = pagamentos com `reversed` (`reversedBy`, `reversedAt`) no dia.
- **Caixa**: turnos abertos em `cash_turnos` (caixa por operador) ou `cantina2:cashSession` (sem o ajuste);
  sangrias em `cantina2:cashMovements`; fechamentos com diferença em `cantina2:cashHistory` (`diff`). O esperado
  na gaveta segue a mesma conta da tela do caixa para o administrador.
- **Mais vendidos / Por garçom**: itens não cancelados das vendas fechadas no dia; garçom = `operatorName` do item
  (ou da venda, quando o item não tem).
- **Últimos 7 dias / Mês**: Vendido por dia do estabelecimento (com a virada).

## Banco
- `dono_acessos` (tenant_id, auth_uid, nome, criado_em, ativo) — gerentes; `dono_convites` (como
  `escritorio_convites`: hash do código, tenant, vence_em, usado_em). RLS ligada, sem acesso direto.
- Configuração da virada: `virada_hora` (int 0–23, padrão 5) por estabelecimento, guardada onde o builder achar
  melhor entre as configurações do estabelecimento já existentes (lida pelo banco).
- `_dono_pode(p_tenant)` (interna): passa se a sessão é aal2 e a conta é dona do tenant ou gerente ativo dele.
  Toda leitura começa por ela. (Não usar `dono_sessao_ok()`, que aceita aal1 quando o dono não tem fator.)
- RPCs (security definer, só `authenticated`): `dono_eu()` (quem sou, estabelecimentos, papel, aal),
  `dono_resumo(p_tenant)` (todos os cartões de hoje num jsonb só), `dono_mais_vendidos(p_tenant)` (lista toda),
  `dono_acessos_listar/convite_gerar/remover` (só o dono), cadastro do gerente pela Edge Function existente
  `escritorio` ou uma irmã (`dono`), no mesmo modelo (Turnstile + código).
- Teste de isolamento no CI: dono de B, gerente de B, admin por PIN e anon não leem A por nenhuma RPC `dono_*`.

## Página (`dono/`)
- Arquivos próprios `dono/index.html`, `dono.js`, `dono.css`, manifest próprio (scope `/dono/`, nome "Commandah
  Dono") para instalar; supabase-js com `storageKey: 'commandah-dono-auth'`. Tokens visuais do sistema (cores,
  fonte, raios) copiados como o `painel/` faz.
- Sem dado do usuário cru no HTML (`esc`), CSP como o `painel/`.

## Ajuda e Novidades
Artigo novo na Central de Ajuda ("Acompanhar o estabelecimento pelo celular": como abrir, instalar, liberar um
gerente, a virada às 05:00) e entrada em NOVIDADES para o perfil dono/admin.

## Testes
- Bancada: `dono_resumo` contra vendas semeadas (virada às 05:00: venda às 01:30 conta no dia anterior; estorno,
  item cancelado, venda cancelada, desconto, fiado), comparado com o Resumo do Dia no mesmo período 00:00–23:59.
- Acesso: dono em aal1 recusado (com ou sem fator), dono em aal2 ok, gerente aal1 recusado, gerente removido recusado, convite usado/vencido.
- Isolamento no CI (acima). Tela: e2e em 390 e 1366, claro e escuro, igual à maquete A.

## Chamadas do Claude (revisão do desenho, 10/12)
- **Vendido, Pedidos, Mais vendidos e formas** usam a mesma conta do Resumo do Dia (`saleCountsAsRevenue`,
  `somaPorForma`, dia pela hora de `closedAt||openedAt`, Mais vendidos inclui itens das comandas abertas do dia),
  portada para SQL; não usar `_escritorio_valor_pago` onde divergir. O teste compara com o Resumo.
- **Abertas** = comandas abertas agora, de qualquer dia (rótulo "abertas agora").
- **Caixa**: uma linha por caixa aberto (caixa por operador), cada uma com o seu esperado; Cofre só o saldo.
- **Fiado recebido no dia** (inclui `salario`) aparece numa linha à parte no cartão Formas de pagamento.
- **Descontos** em Pontos de atenção = desconto manual e cupom; desconto do colaborador e crédito do sócio ficam fora.
- **Gerente com mais de um estabelecimento**: já logado, cola o código do outro dono ("Ligar outro
  estabelecimento"), como o escritório; `dono_acessos` único por (tenant_id, auth_uid); a mesma conta pode ser
  gerente e escritório; não pode ser conta de estabelecimento (dono/colaborador).

## Deixado ao builder
Forma exata do jsonb de `dono_resumo`; índices se a consulta pedir; onde guardar `virada_hora`; nome da Edge
Function do cadastro do gerente; texto de erros seguindo os do escritório.

## Publicação
Migrations e função em produção só com "sim" do dono; publicar às 07:00 ou com ok dele.
