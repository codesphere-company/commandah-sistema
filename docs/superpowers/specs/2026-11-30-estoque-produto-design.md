# Estoque por produto — desenho

30/11/2026. Pedido da dona do clube: o produto está cadastrado e ela quer **colocar a quantidade que tem de cada produto no estoque**.

## Por quê

No Commandah o estoque fica no **insumo**. O produto só baixa estoque pela ficha técnica (lista de insumos). No clube hoje:
- 572 produtos;
- 0 insumos;
- nenhum produto com ficha técnica.

Não há onde digitar a quantidade de um produto. Montar insumo e ficha à mão para cada produto de revenda (picolé, lata, chips) é trabalho demais e confuso para ela.

**Sucesso:**
- A dona marca um produto como "controlar estoque" e digita quanto tem.
- Cada venda baixa 1. Entradas pelas Notas de compra somam.
- Ela começa de uma vez pelas categorias de revenda e digita as quantidades numa lista só.
- Recontar depois é na mesma lista.

## Decisões da dona (30/11)

- **A + B:** campo de estoque no próprio produto (A) e começo por categoria com uma lista de contagem (B).
- **Sem estoque, vende mesmo assim:** o estoque fica negativo, em vermelho, com aviso. A venda **nunca** trava por estoque de produto controlado.
- **Caminho 1:** por baixo, o sistema cria um insumo 1 para 1 por produto e liga na ficha técnica. Nada de um segundo sistema de estoque.

## Metas

1. **No cadastro do produto** (aba Estoque):
   - chave "Controlar estoque deste produto";
   - ligada, aparecem **Quantidade em estoque** e o **Estoque mínimo** (que já existe);
   - salvar cria ou atualiza o insumo do produto e a ficha `[{insumoId, qty:1}]`.
2. **Tela "Contagem de estoque"** em Produtos:
   - escolher categorias (com a quantidade de produtos simples de cada uma);
   - "Controlar estoque destas categorias" liga o controle em todos os produtos simples delas que ainda não têm ficha, com estoque 0;
   - lista: produto, categoria, estoque atual, campo "contado";
   - **Salvar contagem** grava tudo de uma vez como **ajuste de inventário** (um movimento por produto alterado, com antes, depois e quem fez);
   - filtro por categoria, busca por nome e "mostrar só negativos/baixos".
3. **Vender sem estoque:** produto controlado com estoque ≤ 0 continua vendável em todas as telas (caixa, garçom, Novo Pedido, cardápio digital, totem). O estoque fica negativo.
4. **Mostrar o negativo:**
   - em Produtos e na Contagem, o estoque negativo fica em vermelho e o abaixo do mínimo com a etiqueta "Estoque baixo";
   - o insumo do produto aparece em Insumos com a etiqueta "do produto".

## Não metas

- Produto **com tamanhos** ou **combo**: fica fora do controle automático (cada tamanho baixa coisas diferentes). Chave desabilitada com a dica "Para produto com tamanhos, use a ficha técnica de cada tamanho."
- Produto que **já tem ficha técnica** (prato com insumos): a chave não aparece; ele segue como hoje.
- Contagem por código de barras ou leitor.
- Alerta por WhatsApp de estoque baixo.
- Mudar a regra dos insumos de receita: continuam bloqueando a venda quando falta, como hoje.

## Anti-metas (falha mesmo se funcionar)

- A venda travar por falta de estoque de produto controlado, em qualquer tela.
- A dona precisar entender "insumo" ou "ficha técnica" para usar.
- Ligar o controle apagar ou mudar a ficha de um produto que já tinha uma.
- Contagem salva pela metade sem avisar (gravou parte e falhou o resto).
- Duas pessoas contando ao mesmo tempo e uma apagar a contagem da outra sem saber.

## Restrições do projeto

- JS puro, scripts globais, sem build (CLAUDE.md). `bump-version`, `check-app`, `check-load-order`.
- O estoque dos insumos fica no bloco `app_data` `cantina2:insumos`. A baixa da venda é a RPC `consume_insumos` (tudo ou nada, trava a linha); a devolução é `restore_insumos`. Última definição em `supabase/migrations/20261108000000_perfil_garcom.sql:545`.
- Os pontos que hoje travam a venda por estoque:
  - `consume_insumos` (servidor);
  - `canFulfillItems` (`operacao/cozinha.js:23`) e o cardápio digital (`cardapio-pedidos.js:89`, `cardapio.js:165/171`);
  - produto "esgotado" no garçom (`garcom.js:267`) e no Novo Pedido (`comandas.js:400`);
  - recusa ao adicionar (`comandas.js:430`).
- A gravação do estoque no aparelho passa por `pushInsumos` (merge com o servidor) e os movimentos por `state.stockMovements`.
- As Notas de compra já criam produto com insumo 1 para 1 (`gestao/notas-compra-nota.js:404`): é o mesmo padrão, e a entrada da nota soma no insumo.
- Migration, merge e deploy só com o "sim" do dono. Novidade em `NOVIDADES`.

## Abordagens consideradas

1. **Insumo automático 1 para 1, ligado pela ficha técnica.** Reaproveita baixa no servidor, cancelamento, notas de compra e relatórios. Muda só a regra do negativo. **Escolhida pela dona (30/11).**
2. **Campo de estoque direto no produto.** Exigiria refazer baixa, devolução, notas, relatórios e histórico só para o produto: dois sistemas de estoque. Descartada.

## Desenho

### 1. Insumo do produto
- Campos novos no insumo: `produtoId` (o produto dono) e `vendeSemEstoque: true`.
- Nome, unidade e estoque mínimo vêm do produto. A unidade é "un", ou a medida do produto, se tiver.
- O custo por unidade vem do "Preço de custo" do produto (`manualCost`), para o DRE continuar igual.
- Renomear o produto renomeia o insumo.
- **Desligar o controle:** tira a ficha do produto, mantém o insumo (com `produtoId`) e o histórico, e o insumo some da Contagem. Religar reaproveita o mesmo insumo.
- **Apagar o produto:** o insumo do produto fica, marcado como pausado, para não quebrar o histórico.

### 2. Servidor: negativo para `vendeSemEstoque`
- Migration nova recria `consume_insumos` a partir da última definição. Na 1ª passada, insumo com `vendeSemEstoque = true` não entra em `v_missing`; a baixa desconta mesmo ficando negativo.
- `restore_insumos` não muda (só soma).
- Insumo sem a marca segue tudo ou nada.

### 3. Aparelho: nada trava
- `canFulfillItems`, `productAvailable` e as marcas de "esgotado" ignoram a falta quando todos os insumos que faltam têm `vendeSemEstoque`.
- O produto controlado com estoque ≤ 0 **não** aparece como esgotado.

### 4. Cadastro do produto (aba Estoque)
```
[x] Controlar estoque deste produto
    Quantidade em estoque  [ 48 ]     Estoque mínimo [ 12 ]
    Cada venda baixa 1. Entradas pelas Notas de compra somam.
```
- Mudar a quantidade aqui grava um **ajuste de inventário** (antes, depois, quem).
- Na tela, a quantidade mostrada é a do servidor (o mesmo merge de `pushInsumos`).

### 5. Contagem de estoque (Produtos › Contagem de estoque, permissão `insumos`)
```
Categorias: [x] SORVETE (203)  [x] DOCES (54)  [ ] PORCOES (24) ...   [Controlar estoque destas categorias]
Buscar [______]   Categoria [Todas v]   [ ] Só negativos e baixos
Produto              Categoria   No sistema   Contado
Picolé Limão         SORVETE          12      [  30 ]
Coca lata            REFRIGERANTE     -3      [     ]
                                         [Salvar contagem (2 alterados)]
```
- "Contado" vazio = não mexe naquele produto.
- Salvar grava num movimento só: o estoque de cada produto contado vira o número digitado.
- Venda que aconteceu durante a contagem e entre a abertura da tela e o salvar: vale o contado (é o que tem na prateleira). Essa regra é escrita na tela, numa linha.
- Gravar tudo ou nada: se falhar, nada muda, aparece o aviso e os números digitados ficam na tela.

### 6. Telas que mostram
- **Produtos:** a coluna Estoque mostra o número do insumo do produto; vermelho se negativo; etiqueta "Estoque baixo".
- **Insumos:** o insumo do produto aparece com a etiqueta "do produto"; editar abre o produto.
- **Relatórios** "Entradas e Saídas" e "Posição por Data": funcionam sem mudança (são insumos).

## Calls do Claude (a dona pode mudar)

- Só produto simples sem ficha entra; tamanhos, combo e produto com ficha ficam fora.
- Contagem como ajuste de inventário, com "contado vazio = não mexe".
- Desligar o controle não apaga o insumo nem o histórico.
- O custo do insumo vem do preço de custo do produto.
- Permissão da Contagem: a mesma de Insumos (`insumos`).

## Respostas da revisão do construtor (30/11)

- **Tamanho do bloco `cantina2:insumos`:** fica no mesmo bloco. Ele é lido só na abertura (todas as chaves do `STORE`; não há poll de insumos), e a baixa (`consume_insumos`) devolve só os movimentos. Estimativa: ~400 produtos de revenda × ~200 bytes ≈ 80 KB a mais na abertura. Call do Claude: o plano mede o bloco com os 572 produtos simulados na bancada; se passar de 150 KB, para e volta para a dona antes de seguir.
- **Venda por peso e produto com medida:** ficam fora do controle automático, como tamanhos e combo (a baixa seria a quantidade vendida, não 1). Call do Claude.
- **Outro ponto do servidor que confere estoque:** só `consume_insumos`. As notas de compra (`20261128*`) só somam pelo `insumos_apply`. O cardápio digital e o totem conferem no navegador (`canFulfillItems`) e a baixa é o `consume_insumos` do caixa que aceita o pedido.
- **Aparelho antigo:** `pushInsumos` manda o insumo inteiro (`insumos_apply` com `p_upserts`), então os campos novos não se perdem. Mas o JS antigo trava a venda quando o estoque chega a 0. Por isso, ordem obrigatória: migration, merge, **recarregar os aparelhos do clube**, e só então ligar o controle. O HANDOFF e a novidade dizem isso.
- **Contagem e campo do cadastro gravam valor absoluto:** o número digitado vira o estoque, nos dois lugares, como ajuste de inventário. O campo do cadastro também ganha a linha "O número digitado vira o estoque agora." Call do Claude.
- **Aviso de negativo:** só nas telas de gestão (Produtos, Contagem e Insumos). Nada muda em caixa, garçom e cardápio, porque a meta é não atrasar a venda. Call do Claude.

## Para o construtor decidir

- Onde gravar a marca "controlado" no produto: basta a ficha apontar para um insumo com `produtoId` igual ao do produto, ou guardar `estoqueProprio:true` no produto.
- Como gravar a contagem de várias quantidades de uma vez no servidor sem perder venda em andamento: uma RPC `ajustar_insumos` com trava na linha, ou o `pushInsumos` atual, se ele já resolver o conflito.
- Visual da Contagem no padrão das telas de gestão (`.hub-*`), sem rolagem lateral em 390 px.
- Testes na bancada `../auditoria-2026-11-03`: venda com estoque 0 vira −1 em caixa, garçom, Novo Pedido e cardápio; contagem; ligar/desligar; insumo de receita continua bloqueando.
