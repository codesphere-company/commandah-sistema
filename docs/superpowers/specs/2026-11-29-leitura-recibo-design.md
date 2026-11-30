# Ler recibo na Compra sem nota — desenho

29/11/2026. Pedido do dono: "as compras sem nota, conseguimos escanear e fazer o preenchimento automático?" e "dá para o sistema identificar qual tipo é?".

## Por quê

Com as Notas de compra liberadas no clube (29/11), a dona passa a lançar cada compra na hora em que chega. Digitar fornecedor e item por item é o atrito que pode fazer ela voltar a só fotografar e mandar pelo WhatsApp. A tela "Compra sem nota" já tira a foto do recibo (`gestao/notas-compra-sem-nota.js`, reduzida no aparelho para JPEG de até 1280 px); falta ler a foto e preencher.

Sucesso: a dona tira a foto, confere os campos preenchidos e confirma; digitar vira exceção.

## Metas

1. Botão **"Ler recibo"** na Compra sem nota (ao lado de "Foto do recibo"): tira/escolhe a foto, identifica o tipo sozinho e preenche fornecedor, documento, número, data, itens (nome, unidade, quantidade, valor) e total.
2. Três caminhos, nesta ordem:
   - **QR de NFC-e** (cupom de mercado): lê o QR no aparelho e busca o cupom na SEFAZ-PR (dados oficiais, exatos).
   - **Sem QR legível**: a foto vai para leitura por IA, que também diz se é cupom fiscal (NFC-e), nota de mercadoria (DANFE de NF-e) ou recibo comum.
   - **DANFE de NF-e** (nota de mercadoria): não preenche; avisa "Isto é nota fiscal de mercadoria: use Importar XML" (no piloto) — evita lançar a mesma compra em dobro quando a busca automática ligar.
3. Cada campo mostra de onde veio: **"da SEFAZ"** (exato) ou **"lido da foto — confira"**. A dona edita tudo antes de salvar; nada é salvo sozinho.
4. A foto lida vira a foto do recibo da compra (o mesmo campo de hoje).

## Não metas

- Lançar sem a dona confirmar.
- Ler NF-e (modelo 55) e lançar por ela — NF-e entra pelo XML (Importar XML / busca na virada).
- Escolher o insumo do estoque e a forma de pagamento sozinho (continuam da dona; o vínculo por fornecedor + item já é lembrado pela tela de nota).
- Ler recibos em lote ou pelo WhatsApp.
- Outros estados além do PR no caminho do QR (o clube é do PR; outro estado cai na leitura por IA).

## Anti-metas

- Mandar a foto para fora sem necessidade: a leitura por IA só acontece quando a dona aperta "Ler recibo" e não há QR lido.
- Custo descontrolado quando o Commandah for vendido: limite de leituras por estabelecimento por dia.
- Dado inventado preenchido como se fosse certo: campo que a IA não leu fica vazio, nunca "chutado".

## Restrições

- Site sem build; scripts clássicos; CSP do `index.html` exige registrar endereço externo novo (a chamada vai para a Edge Function do próprio Supabase, que já está na CSP).
- Edge Functions em Deno/TS, CORS só das origens oficiais (`_shared/cors.ts`).
- Chave da API do Gemini só como secret do Supabase (`GEMINI_API_KEY`), gravada pelo dono no terminal dele; nunca no site, no chat nem no repositório público.
- Banco: compra sem nota já grava pela RPC `notas_entrada_sem_nota_salvar`; a leitura não grava nada, só devolve campos para a tela.
- Migration, deploy e merge só com "sim" do dono.

## Abordagens consideradas

1. **Tudo pela IA** (manda a foto sempre): simples, mas paga toda leitura e perde o dado exato da SEFAZ quando existe.
2. **QR no aparelho + SEFAZ, IA só como reserva** — **escolhida** (conversa de 29/11): dado oficial e grátis no cupom de mercado; IA para o resto.
3. **OCR sem IA** (Tesseract no aparelho): grátis, mas lê mal recibo escrito à mão e não entende itens/valores; descartada.

## Desenho

### Tela (gestao/notas-compra-sem-nota.js)

- Botão "Ler recibo" com `<input type="file" accept="image/*" capture="environment">`. A foto passa pela redução que já existe (`csnReduzirFoto`).
- No aparelho: tenta ler QR com a API nativa `BarcodeDetector` (formato `qr_code`), que existe no Chrome do Android e do Windows, **na imagem original** (`createImageBitmap` do arquivo, antes de reduzir — QR pequeno some na versão reduzida). Sem a API ou sem QR, segue para a IA.
- Para a IA vai uma versão maior que a do anexo (lado maior até 2000 px, JPEG), para recibo escrito à mão continuar legível; o anexo da compra continua a versão reduzida de hoje.
- QR lido e é URL de NFC-e do PR (host exatamente `fazenda.pr.gov.br` ou `www.fazenda.pr.gov.br`, `http` ou `https`, caminho `/nfce/qrcode`, parâmetro `p`): chama a função com `{ acao:'sefaz', url }`.
- Senão: chama a função com `{ acao:'foto', imagem:<data URL> }`.
- Itens: `valor` é sempre o **total da linha** (como a tela já grava em `custoTotal`); o preço unitário, quando lido, só confere (`qtd × unitário` diferente do total da linha → selo "confira"). Item sem quantidade lida entra com `qtd` 1 e selo "confira" (call do Claude: a tela recusa salvar sem quantidade e o caso comum de recibo sem quantidade é 1 unidade). Unidade lida é mapeada para `CSN_UNIDADES`; desconhecida → `UN`.
- Resposta preenche `compraSemNota` (fornecedor casado pelo CNPJ/CPF com `csnFornecedores()`; sem casar, preenche `novo.nome/documento`), número, data, itens e mostra um selo por campo ("da SEFAZ" / "lido da foto — confira"). Total lido diferente da soma dos itens: aviso "O total do recibo é R$ X; os itens somam R$ Y. Confira."
- Tipo NF-e: aviso e nada preenchido. Leitura falhou: "Não consegui ler. Preencha à mão." (a foto continua anexada).

### Função nova `recibo-ler` (Edge Function)

- Publicada com `--no-verify-jwt` e verificação própria dentro, **no mesmo padrão da `notas-entrada`** (`caller()`: `auth.getUser(jwt)` → `tenant_owners`/`tenant_staff`, `donoSessaoOk` para a conta dona com 2FA, e `tem_permissao('contas')` ou `tem_permissao('insumos')` pelo cliente com o JWT). Sem usuário válido do estabelecimento: 401.
- Limite: leituras por IA por estabelecimento por dia abaixo da cota grátis do Gemini (padrão 60; o construtor ajusta à cota real), numa **tabela nova `recibo_leituras`** (tenant_id, dia, quantidade; só a função grava, via service role) — `plataforma_uso_diario` não serve (não tem estabelecimento e só o operador lê). Conta **toda chamada à Anthropic**, inclusive as que falham ou são recusadas. Passou do limite: responde `limite` e a tela pede para preencher à mão. Consulta à SEFAZ não conta.
- `acao:'sefaz'` (**melhor esforço**: a página da SEFAZ-PR abriu sem captcha num teste de 29/11, mas recusou a nota de homologação; não se sabe ainda se responde a servidor de datacenter nem o formato com itens): busca a URL (allowlist exata do host acima, só caminho `/nfce/qrcode`, timeout 10 s), lê o HTML da consulta do DANFE NFC-e e devolve `{ origem:'sefaz', emitente:{nome,cnpj}, numero, serie, data, itens:[{nome,unidade,qtd,valor}], total, chave }`. Se a página não trouxer itens (nota de homologação, formato inesperado, fora do ar), responde `sem_itens` e a tela cai para `acao:'foto'` com a mesma foto.
- `acao:'foto'`: manda a imagem para o **Google Gemini pela API do Google AI Studio, plano grátis** (decisão do dono, 29/11: sem custo; a assinatura Gemini Pro dele não cobre a API). Modelo de visão rápido do plano grátis (o construtor confirma o id e os limites atuais na documentação oficial do Google), com resposta em JSON pelo esquema abaixo (`responseMimeType: application/json` + `responseSchema`). Secret `GEMINI_API_KEY`. Erro de cota (429) ou recusa = falha de leitura → "preencha à mão". Instrução: ler só o que está escrito, deixar vazio o que não der para ler, valores em reais com ponto decimal, data AAAA-MM-DD, classificar o tipo.
- Esquema da resposta da IA: `{ tipo: 'nfce'|'nfe'|'recibo'|'outro', emitente:{nome?, documento?}, numero?, data?, itens:[{nome, unidade?, qtd?, valor?}], total?, forma_pagamento?, chave? }`.
- A imagem não é guardada pela função (só passa); a foto fica onde já fica hoje, quando a dona salva a compra.

### Custo

Zero: plano grátis do Gemini e consulta da SEFAZ grátis. No plano grátis o Google pode usar as imagens para melhorar os produtos dele (recibos de fornecedor, sem dado de cliente; aceito pelo dono). Texto antigo (Claude pago), mantido só como referência se um dia trocar:


Uma foto de recibo ≈ 1.500–2.500 tokens de entrada e ≈ 500–1.000 de saída no `claude-opus-5-5` ($4 / $20 por milhão): ≈ US$ 0,02–0,03 por leitura por IA (≈ R$ 0,12–0,18). Cupom de mercado com QR lido não custa nada. Com o limite de 60/dia, o teto é ≈ US$ 1,80/dia por estabelecimento. Conferir o gasto real pelos `usage` da resposta depois do piloto.

## Decidido pelo dono

- Um botão só, o sistema identifica o tipo (QR → SEFAZ; senão IA; DANFE de NF-e → avisa).
- Construir sem fotos de exemplo; o caminho da SEFAZ é confirmado com o primeiro cupom real de mercado, e a IA com recibos de exemplo montados e depois com o primeiro recibo real do clube.

## Calls do Claude (o dono pode mudar)

- IA: Gemini plano grátis (decisão do dono).
- Limite de 60 leituras por IA por estabelecimento por dia.
- Só PR no caminho do QR.
- `BarcodeDetector` nativo (sem biblioteca nova); aparelho sem a API vai direto para a IA.
- `valor` do item = total da linha; item sem quantidade entra com 1 e selo "confira".
- QR lido na imagem original; IA recebe versão de até 2000 px.
- Limite conta toda chamada à IA (falha e recusa inclusive), numa tabela nova.
- SEFAZ como melhor esforço; a IA cobre tudo enquanto não houver cupom real confirmado.

## Pré-requisito (do dono)

- Migration da tabela `recibo_leituras` e deploy da função `recibo-ler` (com "sim").
- Chave do Google AI Studio (aistudio.google.com › Get API key), gravada pelo dono: `npx supabase secrets set GEMINI_API_KEY=...` no terminal dele.

## Para o construtor decidir

- Parser do HTML da SEFAZ-PR: escrever tolerante (o formato só é confirmado com cupom real); testar com um HTML de exemplo salvo na bancada.
- Testes: bancada e2e com a função simulada (fakesupa) para a tela; teste da função com a resposta do Gemini e da SEFAZ simuladas (sem rede).
