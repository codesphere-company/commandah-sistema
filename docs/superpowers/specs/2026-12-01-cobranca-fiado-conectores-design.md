# Cobrança do fiado com pagamento identificado sozinho (conectores de banco e maquininha)

Data: 01/12/2026. Pedido do dono: "quando eu fecho o fiado, ele tem que mandar para o cara pagar, e eu conseguir
identificar esse pagamento seja por Pix, débito ou crédito automático e desbloqueie". Escolhas do dono: Itaú (Pix) e
e.Rede (cartão), e também Stone, e "todas as máquinas e bancos" — configurável por estabelecimento (o Commandah é
vendido para outros bares, lanchonetes e clubes).

## 1. Objetivo

1. Fechou o fiado de um cliente → o sistema cria uma **cobrança** com o valor e manda pelo WhatsApp um link.
2. O cliente paga por **Pix** (fase 1) ou **cartão** (fase 2), no celular.
3. O pagamento é confirmado pelo banco/adquirente **sem ninguém conferir extrato**: o sistema lança o pagamento no
   extrato do fiado e o cliente fica **desbloqueado** na hora.
4. No balcão, o caixa manda o valor para a **maquininha** e o retorno entra sozinho (fase 3, depende do provedor).

Fora do escopo: boleto; pagamento recorrente automático no cartão (assinatura); split entre contas.

## 2. Conceito central: conector

Um **conector** é a ligação de um estabelecimento com um banco ou adquirente. Cada estabelecimento cadastra os seus em
**Configurações › Integrações › Recebimentos** e escolhe qual vale para cada forma:

| Tipo | Exemplos | Para quê |
|---|---|---|
| `pix_banco` | Itaú (primeiro), Banco do Brasil, Bradesco, Santander, Sicoob, Inter, Caixa | QR Pix com valor exato (cobrança imediata) |
| `cartao_online` | e.Rede, Pagar.me (grupo Stone) — depois Cielo, Getnet | crédito (e débito quando o banco do cliente aceitar) pela internet |
| `maquininha` | provedor TEF (PayGo, SiTef, ConnectTEF), Stone Connect, Cielo LIO, Getnet Cloud | cobrança no balcão com retorno automático |

Todos os bancos seguem a **API Pix do Banco Central** (mesmos recursos `/cob`, `/pix`, webhook); muda só endereço,
autenticação e certificado. Por isso um único código atende os bancos, com uma ficha de configuração por banco.

Cada conector guarda: tipo, banco/adquirente, apelido, ambiente (teste/produção), situação (ativo/pausado), dados
públicos (chave Pix, número do estabelecimento) e **segredos** (client_id/secret, token, certificado .pfx e senha).
Segredos ficam no **Supabase Vault** (cifrados), nunca voltam para o navegador; só a Edge Function lê. A tela mostra
"configurado em dd/mm" e permite trocar, nunca exibir.

## 3. Fase 1 — Pix (Itaú primeiro)

### 3.1 Fluxo

1. **Financeiro › Conta Corrente (Fiado)**: em cada cliente com saldo, botão **Cobrar**; no topo, **Cobrar todos com
   saldo** (confirmação com a lista e o total).
2. Cobrar cria a cobrança (valor = saldo naquele momento) e manda pelo WhatsApp do estabelecimento (Evolution, já
   ligado): "Olá, {nome}. Seu saldo no {clube} é R$ {valor}. Pague por Pix aqui: {link}. Vale até {data}."
   Sem WhatsApp no cadastro: o link aparece para copiar.
3. O link abre a **página de pagamento** (commandah.com.br/?pagar=TOKEN, pública, no padrão visual do cardápio
   digital): nome do estabelecimento, valor, QR Pix e "copia e cola". Fase 2 acrescenta "Cartão".
4. **Confirmação**: (a) aviso do banco (webhook); (b) enquanto a página está aberta, consulta a cada 5 s; (c) uma
   verificação no servidor a cada 2 min para cobranças pendentes das últimas 24 h, e a cada hora até vencer.
5. **Pago**: uma função do banco, numa transação e sem repetir (chave = txid): marca a cobrança paga, lança o
   pagamento no extrato do fiado (forma "Pix — {banco}", referência = txid, e2eid), o saldo recalcula
   (`trg_recalc_member_debt`) e, saldo zerado, o cliente deixa de estar bloqueado (regra atual de
   `memberBlockedByDebt`). Grava no registro de atividades e manda WhatsApp "Recebemos R$ {valor}. Obrigado!".
6. Na tela do caixa/garçom, o cliente desbloqueado aparece liberado na próxima leitura (já existe).

### 3.2 Regras

- **Valor exato**: a cobrança imediata Pix não aceita outro valor. Se o cliente gastou mais depois de receber o link,
  a cobrança paga quita o valor dela e o resto continua no fiado (o cliente segue bloqueado até quitar o resto).
- **Uma cobrança aberta por cliente**: cobrar de novo cancela a anterior (no banco também) e gera outra com o saldo atual.
- **Validade**: padrão 3 dias (ajuste por estabelecimento). Vencida = "expirada"; a página mostra "link vencido".
- **Pagamento em dinheiro no caixa** com cobrança aberta: a cobrança é cancelada ao zerar o saldo.
- **Estorno/devolução Pix** (MED): fica registrado e vira lançamento de débito de volta, com aviso ao administrador.
- **Pix direto na chave, sem o QR**: não é conferido automaticamente (não há como saber de quem é com segurança).

### 3.3 Partes técnicas

- Tabelas: `pagamento_conectores` (por estabelecimento; segredos por referência ao Vault) e `cobrancas`
  (id, tenant, member_id, valor, status pendente/paga/cancelada/expirada, token público aleatório, conector, txid,
  copia_e_cola, expira_em, pago_em, e2eid, forma, debt_entry_id, criada_por). RLS: administrador e caixa leem as do
  estabelecimento; página pública só pelo token, via função.
- Edge Function `cobranca`: criar/cancelar (perm. caixa ou administrador), página pública (`ver` por token),
  `consultar` (por token, com limite de chamadas), `webhook`.
- **Webhook com mTLS**: os bancos chamam o webhook com certificado mútuo (padrão do Banco Central) e a Edge Function
  não faz mTLS de entrada. Solução: proxy na VPS que já existe (nginx com mTLS) repassando para a função com um
  segredo. Enquanto o proxy não estiver pronto, vale só a consulta (itens 4b e 4c), que já resolve.
- Certificado de saída (mTLS para chamar o banco): Deno `createHttpClient` com o certificado do Vault.

## 4. Fase 2 — cartão pela internet (e.Rede e Pagar.me/Stone)

- Na página de pagamento, aba **Cartão**: crédito à vista (parcelamento opcional por estabelecimento). Débito só onde
  a adquirente e o banco do cliente aceitarem (exige confirmação no app do banco — 3DS).
- **Segurança (obrigatória)**: os dados do cartão **não passam pelo Commandah**. A página manda o cartão direto para a
  adquirente (tokenização no navegador) e o servidor recebe só o token para autorizar. Sem isso o Commandah entraria
  na certificação PCI-DSS completa. Pagar.me tem tokenização no navegador; para a e.Rede é preciso confirmar com a Rede
  qual forma de tokenização ou página hospedada ela oferece — **se não houver, a e.Rede fica para depois** e o cartão
  online começa pela Pagar.me.
- Confirmação: resposta da autorização + aviso (webhook, sem mTLS) da adquirente. Pago = mesmo lançamento da fase 1
  (forma "Crédito — {adquirente}", NSU/autorização).

## 5. Fase 3 — maquininha no balcão

- Não existe integração direta Rede → sistema de caixa sem intermediário: a Rede trabalha com **provedores TEF** e
  parceiros homologados. Stone, Cielo e Getnet têm integração própria por API (Stone Connect via Pagar.me, Cielo LIO
  remota, Getnet Cloud), cada uma com cadastro no programa de parceiros.
- Um conector `maquininha` por fornecedor. No caixa: "Cobrar na maquininha" → escolhe a maquininha (cadastro de
  Maquininhas, que já existe, ganha o vínculo com o conector e o número lógico) → o valor vai → o retorno (aprovado,
  NSU, bandeira, parcelas) lança o pagamento sozinho. Recusado/cancelado: nada é lançado.
- A escolha do fornecedor depende das cotações (ver seção 8).

## 6. Telas (no padrão visual do sistema)

1. **Configurações › Integrações › Recebimentos** (central): lista de conectores com situação, botão Adicionar
   (escolhe tipo e banco/adquirente → formulário com os campos daquele fornecedor), **Testar conexão**, pausar.
   Por forma: qual conector vale para Pix e para cartão.
2. **Financeiro › Fiado**: botões Cobrar / Cobrar todos; coluna "Cobrança" (enviada, vence em, paga, expirada) com
   reenviar e cancelar.
3. **Financeiro › Cobranças** (nova): lista com filtros (período, situação, forma), total recebido por forma.
4. **Página de pagamento** (pública).
5. **Caixa** (fase 3): "Cobrar na maquininha".

## 7. O que o estabelecimento precisa providenciar

- **Itaú**: API Pix liberada na conta PJ (cobrança imediata), client_id e client_secret de produção, certificado da
  API (gerado no portal do desenvolvedor Itaú) e a chave Pix; confirmar a tarifa por Pix recebido.
- **e.Rede**: número do estabelecimento (PV), token de integração e a forma de tokenização do cartão.
- **Stone (online)**: conta Pagar.me com chaves de API. **Stone (maquininha)**: cadastro no programa de parceiros
  (Stone Connect).
- **Maquininha Rede**: número lógico de cada terminal e o provedor TEF contratado.

## 8. TEF: opções encontradas (01/12/2026; preços de revendas, confirmar por cotação)

- **PayGo**: integração com várias adquirentes; referências de R$ 99 a R$ 199,90/mês o primeiro caixa e cerca de
  R$ 69,90 os adicionais (páginas de revenda, datas incertas).
- **SiTef (Software Express/Fiserv)**: nuvem; referência de R$ 135/mês para 1 caixa, R$ 402 para 10.
- **ConnectTEF / similares (Smart POS por API e webhook)**: integração por nuvem com a maquininha Smart que o
  estabelecimento já tem; preço sob consulta.
- **Integração própria da adquirente** (Stone Connect, Cielo LIO, Getnet Cloud): sem mensalidade de TEF, mas uma
  integração por adquirente e cadastro em cada programa de parceiros.

## 9. Ordem de entrega

1. Fase 1a: conectores + Itaú Pix + cobrança + página + consulta (sem webhook). 1b: proxy mTLS na VPS + webhook.
2. Fase 2: Pagar.me (Stone) cartão; e.Rede quando a tokenização estiver confirmada.
3. Fase 3: TEF com o fornecedor escolhido.

## 10. Perguntas para o dono

1. Validade do link: 3 dias está bom?
2. "Cobrar todos" deve sair sozinho em algum dia do mês (ex.: dia 1º) ou só quando alguém mandar?
3. A taxa do Pix/cartão fica com o clube (padrão) ou é repassada ao cliente?
4. Quem recebe aviso de pagamento além do cliente (ex.: WhatsApp do administrador)?
