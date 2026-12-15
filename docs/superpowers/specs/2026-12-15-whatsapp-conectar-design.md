# WhatsApp oficial: Conectar com o Facebook (Tech Provider + coexistência)

Data: 15/12/2026. Complementa `2026-12-09-whatsapp-oficial-design.md` (motor Meta: envio, janela de 24 h, modelos, custo e trava do mês, já construído no PR #606). Este desenho muda **como o estabelecimento entra** no WhatsApp oficial.

## Objetivo

O estabelecimento só conecta o número. Todo o resto é feito pelo Commandah: conta na Meta, mensagens prontas, webhooks, custo e avisos. O número **continua no WhatsApp Business do celular** e passa a funcionar também no sistema (coexistência da Meta).

## Decisões do dono (15/12)

- O estabelecimento só coloca o número. Ele não monta portfólio, app nem token.
- Caminho: **Conectar com o Facebook**. O Commandah vira Tech Provider da Meta, e a conexão usa o Embedded Signup.
- O número **precisa ficar no celular**, por isso a coexistência.
- Tela: **visual B**, um assistente em tela cheia com 4 passos (Antes de começar › Entrar no Facebook › Confirmar no celular › Pronto). Maquetes: https://claude.ai/artifact/SGUaj5NBNy38EtxXqGyz8k
- Muda a decisão de 09/12 ("cadastro na Meta feito pelo próprio clube"). O roteiro manual (`scripts/whatsapp-meta-virar.md`) fica só como reserva do Commandah. Não aparece na tela.

## Como a Meta funciona aqui (conferido na documentação em 15/12)

- Para conectar, o cliente digita o número na janela da Meta e recebe uma mensagem no WhatsApp Business do celular. Ele toca em **Conectar** e depois em **Confirmar** (aí escolhe se compartilha o histórico) e digita o código na janela. **Não há QR.**
- Requisitos: WhatsApp Business **2.24.17 ou mais novo** (no WhatsApp comum não funciona). O Brasil é atendido.
- No Embedded Signup v4 a coexistência se liga com `extras.featureType: "whatsapp_business_app_onboarding"`. No v5 ela já vem ligada. O fim do fluxo chega como `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`, com `waba_id` e `phone_number_id`.
- **Não chamar `register`**, porque o número já está registrado pelo app.
- Webhooks a mais: `account_update` (desconexão, `PARTNER_REMOVED`), `history` (conversas antigas), `smb_app_state_sync` (contatos) e `smb_message_echoes` (o que foi respondido pelo celular).
- Contatos e histórico vêm por `POST /<phone_number_id>/smb_app_data`, com `sync_type` igual a `smb_app_state_sync` ou `history`.
  - Cada um só pode ser pedido **uma vez** e **em até 24 h** depois da conexão. Fora disso, o cliente tem que desconectar e conectar de novo.
  - O histórico cobre até 180 dias, sem grupos, e chega em pedaços (`chunk_order` e `progress` até 100).
  - Fotos e arquivos só vêm para mensagens dos últimos ~14 dias.
  - Se o cliente não compartilhou o histórico, a Meta devolve o erro `2593109`.
- Limites:
  - 20 mensagens por segundo.
  - O celular sem abrir o app por ~14 dias desconecta (`PRIMARY_INACTIVITY`).
  - Na conexão, todos os aparelhos ligados ao número caem. **A Evolution cai nessa hora.**
  - WhatsApp para Windows e WearOS não funcionam junto.
- Custo:
  - Mensagem mandada pelo celular é grátis e não abre a janela de 24 h.
  - A janela só abre com mensagem do cliente recebida depois da conexão.
- Desconectar só pelo app do celular: Configurações › Conta › Plataforma comercial › Desconectar.

## O que muda na arquitetura

### Um app do Commandah, não um por estabelecimento

| Hoje (PR #606) | Com o Conectar |
| --- | --- |
| token, app secret e verify token por estabelecimento no Vault (`whatsapp_meta_*:<tenant>`) | **token por estabelecimento** no Vault, que é o token de negócio vindo da troca do `code`. App secret e verify token são **do Commandah**, em secrets do projeto |
| webhook `?meta=<tenant>` por estabelecimento | **um webhook só** (`?meta=app`). O estabelecimento é achado pelo `entry[].id` (WABA) ou pelo `metadata.phone_number_id` |
| dono cria os 10 modelos | a função cria os 10 modelos na WABA do cliente logo depois de conectar |

Secrets novos do projeto: `META_APP_ID`, `META_APP_SECRET`, `META_VERIFY_TOKEN` e `META_CONFIG_ID` (a configuração do Embedded Signup). Quem grava é o dono, com `!`. O Claude não grava secret.

`webhookMeta(tenant, req)` continua funcionando para quem estiver no jeito manual. O caminho novo `webhookMetaApp(req)` confere a assinatura com `META_APP_SECRET`, acha o tenant e chama o mesmo processamento.

### Fluxo da conexão

1. **Antes de começar.** O assistente mostra os requisitos (WhatsApp Business atualizado, celular na mão, Facebook de quem administra) e avisa que a Evolution vai cair.
2. **Entrar no Facebook.** O SDK do Facebook (`connect.facebook.net/.../sdk.js`, carregado só nesta tela) roda `FB.login` com `config_id`, `response_type: "code"`, `override_default_response_type: true` e a coexistência ligada.
   - O `message` do Embedded Signup traz `waba_id` e `phone_number_id`, e o `FB.login` devolve o `code`.
   - A tela manda os três para a função (ação `meta_conectar`).
3. **Confirmar no celular.** Acontece dentro da janela da Meta. A tela mostra "Confirme no WhatsApp Business do celular" até a janela fechar.
4. **Pronto, e o que a função faz.** Na ação `meta_conectar`, só dono ou admin:
   1. Troca o `code` por um token de negócio (`GET /oauth/access_token` com `client_id`, `client_secret` e `code`).
   2. Lê a WABA e o número: nome exibido, número, qualidade, `is_on_biz_app` e `platform_type`.
   3. Inscreve o app nos webhooks da WABA (`POST /<waba_id>/subscribed_apps`).
   4. Pede contatos e histórico (`smb_app_data`, uma vez cada) e grava quando pediu.
   5. Cria os 10 modelos que faltarem e guarda a situação.
   6. Grava as credenciais (`whatsapp_meta_salvar` só com o token) e as colunas. Liga `motor = 'meta'`.
   7. Desliga a instância da Evolution do estabelecimento, se existir.
   8. Responde com a situação para a tela "Pronto": número, celular junto, contatos e conversas chegando com porcentagem, e mensagens prontas em análise ou aprovadas.

Cada etapa é repetível sem estragar a anterior: conectar de novo com a mesma WABA não duplica modelos nem pedidos de sync. Se o sync já foi pedido, não pede de novo. Falha no meio mostra o passo que falhou e o botão "Tentar de novo", que roda só o que falta.

### Mensagens do celular e histórico no sistema

- `smb_message_echoes`: grava como mensagem **enviada** na conversa, com "pelo celular" no lugar do nome do operador e custo zero. **Não** abre janela de 24 h.
- `history`: grava as mensagens antigas na conversa, sem tocar o aviso de mensagem nova e sem contar como não lida. A ordem segue `chunk_order` e o `progress` alimenta a barra do passo 4.
- `smb_app_state_sync`: cria ou atualiza os contatos e liga ao cliente pelo telefone, como já faz a ligação automática.
- `account_update` com desconexão: marca `meta_desconectado_em` e o motivo, volta para "WhatsApp desconectado" (faixa no topo, como a queda da Evolution) e avisa o administrador no sistema. Em `PRIMARY_INACTIVITY` o texto diz "Abra o WhatsApp Business no celular".

### Banco (migration nova, depois das `20270103*`)

- `whatsapp_instancias` ganha:
  - `meta_jeito` (`'manual'` ou `'conectar'`);
  - `meta_coexistencia` (bool);
  - `meta_conectado_em`;
  - `meta_sync_contatos_em` e `meta_sync_historico_em`;
  - `meta_historico_progresso` (0 a 100);
  - `meta_desconectado_em` e `meta_desconectado_motivo`.
- Índice único em `meta_waba_id` e em `meta_phone_id` (não nulos), para o webhook único achar um estabelecimento só.
- `whatsapp_mensagens` ganha `origem` (`'sistema'`, `'celular'` ou `'historico'`). Mensagens de `'historico'` não geram aviso.
- Uma função `security definer` acha o tenant pelo WABA ou pelo phone id, só para o `service_role`.

### Tela (visual B)

- CSP do `index.html` ganha `connect.facebook.net` (script) e `www.facebook.com` (janela/frame): mudança na CSP só com ok do dono.
- Arquivo novo `assets/js/sistema/whatsapp-conectar.js`, em tela cheia no molde da implantação (`primeiro-acesso.js`): trilha com os 4 passos, um cartão por passo, "‹ Voltar" e "Sair do assistente".
- Entrada pelo botão **Conectar WhatsApp oficial** em Configurar WhatsApp, só para dono ou admin. O caixa continua vendo a situação só para leitura.
- Passo 1: os três requisitos, o link "Meu número está no WhatsApp comum" (artigo da ajuda) e o aviso de que a Evolution cai.
- Passo 2: botão "Abrir a janela da Meta". Se o navegador bloquear a janela, mostra o aviso. Se o cliente fechar a janela, volta ao passo 2 sem erro.
- Passo 3: espera, com texto curto.
- Passo 4: situação (número, celular junto, contatos, conversas com a barra, mensagens prontas) e o botão "Ir para o WhatsApp".
- Faixa no topo da tela WhatsApp quando estiver desconectado.
- Central de Ajuda: artigo novo `whatsapp-conectar` e o `whatsapp-oficial` atualizado. NOVIDADES no PR de publicação.

## Testes (bancada)

- `fake-meta.js` ganha:
  - troca do `code`;
  - `subscribed_apps`;
  - `smb_app_data`, com recusa na segunda vez e erro `2593109` quando não há histórico;
  - criação de modelos;
  - os webhooks `history`, `smb_message_echoes`, `smb_app_state_sync` e `account_update`.
- Na tela, o SDK do Facebook é trocado por um falso que devolve `code`, `waba_id` e `phone_number_id`.
- O que os testes conferem:
  1. conectar do zero até "Pronto";
  2. conectar de novo sem duplicar;
  3. falha no meio seguida de "Tentar de novo";
  4. webhook único achando o estabelecimento certo e recusando assinatura errada;
  5. eco do celular na conversa sem custo e sem abrir janela;
  6. histórico sem aviso e na ordem;
  7. desconexão com a faixa;
  8. caixa sem o botão;
  9. Evolution desligada depois de conectar.
- Os t220–t227 continuam verdes.

## Fora do escopo

- Número novo só no sistema (sem coexistência). O Embedded Signup cobre isso, mas a tela não oferece agora.
- Ser Solution Partner (crédito compartilhado da Meta).
- Grupos, ligações e catálogo pelo sistema.
- Desconectar pelo sistema (a Meta só deixa pelo app).

## Depende do dono (fora do código)

1. CNPJ do Commandah.
2. Portfólio Meta do Commandah, **verificado**.
3. App Meta do tipo Empresa com o produto WhatsApp, a configuração do Embedded Signup (`config_id`) e o domínio `app.commandah.com.br` liberado no Login do Facebook.
4. Revisão do app pela Meta, com acesso avançado a `whatsapp_business_management` e `whatsapp_business_messaging`. A Meta pede um vídeo do fluxo, que o Claude grava na bancada quando estiver pronto.
5. Cadastro como Tech Provider.
6. Gravar os 4 secrets com `!`.

## Em aberto (decidir antes do plano)

1. **Pagamento das mensagens pagas.** Como Tech Provider, a Meta cobra no cartão **do estabelecimento**, cadastrado na conta Meta dele. Sem cartão, só saem respostas dentro da janela de 24 h. Opções:
   - (a) um passo a mais no assistente: "Cadastre o cartão na Meta", com link;
   - (b) o Commandah vira Solution Partner depois e cobra junto da mensalidade.
   - Recomendação: (a) agora e (b) quando houver volume.
2. **Clube antes do CNPJ?** O Embedded Signup exige o app aprovado, então o clube só conecta depois dos itens 1–5. Até lá segue na Evolution com o ritmo do #547. Alternativa: publicar o PR #606 no jeito manual só para o clube. Mas isso tira o número do celular, contra a decisão de hoje.
3. **Faixa de aviso de inatividade:** quantos dias sem mensagem do celular para avisar "abra o WhatsApp Business"? Proposta: 10 dias.

## Decidido pelo dono (15/12, depois do spec)

1. Pagamento: passo do cartão no assistente agora (cartão do estabelecimento na Meta); Solution Partner depois, com volume.
2. Clube: conecta só depois do CNPJ e do app aprovado; até lá fica na Evolution.
3. Aviso de inatividade: 10 dias sem eco do celular.
