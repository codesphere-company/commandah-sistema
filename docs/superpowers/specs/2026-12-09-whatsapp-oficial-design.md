# WhatsApp na API oficial da Meta — desenho

Data: 09/12/2026. Pedido do dono: "precisamos adaptar a tela do WhatsApp para API oficial".
Maquetes: https://claude.ai/artifact/RUAT9SDrbc8VV9i2K8K6tU (prancha "Escolhido" + visual D).

## 1. Por quê

Hoje o WhatsApp do Commandah passa pela Evolution API, que não é oficial. Em 04/12, depois de
umas 20 cobranças com imagem em 30 min, o número do clube ficou bloqueado por cerca de 10 h. Se
o bloqueio for definitivo, o clube perde o número. A API oficial (Cloud API da Meta) não tem esse
risco, mas muda as regras: não tem QR Code, o texto livre só vale até 24 h depois da última
mensagem do cliente e, fora dessa janela, só saem mensagens prontas aprovadas (modelos), que
são pagas.

## 2. Decisões do dono

- **Fases.** Primeiro o clube, na API oficial, com uma conta Meta **no CNPJ do próprio clube**
 , sem esperar a ME do Commandah. Depois que a ME sair, o Commandah vira
  provedor de tecnologia (Tech Provider) da Meta e os outros estabelecimentos conectam pelo
  assistente (visual D). Descartado: todos os clientes na conta do CNPJ do dono (limite e nota de
  qualidade divididos entre todos, bloqueio derruba todos, nome exibido recusado).
- **Telas.** Conversa do visual A, faixas de cor do visual B na lista, controle de custo no topo
  (prancha "Escolhido"). A configuração da fase 2 é o assistente em passos do visual D.
- **Controle de custo.** Limite em reais por mês. Perto do limite, o sistema **avisa**; no
  limite, **trava** as mensagens pagas. O dono pode **destravar**.

## 3. Metas, não metas, antimetas

Metas
- O clube manda e recebe pelo WhatsApp oficial tudo o que manda hoje: texto, conta com Pix,
  cobrança do fiado, nota fiscal, extrato, cardápio, foto ou arquivo, código do cardápio digital.
- A equipe vê, em cada conversa, se dá para mandar texto livre e por quanto tempo.
- Com a janela fechada, cada botão do "Enviar para o cliente" manda o modelo certo, com o custo
  aparecendo antes.
- O dono vê quanto gastou no mês e controla o limite.
- A Evolution continua funcionando para os estabelecimentos que não migraram.

Não metas (agora)
- Assistente de conexão para outros clientes (fase 2, depois da ME). O desenho já prevê o
  lugar dele, mas ele não é construído na fase 1.
- Robô de atendimento, modelos de marketing (promoção), grupos, selo verde, verificação.

Antimetas (falhou mesmo funcionando, se...)
- O clube ficar sem WhatsApp na hora da virada ou perder o histórico de conversas.
- A conta da Meta surpreender no fim do mês.
- A equipe não entender por que o texto não sai e voltar ao WhatsApp do celular.

## 4. Como funciona hoje

- Função única `supabase/functions/whatsapp/index.ts` (Evolution v2.3.8, uma instância por
  estabelecimento com nome = tenant_id). Ações: `situacao`, `conectar`, `desconectar`,
  `enviar_texto`, `midia`, `enviar_conta`, `enviar_arquivo`. Webhook da Evolution com segredo
  na URL: `qrcode.updated`, `connection.update`, `messages.upsert`, `messages.update`.
- `supabase/functions/cardapio/index.ts` manda o código de acesso por `sendText` direto na
  Evolution (`mandarWhatsapp`).
- Tabelas: `whatsapp_instancias` (situação, número, QR, segredo), `whatsapp_conversas`
  (tenant, jid, última mensagem, não lidas), `whatsapp_mensagens` (`evo_id` único por tenant,
  direção, tipo, situação), `whatsapp_envios` (pendências de cobrança/liberação).
- Front: `assets/js/operacao/whatsapp.js` (tela), `assets/js/sistema/whatsapp-config.js`
  (Configurar WhatsApp / QR), `assets/js/vendas/conta-whatsapp.js` e `fiado-whatsapp.js`
  (`waInvocar({action:'enviar_conta', ...})`, usados também no "Cobrar todos").
- Recurso do plano Pro (`whatsapp_plano_pro`).

## 5. Jeitos de construir (considerados)

1. **Mesma função com dois motores — ESCOLHIDO.** A função `whatsapp` decide pelo
   estabelecimento: Evolution ou Meta. As ações do app continuam com os mesmos nomes e o mesmo
   formato de resposta, então conta, fiado e "Cobrar todos" não mudam. Permite construir e testar
   já e virar o clube sem nova publicação.
2. Função nova só para a Meta. Recusado: conversas, conta com Pix, nota e arquivo ficariam em
   dois lugares; toda correção, em dobro.
3. Empresa intermediária (360dialog, Twilio). Recusado: mais caro por mensagem e o dono decidiu
   ir direto com a Meta.

## 6. Desenho

### 6.1 Motor por estabelecimento

- `whatsapp_instancias` ganha `motor text not null default 'evolution' check (motor in
  ('evolution','meta'))` e as colunas da Meta: `meta_waba_id`, `meta_phone_id`,
  `meta_numero_exibido`, `meta_nome_exibido`, `meta_qualidade` (GREEN/YELLOW/RED),
  `meta_limite_diario` (tier informado pela Meta) e `meta_app` (`'proprio'` na fase 1,
  `'commandah'` na fase 2).
- Segredos da Meta **fora da tabela**, no Supabase Vault, um por estabelecimento:
  `whatsapp_meta_token:<tenant>` (token permanente de usuário do sistema), e na fase 1 também
  `whatsapp_meta_app_secret:<tenant>` e `whatsapp_meta_verify:<tenant>`, porque o app Meta é do
  clube. Na fase 2 o app secret e o verify token do Commandah ficam em secrets da função.
- Toda ação do app passa por `motorDe(tenant)`. Com `motor='meta'`, a Evolution nunca é chamada
  para aquele estabelecimento.

### 6.2 Webhook da Meta

- Mesma função, rota `?meta=<tenant>` (fase 1) e `?meta=commandah` (fase 2). `GET` responde o
  desafio (`hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`). `POST` confere
  `X-Hub-Signature-256` (HMAC-SHA256 do corpo cru com o app secret) em tempo constante. Assinatura
  errada responde 401 e não grava nada.
- `messages` de entrada gravam em `whatsapp_mensagens`/`whatsapp_conversas` pela mesma
  `whatsapp_registrar_mensagem`. O `wamid` da Meta vai na coluna `evo_id` (nome mantido; comentário
  na migration). `statuses` atualizam a situação (sent/delivered/read/failed → enviada, entregue,
  lida, erro). Em `failed`, grava o código de erro da Meta para a tela.
- `jid` continua `<telefone>@s.whatsapp.net`, com o `wa_id` da Meta como telefone, para o
  histórico da Evolution do mesmo número seguir na mesma conversa.
- Mídia de entrada: a ação `midia` com motor Meta busca a URL do `media_id` na Graph API e baixa
  com o token (a URL da Meta exige o token e expira). Mesmo retorno `{ base64, mime }`.

### 6.3 Janela de 24 h

- `whatsapp_conversas` ganha `ultima_entrada_em timestamptz` (atualizada só por mensagem de
  entrada). Janela aberta = `now() - ultima_entrada_em < 24 h`.
- Lista de conversas (cores do visual B): verde = faltam mais de 3 h; laranja = faltam 3 h ou
  menos; cinza = fechada ("só modelo"). O tempo que falta aparece ao lado do nome. Filtro do
  topo continua como hoje. (Os 3 h são escolha do Claude.)
- Conversa (visual A): com a janela fechada, a caixa de texto fica desabilitada ("Texto livre
  fechado"), aparece o aviso laranja e o botão "Escolher modelo". Com a janela aberta, igual a
  hoje.
- Estabelecimento com motor Evolution: nada disso aparece. A tela fica como hoje.

### 6.4 Modelos (mensagens prontas)

Modelos em português, criados e mandados para aprovação na conexão (fase 1: pelo MCP
`whatsapp-business` ou pela Graph API, uma vez):

| Modelo | Categoria | Uso | Cabeçalho | Variáveis |
|---|---|---|---|---|
| `conta_comanda` | utility | Mandar conta | imagem (comanda com QR) | nome, valor, Pix copia e cola |
| `cobranca_fiado` | utility | Cobrar / Cobrar todos | imagem | nome, valor, Pix copia e cola |
| `nota_fiscal` | utility | Mandar nota | — | data, link da SEFAZ |
| `extrato_mes` | utility | Mandar extrato | — | nome, mês, nº de compras, total |
| `cardapio_link` | utility | Mandar link do cardápio | — | link |
| `cobranca_link` | utility | Cobrança em lote com link de pagamento | — | valor; botão com o link |
| `pix_pagamento` | utility | Pix de outro valor | — | nome, valor, Pix copia e cola |
| `consumo_liberado` | utility | Liberação do fiado | — | nome |
| `pagamento_recebido` | utility | "Recebemos..." automático | — | nome, valor, forma |
| `codigo_acesso` | authentication | Código do cardápio digital | — | código |

- O front passa o modelo pedido: `enviar_conta` e `enviar_texto` ganham o campo opcional
  `modelo` (um dos nomes acima) e `vars` (variáveis). Cada botão do "Enviar para o cliente"
  já sabe o seu: Mandar conta → `conta_comanda`; Cobrar e "Cobrar todos" → `cobranca_fiado`;
  Pix de outro valor → `pix_pagamento`; liberação → `consumo_liberado`; nota, extrato e
  cardápio → o seu. Com a janela aberta, o envio é o de hoje (grátis) e `modelo` é ignorado;
  fechada, sai o modelo. Sem `modelo` e com a janela fechada: `{ erro: 'janela_fechada' }`.
- `conta_comanda` e `cobranca_fiado` usam a imagem da comanda (com o QR) no cabeçalho,
  enviada antes para `/media`. O extrato com a janela fechada vai só com o resumo (mês, compras,
  total); a lista completa continua saindo como texto quando a janela está aberta (escolha do
  Claude: gerar PDF ou imagem do extrato é trabalho novo e não foi pedido).
- `enviar_arquivo` (foto/arquivo livre) com a janela fechada: `{ erro: 'janela_fechada' }`. Não
  há modelo para arquivo solto.
- "Escolher modelo" é um atalho para os mesmos botões do "Enviar para o cliente": as variáveis
  vêm do cliente ligado à conversa (comanda aberta, fiado, última nota, extrato). Conversa sem
  cliente cadastrado: só `cardapio_link` fica disponível, e a janela sugere "Trocar" para ligar
  o cliente. Mostra a prévia e o custo antes de mandar. (Escolha do Claude.)
- Modelo recusado ou em análise aparece no Configurar WhatsApp; o botão correspondente mostra
  "aguardando a Meta" em vez de mandar.
- O cardápio digital (`cardapio/index.ts`) usa `codigo_acesso` quando o motor é Meta.

### 6.5 Custo e limite

- Tabela nova `whatsapp_cobrancas_meta`: uma linha por mensagem paga
  (`tenant_id, wamid, modelo, categoria, preco_estimado, criada_em`). Modelo mandado com a janela
  aberta é gratuito pela regra da Meta e grava preço 0.
- Preço por categoria numa tabela de configuração (`whatsapp_precos`: categoria, preço em reais,
  vigência), editável pela plataforma. Valor inicial: os preços da Meta para o Brasil na data da
  publicação.
- Conferência diária: um agendamento busca o relatório de cobrança da Meta (pricing analytics da
  WABA) do dia anterior e grava o valor real por dia. A tela mostra o real quando existe e o
  estimado para hoje.
- Configuração do estabelecimento (em `settings`, dono/admin): `whatsapp_limite_mes` (R$,
  padrão R$ 100; vazio = sem trava) e `whatsapp_destravado_ate` (data).
- Regras:
  - 80% do limite: faixa amarela no topo do WhatsApp, para dono e admin.
  - 100%: toda mensagem paga responde `{ erro: 'limite_mes' }` e a tela mostra "Limite do mês
    atingido". Respostas com a janela aberta continuam saindo (são grátis).
  - Destravar (dono e admin): "Liberar até o fim do mês" (grava `whatsapp_destravado_ate` = último
    dia do mês) ou "Aumentar o limite". Cada destrava vai para o log (`logAction`).
- Faixa de custo no topo da tela (prancha "Escolhido"): gasto do mês x limite, mensagens pagas,
  respostas grátis, modelo que mais gastou e o link "Ver por modelo e por dia" (lista simples
  no padrão `listaPadraoHtml`).

### 6.6 Limite de envios da Meta

- Sem verificação: 250 clientes diferentes por dia, chamados primeiro. A Meta responde erro de
  limite. A função devolve `{ erro: 'limite_meta' }`; "Cobrar todos" para, mostra quantos
  foram e deixa os outros como pendentes em `whatsapp_envios` (que já existe).
- A qualidade do número e o limite diário vindos da Meta aparecem no Configurar WhatsApp.

### 6.6.1 Ritmo, permissões e plano (escolhas do Claude)

- O ritmo anti-bloqueio (`whatsapp_ritmo`, 2 min e 15 por hora) existe por causa da Evolution.
  No motor Meta ele é desligado: o limite que vale é o da Meta (seção 6.6). "Cobrar todos" manda
  direto, um por vez, e para no erro de limite.
- `alertas_enviar` é código morto do Centro de controle (removido em 02/12) e fica fora.
- Faixa de custo, "Ver por modelo e por dia", limite e Destravar: só dono e admin. Caixa e
  garçom veem o custo em cada botão e a mensagem "Limite do mês atingido". RLS da tabela nova:
  leitura só para dono/admin do próprio estabelecimento; escrita só pela função (service_role).
- O motor Meta continua sendo recurso do plano Pro (`whatsapp_plano_pro`; o clube é isento).
  A conta da Meta é paga pelo estabelecimento, no cartão dele cadastrado na Meta. O custo na tela
  é informativo e não entra na mensalidade do Commandah.

### 6.7 Telas

- WhatsApp (`operacao/whatsapp.js`): exatamente a prancha "Escolhido". Molde e tokens do sistema
  (skill `padrao-commandah`); o código copia a maquete inteira.
- Configurar WhatsApp (`sistema/whatsapp-config.js`):
  - Fase 1, motor Meta: cartão com a situação (número, nome exibido, qualidade, limite diário),
    a lista dos modelos com situação, e o limite do mês com Destravar. Sem botão de conectar:
    a ligação do clube é feita uma vez pelo Claude com o dono.
  - Fase 2: assistente em passos do visual D (Embedded Signup). Fica fora desta entrega.
- Central de Ajuda (`ajuda/artigos.js`): artigo novo "WhatsApp oficial: janela de 24 h, mensagens
  prontas e custo". NOVIDADES na publicação.

### 6.8 Virada do clube

1. O clube cria a conta Meta dele (portfólio no CNPJ do clube) e um app Meta com o
   produto WhatsApp; Claude acompanha pelo MCP `whatsapp-business`.
2. Modelos criados e aprovados **antes** da virada.
3. Número: o número que está na Evolution precisa sair do aplicativo WhatsApp do celular para
   entrar na Cloud API. Isso desconecta a Evolution.
4. Virada fora do horário de funcionamento: grava `motor='meta'` e os segredos, testa envio e
   recebimento, confere o webhook.
5. Volta atrás: `motor='evolution'` + reconectar o QR (só se o número voltar ao aplicativo).

## 7. Restrições

- Escrita no banco, migrations e deploy da função só com "sim" do dono. Publicação às 07:00 ou
  com ok.
- Tokens nunca no navegador nem em log.
- Testes de isolamento entre estabelecimentos no CI (tabelas novas incluídas).
- Bancada: servidor falso da Graph API (envio, mídia, modelos, erros 131047/limite, webhook
  assinado).

## 8. Para quem constrói decidir

- Textos exatos dos modelos (dentro das regras da Meta para utility).
- Formato da lista "por modelo e por dia".
- Como o servidor falso da Meta entra na bancada.

## 9. Respostas do dono (09/12)

- **Envios automáticos:** o "Recebemos..." continua indo para o cliente pelo WhatsApp, como
  modelo `pagamento_recebido` (utility, variáveis: nome, valor, forma). Os avisos de Conferir e
  devolução para o administrador **saem do WhatsApp** e ficam só como aviso dentro do sistema
  (sem custo). Quem constrói escolhe onde o aviso aparece, no padrão de avisos que já existe.
- **Número:** o clube usa o **mesmo número** de hoje. Ele sai do aplicativo WhatsApp do celular e
  da Evolution na virada (6.8, passo 3). O histórico segue na mesma conversa (mesmo `jid`).
- **Cadastro na Meta:** feito pelo **próprio clube**, com acompanhamento do Claude.
- **Limite do mês:** sem valor dado. Padrão proposto pelo Claude: **R$ 100**, editável.

## 10. Custo estimado com o uso real do clube

Calculado com as mensagens reais que o clube mandou (cliente escreveu nas 24 h anteriores =
grátis; envios do mesmo cliente com menos de 2 min de diferença contam como um, porque a conta
de hoje sai em 3 mensagens e no modelo vira 1). Resultado: cerca de 2/3 dos envios seriam
modelos pagos; a projeção mensal fica bem abaixo do limite padrão de R$ 100. O pico diário de
clientes diferentes chamados ficou abaixo do limite de 250 da conta sem verificação, mas perto.
Preço a conferir na tabela da Meta na data da virada.
