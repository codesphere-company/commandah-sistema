# Painel do escritório: filtros, forma de pagamento e edição (visual A)

Data: 14/12/2026. Pedido: áudio da contadora (escritório parceiro) e decisões do dono no chat.
Maquete escolhida: visual A ("Filtro no topo, vale para todas as abas"), canvas "Painel do escritório — filtros e edição (4 visuais)".

## 1. Intenção

O escritório faz o controle e os lançamentos contábeis do estabelecimento pelo painel `?escritorio`
(`assets/js/sistema/escritorio.js`). Hoje o painel é só leitura, por mês. A contadora pediu:

1. filtrar (dia, período, forma);
2. conferir o caixa do dia por forma: crédito, débito, Pix, dinheiro;
3. ver as contas pagas no dia e como foram pagas: boleto, dinheiro, cartão, Pix.

O dono decidiu que o escritório também **edita**, quando o dono liga a chave para aquele escritório:
contas a pagar completas (criar, editar, dar baixa, excluir), classificação das contas pagas
(forma, categoria, grupo do DRE), conferência dos recebimentos e compras (notas de entrada).

Sucesso: a contadora acha o movimento de um dia em poucos toques, corrige forma e categoria sem
pedir ao dono, e nenhuma correção dela some depois porque um aparelho do estabelecimento salvou.

## 2. Objetivos, não-objetivos, anti-objetivos

Objetivos
- Barra de filtro fixa no topo do painel, valendo para todas as abas: Período (Hoje, Ontem, 7 dias,
  Mês, De/Até), Forma (Todas ou uma), Caixa (Todos ou um).
- Aba **Dia a dia** com quadros "Entrou" (por forma) e "Saiu" (por forma) do período, mais a lista de
  contas pagas com a coluna **Forma** e o botão **Editar**.
- Coluna Forma nas contas pagas também na aba Pagamentos.
- Edição pelo escritório, só com a chave "Escritório pode editar" ligada pelo dono.
- Tudo o que o escritório muda fica no histórico (quem, quando, o que era antes, o que ficou).
- Na tela do dono: a chave por escritório e "Ver o que o escritório mudou".

Não-objetivos
- Escritório editar vendas, caixa (abertura, fechamento, contagem), estoque, sócios ou fiado.
  Continuam só leitura.
- Mudar a tela de Contas do estabelecimento (Financeiro › Contas), além do necessário para não
  perder a edição do escritório.
- Mover as contas para uma tabela própria (seção 4, jeito 2).

Anti-objetivos (seria falha mesmo funcionando)
- Uma correção do escritório desaparecer porque um aparelho regravou a lista de contas.
- O escritório conseguir editar com a chave desligada, ou outro estabelecimento.
- Mudança sem rastro de quem fez.
- Painel mais pesado para o banco (egress): nada lido em intervalo; filtro trabalha sobre o que já veio
  do mês sempre que der.

## 3. Como está hoje (o que a mudança toca)

- **Painel**: abas Dia a dia, Compras, Pagamentos, Funcionários, Vendas, Conferência, Notas fiscais;
  seletor de cliente e de mês; cada aba chama uma RPC `escritorio_*` (SECURITY DEFINER, checa
  `_escritorio_pode(p_tenant)`), cache por tenant|mês|aba.
- **Contas a pagar**: lista única no `app_data` chave `cantina2:contas` (pagar e receber juntas).
  `save('contas')` (core/dados.js) regrava a lista inteira; última gravação ganha. Escrevem nela
  `gestao/contas.js` e `gestao/notas-compra-nota.js` (compra cria contas a pagar). Campos usados:
  `id, tipo, descricao, categoriaId, fornecedorId, valor, vencimento, lancamento, documento,
  observacoes, pago, dataPagamento, valorPago, formaPagamento, contaOrigem, createdAt`.
  Contas antigas podem não ter `formaPagamento`.
- **Compras**: tabela `notas_entrada` no servidor; os pagamentos da compra são as contas a pagar
  criadas a partir dela.
- **Conferência**: tabela `payment_checks` (uma linha por pagamento), gravada só por
  `payment_checks_apply` (dono/admin), com `audit_log`.
- **Histórico**: `audit_log (tenant_id, at, actor_auth_uid, actor_role, actor_name, action, entity,
  entity_id, meta)`.
- **Acesso do escritório**: `escritorios`, `escritorio_membros`, `escritorio_clientes
  (escritorio_id, tenant_id, ativo, ...)`. Tela do dono em `sistema/escritorio-dono.js`.

## 4. Jeitos considerados (contas a pagar)

1. **Servidor junta conta por conta (escolhido).** Uma função no servidor aplica mudanças por `id`
   dentro do bloco `cantina2:contas`, travando a linha do `app_data` durante a troca. Aparelhos e
   escritório mandam só o que mudou. Relatórios, DRE e painel continuam lendo o mesmo bloco.
2. Tabela própria para contas. Mais limpo, mas reescreve Contas, relatórios, DRE e painel de uma vez;
   risco alto com o estabelecimento em produção.
3. Edições do escritório guardadas à parte e aplicadas por cima ao mostrar. Cada tela teria de lembrar
   de aplicar; fácil esquecer uma.

O dono deixou a escolha do como com o Claude; escolhido o 1.

## 5. Desenho

### 5.1 Contas: gravação por conta (vale para todos)

- Nova RPC `contas_aplicar(p_tenant text, p_mudancas jsonb)` (SECURITY DEFINER). `p_mudancas` é uma
  lista de `{op:'salvar', conta:{...}}` ou `{op:'excluir', id}`. Dentro de uma transação:
  `select ... for update` na linha `app_data (tenant, 'cantina2:contas')`, aplica cada mudança por `id`
  (salvar = substitui a conta inteira ou acrescenta; excluir = remove), grava e devolve a lista nova.
  Cada conta salva ganha `atualizadoEm` (hora do servidor) e `atualizadoPor`.
- Quem pode: equipe do estabelecimento com a mesma regra de escrita do `app_data` de hoje, ou membro de
  escritório com `_escritorio_pode_editar(p_tenant)` (seção 5.4).
- No site, `save('contas')` passa a calcular a diferença entre a lista em memória e a última lista vinda
  do servidor (por `id` e conteúdo) e manda só essas mudanças para `contas_aplicar` (no molde de
  `pushStockMovements`/`movimentosBase`). A resposta substitui `state.contas` e a base.
- Antes de abrir Financeiro › Contas e antes de salvar, o site relê o bloco (uma leitura, sem
  intervalo), para mostrar as mudanças do escritório.
- Sem internet: a mudança entra na fila do disco como hoje e sobe depois pela mesma RPC.
- Conflito (mesma conta mudada no aparelho e no escritório): ganha a última gravação daquela conta; o
  histórico guarda as duas.

### 5.2 Painel: barra de filtro e abas

- Barra fixa abaixo das abas: Período (Hoje, Ontem, 7 dias, Mês, De/Até), Forma, Caixa. O período
  pode atravessar meses (no máximo 62 dias); as RPCs passam a receber `p_de date, p_ate date` no lugar
  do mês (mantendo o mês como atalho). Forma e Caixa filtram no navegador o que veio.
- Ao trocar de aba o filtro fica.
- **Dia a dia**: no alto, quadros "Entrou · total" por forma (vendas e fiado recebido do período, mesma
  regra da aba Vendas) e "Saiu · total" por forma (contas pagas, saídas do caixa e compras pagas);
  abaixo, os caixas fechados como hoje e a lista de contas pagas (Pago em, Descrição, Forma, Categoria,
  Valor, Editar).
- **Pagamentos**: coluna Forma nas contas pagas; Editar em cada linha.
- **Compras**: Editar em cada compra (fornecedor, emissão, observação) e nas contas dela.
- **Conferência**: com a chave ligada, cada linha ganha a troca de situação (A conferir, Confirmado,
  Não recebido + observação), igual à tela do estabelecimento.
- Contas sem forma aparecem com "Sem forma" para o escritório completar.
- Botão **+ Nova conta a pagar** no Dia a dia e em Pagamentos (chave ligada).
- Com a chave desligada nada disso aparece; o selo no topo diz "Só consulta".

### 5.3 Janela "Editar conta" (molde `openModal`, faixa roxa e rodapé)

Campos: Descrição, Fornecedor, Categoria, Grupo do DRE (vem da categoria), Valor, Vencimento, Pago
(sim/não), Pago em, Valor pago, Forma de pagamento (lista das formas do estabelecimento + Boleto),
Pago com a conta (contas bancárias), Documento, Observação. Rodapé: Cancelar · Excluir (só conta
lançada manualmente, não a de compra) · Salvar. Linha embaixo: "Fica registrado: <nome> (escritório),
com o valor antigo."

### 5.4 Chave do dono e permissão

- `escritorio_clientes` ganha `pode_editar boolean not null default false`.
- Tela do dono (Escritório de contabilidade): por escritório, chave "Escritório pode editar" (texto:
  "Contas a pagar, compras e conferência. Vendas e caixa continuam só leitura.") e botão "Ver o que o
  escritório mudou (N)", que lista o histórico do escritório (data, pessoa, o quê, antes → depois).
- RPC `escritorio_cliente_pode_editar(p_escritorio uuid, p_ligado boolean)`, só o dono do tenant.
- `_escritorio_pode_editar(p_tenant)`: membro ativo de escritório com vínculo ativo e `pode_editar`.
  A equipe Commandah (leitura) nunca edita.

### 5.5 Escrita do escritório

- Contas: pela mesma `contas_aplicar`.
- Conferência: `escritorio_conferencia_aplicar(p_tenant, p_keys, p_status, p_note)` reaproveitando a
  regra de `payment_checks_apply`.
- Compras: `escritorio_compra_salvar(p_tenant, p_chave, p_campos)` só para fornecedor, emissão e
  observação de `notas_entrada`.
- Toda escrita do escritório grava `audit_log` com `tenant_id` explícito, `actor_role='escritorio'`,
  `actor_name` = nome do membro + escritório, `entity` ('conta' | 'conferencia' | 'compra'),
  `entity_id`, `meta {antes, depois}`.

## 6. Restrições

- Sem build e scripts clássicos (CLAUDE.md); tokens e moldes da skill padrao-commandah; Central de
  Ajuda e Novidades no mesmo PR.
- Migrations aplicadas em produção antes do merge, só com o "sim" do dono.
- Isolamento entre estabelecimentos: teste de isolamento no CI para as RPCs novas.
- Publicação: sistema às 07:00 pelo robô, salvo o dono mandar publicar.

## 7. Testes (bancada)

- Escritório com chave desligada: não vê Editar e a RPC recusa.
- Chave ligada: edita forma de uma conta paga; um aparelho do estabelecimento com a lista velha salva
  outra conta; a correção do escritório continua lá.
- Dois aparelhos criam contas ao mesmo tempo: as duas ficam.
- Filtro: Hoje, 7 dias atravessando o mês, forma Pix, caixa 2; totais Entrou/Saiu batem com a aba Vendas.
- Histórico: cada edição gera linha no `audit_log` e aparece em "Ver o que o escritório mudou".
- Outro escritório / outro tenant: recusado.
- Fotos 1366 e 390, claro e escuro.

## 8. Deixado para quem constrói

- Formato exato da diferença por conta no site (comparação por JSON da conta).
- Quantas mudanças por chamada (limite sugerido 200).
- Ordem das fatias de entrega (sugestão: 1 gravação por conta; 2 filtro e Dia a dia; 3 chave do dono e
  edição de contas; 4 conferência e compras).
