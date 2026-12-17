# Ver nota de compra (DANFE) e filtro de período livre no escritório — desenho curto

Data: 17/12/2026. Pedido do dono no chat; escolhas: caminho A (DANFE montado do XML) e visual B (folha DANFE na tela).
Maquetes: https://claude.ai/artifact/AomW4YdS34j5XbFXMxa6Eb (artboard B).

## Por quê
O escritório (Ana, Personalli) e o dono precisam conferir o conteúdo inteiro de uma nota de compra que chegou pela
SEFAZ e guardar/mandar uma cópia em PDF, sem pedir o papel ao fornecedor. No painel do escritório, o filtro de datas
precisa aceitar qualquer período (hoje: no máximo 62 dias) e valer também para as contas em aberto.

## Objetivos
1. **Ver nota** — em Notas de compra (sistema) e na aba Compras do painel do escritório, cada nota com XML ganha o
   botão "Ver nota", que abre a tela cheia no formato DANFE (maquete B): barra roxa-escura com "‹ Voltar",
   título "NF-e nº · fornecedor", botões **Baixar XML** e **Baixar PDF**; no meio, a folha branca A4 com emitente,
   DANFE nº/série, chave, protocolo, natureza, destinatário, duplicatas, cálculo do imposto, produtos e
   informações complementares.
2. **Baixar PDF** — sai a mesma folha, pelo navegador (janela de impressão com "Salvar como PDF"; CSS de impressão
   só com a folha, A4, sem barra). Nome sugerido: `NFe-<numero>-<fornecedor>.pdf` (pelo `<title>` do documento).
3. **Filtro livre no escritório** — De/Até sem o limite de 62 dias; atalhos de hoje continuam. Contas **em aberto**
   passam a seguir o período pela **data de vencimento** (com Forma, quando houver).

## Não objetivos
- Importar PDF à mão; guardar arquivo PDF no banco (não há storage; o PDF é gerado na hora).
- DANFE com selo oficial/código de barras idêntico ao da SEFAZ (a folha é nossa, com todo o conteúdo do XML).
- Copiar os menus Produtos/Financeiro/Relatórios/Caixa no escritório (pedido separado, em aberto).
- NFC-e de venda (já tem XML na aba Notas fiscais).

## Abordagens (decididas no chat)
- **A (escolhida):** montar a folha a partir do XML já salvo em `notas_entrada.xml`. Sem serviço novo, sem custo,
  vale para as notas antigas.
- B: pedir o PDF à Brasil NFe e guardar em storage — descartada (depende de recurso não confirmado, storage novo).
- Visual: B (folha DANFE) entre 4 (A janela, C gaveta, D cartões).

## Como
**Leitura do XML**
- Sistema: `supabaseClient.from('notas_entrada').select('xml,origem').eq('chave', chave).single()` só ao clicar
  (RLS do estabelecimento já vale; a lista não passa a carregar o XML).
- Escritório: a RPC que já existe `escritorio_compra_arquivo(p_tenant, p_nota)` (devolve `{ xml, recibo }`, exige
  `_escritorio_pode`) — achado na hora do plano; **sem migration** e sem mudança no isolamento.
- Nota `sem_nota` (recibo) ou sem XML: sem botão.

**Montagem (navegador)**
- Arquivo novo de área compartilhada (ex.: `assets/js/fiscal/danfe.js`), carregado antes de `notas-compra.js` e
  `escritorio.js`: `danfeLer(xml)` com `DOMParser` (campos de `ide`, `emit`, `dest`, `cobr/dup`, `total/ICMSTot`,
  `det/prod` + `imposto`, `infAdic`, `protNFe/infProt`) e `danfeHtml(nota)` → a folha. Todo texto passa por `h()`.
  XML inválido → aviso "Não deu para ler esta nota" e botão Baixar XML continua.
- Tela: camada de tela cheia comum aos dois lugares (`danfeAbrir(xml)`), Voltar/Esc fecham.
- Baixar XML: o mesmo XML, `NFe<chave>.xml`.

**Filtro (escritorio.js)**
- Tirar o limite de 62 dias; `escMesesDoPeriodo` já monta os meses e o cache por mês segue. Período acima de
  12 meses: aviso curto "Período longo, pode demorar" e leitura em lotes de 3 meses (chamada do Claude).
- Em aberto: filtrar por `vencimento` dentro de De/Até (o Mês = o mês escolhido); conta sem vencimento aparece sempre.

**Ajuda e novidades** — artigo de Notas de compra e do escritório em `ajuda/artigos.js`; entrada em NOVIDADES.

**Testes** — bancada: Ver nota abre a folha com dados de um XML de exemplo; Baixar PDF chama a impressão; escritório
lê só com permissão; filtro de 6 meses mostra contas pagas e em aberto pelo vencimento. Isolamento no CI.

## Chamadas do Claude
- PDF pelo navegador (imprimir → salvar), sem biblioteca nova.
- Lotes de 3 meses acima de 12 meses; conta em aberto sem vencimento sempre visível.
- Arquivo `fiscal/danfe.js` compartilhado.
