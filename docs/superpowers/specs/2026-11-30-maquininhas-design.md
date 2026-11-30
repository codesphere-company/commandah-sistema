# Cadastro de maquininhas — desenho

30/11/2026. Pedido do dono: o clube usa duas maquininhas, a laranjinha do Itaú (Rede) e a Stone, cada uma com a sua taxa. O sistema precisa ficar "configurado para todo tipo de maquininha", inclusive parcelado: "eles podem não usar, mas outras empresas usam".

## Por quê

A etapa 1 do escritório contábil (PR #402, 29/11) pôs taxa e prazo em cada **forma** de pagamento (Crédito, Débito, Pix). Esses valores ficam gravados no pagamento na hora (`taxaPct`, `prazoDias`) e alimentam:
- a linha "(-) Taxas de cartão" do DRE;
- o líquido e a data prevista da Conferência;
- a planilha do contador.

Com duas maquininhas, o "Crédito" da Rede e o da Stone têm taxas e prazos diferentes, e cada uma paga num extrato separado. Uma taxa por forma deixa o líquido e o DRE errados, e o escritório não consegue bater cada extrato.

**Sucesso:**
- O dono cadastra quantas maquininhas quiser, de qualquer marca, com as taxas do contrato.
- O caixa marca em qual maquininha passou e, no crédito, em quantas vezes.
- DRE, Conferência e planilha usam a taxa real daquela maquininha.
- O escritório filtra a Conferência por maquininha e confere contra o extrato de cada uma.

## Metas

1. **Cadastro** em Financeiro › Maquininhas. Cada maquininha tem:
   - nome livre (ex.: "Itaú laranjinha", "Stone");
   - CNPJ da credenciadora, opcional;
   - situação: ativa ou desativada;
   - taxa (%) e prazo (dias) para: débito; crédito à vista; crédito parcelado de 2x a 12x (taxa por número de parcelas e um prazo só para o parcelado); Pix pela maquininha; vale (alimentação/refeição).
   - Campo em branco = a maquininha não faz aquilo, e a opção não aparece no caixa.
2. **No recebimento**, quando a forma é de um tipo que passa na maquininha, o caixa escolhe a maquininha. No crédito, escolhe também à vista ou 2x–12x (só os números com taxa preenchida naquela maquininha).
3. **No pagamento** fica gravado, na hora: maquininha (id e nome), parcelas, `taxaPct` e `prazoDias` daquela combinação. Mudar a taxa depois não reescreve o passado (mesma regra da etapa 1).
4. **Conferência e planilha** ganham a coluna "Maquininha", e a Conferência ganha o filtro por maquininha. O DRE continua somando `taxaPct` (já fica certo com o retrato novo).

## Não metas

- Integração com a maquininha: TEF, API da Stone/Rede, ler a venda direto do aparelho, conciliação automática com o extrato. A escolha é manual.
- Taxa por bandeira (Visa × Master × Elo). Uma taxa por tipo e por número de parcelas.
- Antecipação calculada: quem antecipa preenche o prazo curto (ex.: 1 dia) e a taxa já com a antecipação.
- Prazo diferente por parcela. O parcelado tem um prazo só, informado pelo dono: quanto tempo até o dinheiro do parcelado cair.
- Enviar o CNPJ da credenciadora na NFC-e. O campo fica guardado para quando for preciso (ver "Calls do Claude").
- Pagamentos do cardápio digital e do totem pagos online: não passam na maquininha.

## Anti-metas (falha mesmo se funcionar)

- O caixa ficar mais lento. A meta é no máximo um toque a mais num pagamento de cartão: a escolha da maquininha. No crédito, mais um toque para as parcelas, que já vem em "À vista".
- Uma venda de cartão ficar sem maquininha quando há maquininha cadastrada para aquele tipo. Isso deixaria o líquido errado sem ninguém perceber.
- Mudar ou desativar uma maquininha mudar o que já foi gravado em vendas antigas.
- Quem não usa maquininha nenhuma (cadastro vazio) ver qualquer mudança no caixa. Sem maquininha, vale a taxa da forma, como hoje.

## Restrições do projeto

- Front sem build, scripts clássicos e globais (CLAUDE.md). `node scripts/bump-version.js` + checagens depois de mudar `assets/`.
- Formas de pagamento: `assets/js/core/formas.js` (`FORMAS_TIPOS`, `listaDeFormas`, `taxaDaForma`, `valorDaTaxa`, `liquidoDoPagamento`, `dataPrevista`). Tela em `assets/js/cadastros/formas-pagamento.js`, permissão `pagamentos`, menu Financeiro › Organização de Contas (`core/config.js:158`).
- A taxa é gravada hoje em **4 lugares de código**, que cobrem **5 telas** onde a maquininha é escolhida:
  1. fechamento da venda: `comDadosDaForma`, `vendas/pagamento.js:29`. Cobre balcão, delivery, comanda fechada no caixa e também a comanda fechada pelo **garçom** no celular (`gcBuildPayment` → `finalizeSale`, `pagamento.js:418`). A escolha do garçom é feita na tela dele, e o retrato passa por `comDadosDaForma`;
  2. pendência de fiado paga junto com a venda: `vendas/pagamento.js:324`;
  3. parcial da comanda: `operacao/cozinha.js:141`;
  4. recebimento de fiado: `gestao/financeiro.js:114`.
- Totem e cardápio digital criam a venda com `payments:[]`: quem recebe é o caixa, pelo ponto 1. Não existe tela que troque a forma de uma venda já fechada; só reabrir. A reabertura zera `payments` (vai para `reopenHistory`), e o caixa escolhe a maquininha de novo ao fechar.
- O construtor confere se `close_sale` guarda `payments` como jsonb livre ou tem lista de campos. Se tiver lista, os campos novos entram nela na mesma etapa.
- `member_debt_entries` tem `taxa_pct` e `prazo_dias` (migration 20261203000000). A maquininha do recebimento de fiado precisa de colunas novas (migration nova).
- Configurações por estabelecimento ficam em blocos `app_data` (ex.: `cantina2:paymentMethods`). O cadastro de maquininhas segue o mesmo padrão: bloco `cantina2:maquininhas`, salvo pela mesma via de `paymentMethods`.
- A chave da Conferência (`payment_checks`, `chaveDoPagamento`) **não muda**: a maquininha não entra na chave, então as marcas antigas continuam valendo.
- A Conferência do escritório montada no servidor (etapa 2, `escritorio_conferencia`, ainda não publicada) precisa devolver a maquininha também. Isso entra quando a etapa 2 estiver publicada.
- Migration, deploy e merge só com "sim" do dono. Novidade em `NOVIDADES`.

## Abordagens consideradas

1. **Maquininha como cadastro próprio, ao lado das formas.** As formas (Débito, Crédito, Pix...) continuam iguais. Depois de tocar numa forma que passa na maquininha, aparece a escolha da maquininha (e das parcelas no crédito). Mexe só nos 5 pontos que gravam a taxa. **Escolhida pelo dono (30/11).**
2. **Uma forma gerada por maquininha** ("Crédito Stone", "Débito Itaú"...). Aproveita tudo o que existe, mas com parcelado viram dezenas de botões no pagamento. Descartada.
3. **Botões do pagamento viram as maquininhas.** Muda a tela de pagamento e a ligação forma → código fiscal da NFC-e (`tPag`). Risco alto para o mesmo resultado. Descartada.

## Desenho

### 1. Cadastro

Bloco `cantina2:maquininhas`, um array. Cada item:

```
{ id, nome, cnpjCredenciadora|null, ativa:true,
  debito:{taxaPct,prazoDias}|null,
  credito:{taxaPct,prazoDias}|null,              // à vista
  parcelado:{ prazoDias, taxas:{ "2":pct, ..., "12":pct } }|null,
  pix:{taxaPct,prazoDias}|null,
  vale:{taxaPct,prazoDias}|null }
```

- **Tela** Financeiro › Maquininhas, permissão `pagamentos`, ao lado de Formas de Pagamento. Lista com nome, situação e um resumo das taxas. Editar abre um formulário com os blocos acima; cada bloco tem a chave "Esta maquininha faz [débito]".
- **Limites:** os mesmos da etapa 1. Taxa de 0 a 20% com 2 casas, aceitando "1,99". Prazo inteiro de 0 a 120 dias. CNPJ validado com 14 dígitos.
- **Desativar** (não apagar) tira a maquininha do caixa e mantém o histórico. Apagar só é permitido para uma maquininha que nunca foi usada em pagamento (call do Claude: o pagamento guarda o nome, então apagar não quebra relatório; a trava é só para evitar engano).

### 2. Quais formas passam na maquininha

Pelo **tipo** da forma (`FORMAS_TIPOS`):
- `debito` usa o bloco `debito`;
- `credito` usa `credito` (à vista) ou `parcelado`;
- `pix` (QR gerado a cada venda, tPag 17) usa `pix`;
- `vale_alimentacao` e `vale_refeicao` usam `vale`.

`pix_estatico` (Pix CNPJ), dinheiro, fiado, depósito, transferência e os outros tipos nunca pedem maquininha.

Uma forma passa na maquininha quando o tipo é um dos acima **e** existe pelo menos uma maquininha ativa com aquele bloco preenchido.

### 3. No recebimento (os 5 pontos)

Depois de escolher a forma e o valor, do jeito que já é feito hoje:
- **Escolha da maquininha:** uma fila de botões com as maquininhas ativas que fazem aquele tipo. Escolher uma é obrigatório para confirmar o pagamento. Se só uma maquininha faz aquele tipo, ela já vem marcada e não custa toque (call do Claude). A escolha não é lembrada de um pagamento para o outro (decisão do dono: escolher a cada venda).
- **Crédito:** escolhida a maquininha, aparece "À vista · 2x · 3x …", só com os números que têm taxa naquela maquininha. Padrão: À vista. Se a maquininha não tem à vista preenchido mas tem parcelado, o padrão é o menor parcelado.
- **Retrato no pagamento:** `{ maquininhaId, maquininhaNome, parcelas (1 = à vista), taxaPct, prazoDias }`. O parcelado usa `taxas[parcelas]` e `parcelado.prazoDias`.
- **Obrigatória em todos os pontos**, inclusive no recebimento de fiado e na pendência: a anti-meta vale para qualquer pagamento de cartão (call do Claude; quem recebe fiado em cartão está com a maquininha na mão).
- **Fallback:** forma de tipo de maquininha sem nenhuma maquininha ativa → comportamento atual (`taxaDaForma`), sem escolha, `maquininhaId` ausente.
- **Venda dividida** em vários cartões: cada pagamento tem a sua maquininha.
- **Celular do garçom:** mesma escolha, no mesmo passo em que ele escolhe a forma.

**Parcial da comanda:** o retrato é tirado na hora do parcial. Ao fechar a comanda, o parcial mantém a sua maquininha (mesma regra da taxa na etapa 1).

**Fiado e pendência:** colunas novas em `member_debt_entries`, gravadas e lidas como `taxa_pct`/`prazo_dias`:
- `maquininha_id text`;
- `maquininha_nome text`;
- `parcelas smallint`, com check de 1 a 12.

### 4. Onde aparece depois

- **Conferência** (tela do clube):
  - coluna "Maquininha" com "Stone · 3x" (nome + parcelas quando maior que 1); "—" sem maquininha;
  - filtro "Maquininha", ao lado do filtro de forma, com as opções: Todas, cada maquininha (inclusive desativadas que tenham pagamento no período) e "Sem maquininha" (vendas antigas e fallback). Com "Todas", o total geral continua como hoje;
  - pagamento estornado (`reversed`) não entra na soma, como no DRE e na Conferência atual;
  - o rodapé soma bruto, taxa e líquido do que está filtrado, que é o que o escritório compara com o extrato daquela maquininha.
- **Planilha do contador** (`accountantSheets` em `gestao/relatorios.js` e `conferenciaPlanilha` em `gestao/conferencia.js`): colunas "Maquininha" e "Parcelas" na aba de pagamentos/Conferência.
- **DRE:** sem mudança de fórmula (soma `valorDaTaxa(amount, taxaPct)`). O detalhe do mês pode separar as taxas por maquininha (call do Claude: só se couber sem refazer a tela).
- **Cupom/recibo impresso e NFC-e:** sem mudança nesta versão.

### 5. Formas de Pagamento × Maquininhas

Os campos de taxa por forma (etapa 1) continuam servindo de fallback para quem não cadastra maquininha. Na tela de Formas de Pagamento, uma forma de tipo de maquininha mostra o aviso "Com maquininha cadastrada, vale a taxa da maquininha".

## Decidido pelo dono (30/11)

- Cadastro de maquininhas que sirva para qualquer marca.
- O caixa escolhe a maquininha a cada venda (sem padrão por aparelho).
- Parcelado incluído (2x a 12x), mesmo que o clube não use.
- Caminho 1: maquininha ao lado das formas.

## Calls do Claude (o dono pode mudar)

- Vale-alimentação e vale-refeição também passam na maquininha, com uma taxa só para os dois.
- Uma maquininha só para aquele tipo vem marcada sozinha.
- Parcelado com um prazo só.
- CNPJ da credenciadora guardado, mas não enviado na NFC-e por enquanto: a nota de cartão sem esse grupo já é aceita em produção, e mexer na NFC-e tem risco próprio.
- Desativar em vez de apagar; apagar só maquininha nunca usada.
- Taxas por forma (etapa 1) ficam como fallback.
- Maquininha obrigatória também no recebimento de fiado e na pendência.
- Filtro com "Sem maquininha"; estornado fora da soma.
- Migration das colunas de `member_debt_entries` publicada **antes** do merge do front (mesma ordem da etapa 1). A leitura da Conferência (`conferencia.js:92`, `select` com lista fixa) ganha o mesmo tratamento de "coluna ainda não existe" que `dados-socios.js:198` já tem para `taxa_pct`, para o site não quebrar se a ordem falhar.

## Para o construtor decidir

- Visual da escolha da maquininha e das parcelas em cada um dos 5 pontos, no padrão das telas (`.hub-*`, botões grandes no celular do garçom).
- Como validar "maquininha obrigatória" em cada ponto sem duplicar código (um helper único que devolve o retrato ou `null` quando falta escolher).
- Ordem das etapas sugerida, cada uma publicável sozinha:
  1. cadastro + retrato no fechamento da venda + Conferência/planilha;
  2. parcial, fiado/pendência (migration) e garçom;
  3. Conferência do escritório no servidor (depois da etapa 2 do escritório publicada).
- Testes: bancada `../auditoria-2026-11-03` (e2e para os 5 pontos, a Conferência com filtro, o fallback sem maquininha e o parcelado).
