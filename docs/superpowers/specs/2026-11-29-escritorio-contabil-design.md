# Escritório contábil, taxa da maquininha e trava do mês — desenho

29/11/2026. Pedido do dono: "deixar a parte contábil redonda" — o escritório recebe tudo pronto e a dona fecha o mês vendo o dinheiro e o estoque baterem.

## Por quê

Hoje a dona do clube manda **todo dia** pelo WhatsApp ao escritório: foto de cada nota de mercadoria que chegou, tudo o que foi comprado sem nota, a forma de pagamento de cada compra e o fechamento de caixa. Os cupons de venda vão **uma vez por mês**. O escritório lança tudo no sistema contábil deles (compras, tudo que foi pago, pagamento de funcionário, vendas) e concilia as vendas com o estoque, que a dona conta no fim do mês.

Isso é manual, depende da dona lembrar e não deixa rastro do que o escritório já lançou. O Commandah já guarda quase tudo (compras com e sem nota, caixa, contas, conferência de Pix/cartão, NFC-e, movimentação de estoque), mas espalhado em telas que só o pessoal do clube abre.

Sucesso: a dona lança cada compra no sistema na hora em que chega (foto do recibo ou XML) e para de mandar foto por WhatsApp; o escritório abre a própria página, vê o dia a dia, marca o que lançou, e no fim do mês recebe o inventário contado e o mês travado.

## Metas

1. **Página do escritório** (`commandah.com.br/?escritorio`): o escritório entra com conta própria, escolhe o cliente e vê compras, pagamentos, caixa, vendas, conferência, inventário e arquivos do mês; marca "conferido" (Pix/cartão/vale) e "lançado na contabilidade" (compras e contas).
2. **Taxa da maquininha**: percentual e prazo por forma de pagamento; DRE com a linha "Taxas de cartão"; Conferência mostra o líquido esperado no banco.
3. **Inventário do mês**: a dona registra a contagem física; o sistema mostra por insumo saldo inicial, entradas, saídas, perdas, calculado, contado, diferença e valor de custo.
4. **Trava do mês**: lista de pendências → a dona fecha → nada com data daquele mês muda; só a conta dona reabre, com motivo registrado.

## Não metas

- Envio automático por WhatsApp ou e-mail (opções A e C, descartadas pelo dono).
- Integração direta com o sistema contábil do escritório (exportação para Domínio, Alterdata etc.). O escritório continua lançando no sistema deles; a página só entrega os dados e guarda as marcações.
- Folha de pagamento. "Pagamento de funcionário" é o que já existe: saída do caixa com esse tipo e "Descontado do salário" no fiado.
- Conciliação automática com extrato bancário (OFX).
- Taxa por bandeira ou por parcela. Fica para depois se algum cliente pedir.

## Anti-metas (falha mesmo se funcionar)

- O escritório conseguir ler qualquer coisa além do que a página mostra (cadastro de usuários, PINs, sócios com dados pessoais, configurações, tokens). A auditoria de 11/11 e o pedido de revisão de segurança tornam isto inegociável.
- O escritório conseguir **alterar** dado do clube (venda, conta, caixa, estoque). Ele só marca.
- A trava ser só visual (bloquear no aparelho e o banco aceitar).
- Fechar o mês deixar o clube sem conseguir operar o dia (a trava vale só para datas do mês fechado).

## Restrições do projeto

- Dados do clube ficam em parte em tabelas (`sales`, `member_debt_entries`, `cash_turnos` — só o turno atual de cada caixa, reaproveitado —, `cash_cofre`, `notas_entrada` — datas `emissao`/`criada_em`, pagamento em `pagamento_contas` ligado a `cantina2:contas` —, `payment_checks` — só as marcas, chave `venda:<id>:<método>:<n>` / `parcial:<id>` / `fiado:<id>`, sem data —, `nfce_notas`) e em parte em blocos `app_data` por chave (`cantina2:contas`, `cantina2:cashHistory`, `cantina2:cashMovements`, `cantina2:stockMovements`, `cantina2:insumos`, `cantina2:paymentMethods`, `cantina2:settings`), cada bloco um array jsonb inteiro gravado pelo aparelho.
- A Conferência hoje é calculada no aparelho (`gestao/conferencia.js`, `chaveDoPagamento`, +1000 no índice a cada reabertura); o servidor só guarda as marcas.
- `dono_sessao_ok()` só checa aal2; "é o dono" exige também `exists tenant_owners where user_id = auth.uid()`.
- `convite_criar` só roda pelo CLI, o convite é um código sem e-mail, e a função `cadastro` sempre cria estabelecimento: não serve ao escritório.
- Notas de compra ainda não estão liberadas para nenhum estabelecimento (`notas_entrada_config.liberada`).
- Precedente do acesso: Centro de controle (`?controle`) — página antes do PIN, sessão de uma conta Auth própria, tabela de autorização (`plataforma_operadores`) e funções `security definer` com `search_path ''`; `dono_sessao_ok()` exige aal2 quando a conta tem TOTP.
- Cadastro público desligado no Auth; contas novas nascem por convite (`convite_criar` / função `cadastro`).
- Site no GitHub Pages; CSP ainda com `unsafe-inline`.
- Migrations, deploy e merge só com "sim" do dono no chat.
- Toda publicação ganha entrada em `NOVIDADES` (`sistema/novidades.js`).

## Abordagens consideradas (página do escritório)

1. **Perfil "escritório" dentro do sistema** — o escritório entra como um colaborador com menu reduzido e usa as telas atuais. Rápido, mas a leitura dos blocos `app_data` é por bloco inteiro: dar leitura ao escritório expõe `cantina2:users`, `cantina2:settings` etc., ou exige política por chave em cada bloco, frágil. Descartada.
2. **Página própria com acesso só por funções do servidor** — o escritório não tem `select` em nenhuma tabela; cada dado vem de uma função `security definer` que devolve só o necessário, e cada marcação é uma função que grava quem e quando. **Escolhida pelo dono (29/11).**
3. (Envio diário por WhatsApp / e-mail — fora, ver Não metas.)

Taxa e trava tinham um caminho sensato cada (abaixo).

## Desenho

### 1. Acesso do escritório

- Tabela nova `escritorios` (id, nome, criado_em) e `escritorio_membros` (escritorio_id, auth_uid, nome, ativo) — um escritório pode ter mais de uma pessoa.
- Tabela `escritorio_clientes` (escritorio_id, tenant_id, ativo, convidado_por, convidado_em, removido_em): ligação feita **pelo dono do estabelecimento**.
- Convite (mecanismo NOVO, não o `convite_criar`): o dono, em Configurações › Contabilidade, gera um **código de convite do escritório** (uso único, vence em 7 dias, preso ao estabelecimento) e manda ele mesmo ao escritório. O escritório abre `?escritorio` e: sem conta, cria a conta com e-mail/senha + o código (função nova, `--no-verify-jwt`, com Turnstile como o cadastro); com conta, entra e cola o código. A ligação só nasce quando o escritório usa o código: o dono nunca descobre se um e-mail tem conta e nunca liga conta alheia sem aceite. Call do Claude: conta de escritório não pode ser dona nem colaboradora de estabelecimento (a função recusa), para `current_tenant_id` nunca resolver para ela. O dono pode remover a ligação a qualquer hora.
- **2FA obrigatório**: o escritório só vê dados com sessão aal2. Na primeira entrada, a página obriga a cadastrar o TOTP (mesmo fluxo da conta dona). Função `escritorio_sessao_ok()` = membro ativo **e** aal2.
- Função `escritorio_tenants()` devolve os clientes ligados e ativos. Toda função de dados recebe `p_tenant` e confere `exists escritorio_clientes ativo` para o `auth.uid()` — nunca confia no tenant vindo do aparelho sem essa checagem.
- Entrada: `commandah.com.br/?escritorio` abre a tela de login (e-mail/senha → TOTP), antes e fora do PIN, como o `?controle`. Sem item no menu lateral do clube.

### 2. O que a página mostra

Seletor de cliente no topo (quando houver mais de um) e de mês. Seções:

| Seção | Fonte | Escritório marca |
|---|---|---|
| **Dia a dia** | por dia: fechamento de cada caixa (`cantina2:cashHistory`; `cash_turnos` só tem o turno atual), compras do dia, contas pagas no dia, saídas do caixa | — |
| **Compras** | `notas_entrada` (com nota e `sem_nota`): fornecedor, valor, forma e data de pagamento (de `pagamento_contas` → `cantina2:contas`), foto do recibo ou XML | **Lançado na contabilidade** (marca do escritório, camada nova — ver abaixo) |
| **Pagamentos** | `cantina2:contas` pagas no mês (categoria, Grupo DRE, valor, data) + saídas manuais do caixa (sangria, pagamento de funcionário, outro pagamento) | **Lançado na contabilidade** (novo, por conta/saída) |
| **Funcionários** | saídas do caixa tipo pagamento de funcionário + "Descontado do salário" do fiado, por pessoa | junto de Pagamentos |
| **Vendas** | totais por dia e por forma de pagamento, pelo dia do pagamento (mesma regra de `receiptEntries`); NFC-e autorizadas/canceladas do mês | — |
| **Conferência** | linhas montadas **no servidor** (reescrever em SQL a lógica de `gestao/conferencia.js`, com as mesmas chaves de `payment_checks`, vendas + recebimentos de fiado), com o líquido esperado (taxa) | **Conferido / não recebido** (mesma regra da tela atual) |
| **Inventário** | inventário do mês (seção 4), quando a dona tiver contado | — |
| **Arquivos do mês** | um botão: .zip com planilha do mês, XMLs de venda (produção), XMLs de compra e compras sem nota (fotos) | — |

Situação do mês no topo: "Aberto" ou "Fechado em dd/mm por Fulana" — o escritório sabe quando pode lançar o mês inteiro.

Marcações do escritório ficam numa **tabela própria** `escritorio_marcas` (tenant_id, tipo `compra`|`conta`|`saida_caixa`, ref, marcado_por, marcado_em, obs, desmarcado_em), camada separada da etapa `contabilidade_*` atual de `notas_entrada`, que continua sendo da dona. Assim a marca do escritório **não tranca** a correção pela dona (hoje `contabilidade_em` preenchido faz `notas_entrada_sem_nota_salvar`/`_excluir` recusarem). Call do Claude: se a dona corrigir algo já marcado, a marca cai sozinha e o item volta para "A lançar" com o aviso "alterado depois do lançamento em dd/mm". O escritório pode desmarcar enquanto o mês estiver aberto; tudo fica no histórico. A dona vê nas telas atuais (Notas de compra, Contas, Conferência) "Lançado pelo escritório em …". A Conferência usa as marcas que já existem em `payment_checks`, gravadas por função nova que aceita o escritório.

### 3. Taxa da maquininha

- Em Formas de Pagamento (`cantina2:paymentMethods`), cada forma ganha `taxaPct` (número, ex.: 1,99) e `prazoDias` (inteiro, ex.: 1 ou 30). Ausente = 0 / 0. Os campos aparecem em toda forma que não é dinheiro, fiado nem salário ("Pix" e "Pix CNPJ" têm o mesmo `tipo:'pix'` em `core/formas.js`; o Pix CNPJ simplesmente fica com 0).
- A taxa é **guardada no pagamento** na hora (percentual da forma naquele momento), na venda **e no recebimento de fiado** (`member_debt_entries`, campo novo), para que mudar a taxa depois não reescreva o passado e o líquido da Conferência fique completo.
- DRE ganha a linha **Taxas de cartão** (despesa financeira), soma de valor × taxa dos pagamentos do período (vendas e fiado).
- Conferência mostra por lançamento: bruto, taxa, **líquido esperado** e data prevista (dia do pagamento + prazo). É isso que o escritório confere contra o extrato.
- Planilha do contador ganha as colunas taxa e líquido.

### 4. Inventário do mês

- A contagem de estoque já existe na tela de insumos (movimento `type:'contagem'`). Passa a ter um modo **"Inventário de fim de mês"**: a dona escolhe o mês, a tela lista todos os insumos ativos com o saldo calculado e um campo "contado"; pode salvar pela metade e continuar.
- Ao concluir, grava um registro de inventário (mês, quem contou, quando, por insumo: calculado, contado, custo unitário) e lança o ajuste da diferença como movimento de estoque com motivo "Inventário mm/aaaa", **datado do último dia do mês** (call do Claude: é o estoque final que o escritório usa no CMV). Por isso o inventário só pode ser concluído com o mês ainda aberto, e "inventário não concluído" é pendência do fechamento.
- Relatório por insumo: saldo inicial (inventário do mês anterior ou saldo no dia 1), entradas (compras), saídas por venda (ficha técnica), perdas e outros ajustes, calculado, contado, diferença em quantidade e em R$ ao custo. Total do estoque final ao custo — é o número que o escritório usa para o CMV.
- Insumo sem custo aparece marcado "sem custo" (não some do total silenciosamente).

### 5. Trava do mês

- Tabela `meses_fechados` (tenant_id, mes `date` dia 1, fechado_em, fechado_por, reaberto_em, reaberto_por, motivo_reabertura) com histórico (reabrir não apaga a linha; fechar de novo cria outra).
- **Lista de pendências** antes de fechar (Financeiro › Fechar o mês):
  - caixa do mês ainda aberto;
  - venda do mês sem NFC-e autorizada (com emissão automática ligada);
  - nota de compra do mês sem "Conferida";
  - Pix/cartão/vale sem conferência;
  - conta do mês vencida sem baixa;
  - inventário do mês não concluído.
  As pendências avisam mas não impedem (decisão da dona); o fechamento registra quantas havia.
- Fechar e reabrir: só a **conta dona** (`exists tenant_owners where user_id = auth.uid()` **e** `dono_sessao_ok()`), reabrir exige motivo. Ambos vão para `audit_log`.
- **A trava vale no banco**, não só na tela:
  - tabelas (`sales`, `member_debt_entries`, `cash_cofre`, `notas_entrada`, `payment_checks`): gatilho `before insert/update/delete` recusa quando a data contábil cai num mês fechado. `cash_turnos` fica de fora (só o turno atual; o histórico protegido é `cantina2:cashHistory`). `payment_checks` acha a data pela venda/fiado da chave;
  - blocos `app_data` (`cantina2:contas`, `cantina2:cashHistory`, `cantina2:cashMovements`, `cantina2:stockMovements`): gatilho na gravação do bloco compara o array antigo com o novo e recusa se algum elemento com data em mês fechado foi incluído, alterado ou removido.
  - Data contábil (call do Claude): **cada pagamento pela própria data (`p.at`)**, como a Conferência, e não `closedAt||openedAt` da venda. Numa venda, o gatilho recusa só se algum pagamento datado em mês fechado foi incluído, alterado ou removido; comanda aberta em março e paga em abril passa normal, e o parcial pago em março fica protegido. Fiado e caixa pelo lançamento; fechamento de caixa pela hora do fechamento; conta pela data de pagamento; nota de compra pela `emissao`.
  - Exceções que sempre passam: anonimização da LGPD (as funções de `20261119…`/`20261120…` ligam um sinal de sessão que o gatilho respeita) e os campos fiscais da venda (NFC-e emitida depois para venda do mês).
  - Venda feita sem internet que sincroniza depois do fechamento com pagamento no mês fechado: **aceita** (decisão do dono, 29/11), marcada "entrou depois do fechamento", com aviso para a dona e na página do escritório. Nenhuma venda real se perde.
- O aparelho mostra a recusa com texto claro ("Março/2027 está fechado. Peça à conta dona para reabrir.") em vez de erro técnico.
- Recebimento de fiado antigo num mês aberto continua normal (a data do pagamento é a de hoje).

## Pré-requisito

- Notas de compra liberadas no clube (`notas_entrada_liberar`, modo XML à mão / compra sem nota, busca automática desligada até a virada). Sem isso a dona não lança compras e a página do escritório fica vazia. [PERGUNTA AO DONO: liberar já?]

## Decidido pelo dono

- Página própria (caminho 2), não perfil dentro do sistema e não envio por WhatsApp/e-mail.
- O escritório marca conferência e contabilidade.
- A dona conta o estoque; o escritório cruza vendas com estoque.
- Taxa da maquininha e trava do mês entram neste projeto.

## Calls do Claude (o dono pode mudar)

- Escritório atende vários clientes; o dono convida e remove.
- 2FA obrigatório para o escritório.
- Taxa por forma de pagamento (não por bandeira/parcela), guardada na venda.
- Pendências avisam mas não impedem fechar.
- Só a conta dona fecha e reabre.
- Escritório pode desmarcar enquanto o mês está aberto.
- Convite por código de uso único que o dono manda; conta de escritório não pode ser dona/colaboradora.
- Marca do escritório em tabela própria; correção da dona derruba a marca com aviso.
- Taxa também no recebimento de fiado; campos em toda forma que não é dinheiro/fiado/salário.
- Ajuste do inventário datado do último dia do mês.
- Data contábil = data de cada pagamento; LGPD e campos fiscais passam pela trava.

## Para o construtor decidir

- Ordem de entrega sugerida (cada etapa publicável sozinha): 1) taxa da maquininha; 2) acesso do escritório + página só leitura; 3) marcações do escritório; 4) inventário do mês; 5) trava do mês (por último, porque mexe em gatilho de tudo).
- Forma do gatilho de comparação dos blocos `app_data` e seu custo em blocos grandes.
- Onde guardar o registro de inventário (tabela nova recomendada, em vez de outro bloco `app_data`).
- Visual: padrão das telas novas (`.hub-status`, `.hub-trilha`).
- Testes: bancada `db/` para funções e gatilhos (inclusive "escritório de outro cliente recebe sem permissão" e "aal1 recebe sem permissão"), e2e para as telas.
