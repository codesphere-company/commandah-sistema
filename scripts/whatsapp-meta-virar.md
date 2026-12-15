# Virada do WhatsApp para a API oficial da Meta (t-wameta)

> **Nota (15/12/2026): este roteiro virou reserva.** O caminho principal agora é o **Conectar com o Facebook** (Commandah como Tech Provider): `scripts/whatsapp-meta-tech-provider.md`. Use este aqui só para quem não puder conectar pelo Facebook (conta Meta própria, token manual).

Roteiro para o dono e o Claude, passo a passo. Vale para qualquer estabelecimento que troque da Evolution (não oficial) para a API oficial da Meta. Este arquivo não leva dado real: onde aparecer `<...>`, use o valor do estabelecimento na hora, direto no comando, e não grave em arquivo, commit ou conversa.

Regras que valem o roteiro todo:

- Nada de token, app secret ou verify token em arquivo, commit, print ou chat. Só dentro do comando `whatsapp_meta_salvar` (passo 4), que guarda no Vault.
- Migration em produção e deploy de função só com o "sim" do dono, escrito, em cada um.
- A virada acontece **fora do horário de funcionamento**: o número fica sem WhatsApp por alguns minutos.
- Só vira depois que os 10 modelos estiverem **Aprovados** (passo 2). Modelo em análise ou recusado trava o envio com a janela fechada.

## Antes de tudo: o que precisa estar no ar (com "sim" do dono)

**Ordem obrigatória: migrations ANTES do deploy das funções.** A função nova lê colunas e funções que só existem depois das migrations; publicada com o banco velho, ela cai para a Evolution quando falta a coluna `motor` (rede de segurança), mas a fila das cobranças (`cobranca_mensagens_reservar`) e a janela (`whatsapp_meta_janela`) dão erro. Não inverter.

1. Migrations, nesta ordem:
   - `20270103000000_whatsapp_meta.sql` (colunas do motor, Vault, custo, `whatsapp_meta_salvar`)
   - `20270103010000_whatsapp_custo_cron.sql` (conferência do custo dos últimos dias)
   - `20270103020000_cobranca_avisos_admin.sql` (avisos de recebimento ao administrador)
   - `20270103030000_whatsapp_meta_correcoes.sql` (fila sem envio em dobro, janela pela chave do telefone, motivo do "não enviada")
2. Só depois: deploy das funções `whatsapp` **e** `cardapio`. A `cardapio` importa `../whatsapp/meta.ts`: mudou o `meta.ts`, as duas precisam ser publicadas, senão o cardápio fica com a versão velha.
3. Front publicado pelo PR (merge na `main`), no horário de publicação combinado.

Enquanto o estabelecimento estiver com `motor = 'evolution'` (padrão), nada muda para ele.

## Os 10 modelos (mensagens prontas)

Nomes exatos, em português do Brasil (`pt_BR`), categoria na Meta:

| Nome | Categoria | Cabeçalho | Variáveis do corpo | Botão |
| --- | --- | --- | --- | --- |
| `conta_comanda` | utility | imagem (a comanda) | nome, valor, pix | |
| `cobranca_fiado` | utility | imagem (a comanda) | nome, valor, pix | |
| `pix_pagamento` | utility | nenhum | nome, valor, pix | |
| `nota_fiscal` | utility | nenhum | data, link | |
| `extrato_mes` | utility | nenhum | nome, mes, compras, total | |
| `cardapio_link` | utility | nenhum | link | |
| `cobranca_link` | utility | nenhum | valor | link (variável `link`) |
| `consumo_liberado` | utility | nenhum | nome | |
| `pagamento_recebido` | utility | nenhum | nome, valor, forma | |
| `codigo_acesso` | authentication | nenhum | codigo | copiar código (variável `codigo`) |

Só `conta_comanda` e `cobranca_fiado` têm cabeçalho de imagem; o envio segue o modelo (os outros nunca levam cabeçalho, e esses dois sem imagem nem chegam à Meta). A ordem das variáveis é a ordem de `{{1}}`, `{{2}}`... no texto. A fonte da verdade é `VARIAVEIS` em `supabase/functions/whatsapp/meta.ts`: conferir lá antes de criar. A prévia que fica na conversa de cada um está em `PREVIA` no mesmo arquivo.

## Passo 1. O dono cria o portfólio empresarial e o app da Meta

Feito pelo dono, no navegador, com a conta dele (o Claude acompanha e orienta):

1. Criar (ou usar) o portfólio empresarial da empresa no Meta Business.
2. Criar um app do tipo Empresa e adicionar o produto **WhatsApp**.
3. Criar a conta do WhatsApp Business (WABA) e anotar: `<waba_id>`.
4. Criar um usuário do sistema com acesso à WABA e gerar o **token permanente** (permissões `whatsapp_business_messaging` e `whatsapp_business_management`). Guardar o token só no cofre de senhas do dono, até o passo 4.
5. Anotar o **app secret** do app (Configurações do app › Básico) e escolher um **verify token** (texto longo e aleatório, só o dono e o Claude sabem).

Sai deste passo: `<waba_id>`, token, app secret, verify token. Ainda não registrar o número.

## Passo 2. Claude cria os 10 modelos e espera a aprovação

1. Criar os 10 modelos da tabela acima pela Graph API (ou pelo MCP do WhatsApp da Meta) na `<waba_id>`: `POST /<waba_id>/message_templates` com nome, idioma `pt_BR`, categoria e corpo com as variáveis.
2. Conferir a situação: `GET /<waba_id>/message_templates?fields=name,status`.
3. Esperar todos ficarem `APPROVED`. `PENDING` e `IN_APPEAL` aparecem como "Em análise" na tela; `REJECTED`, como "Recusado". Recusado: ajustar o texto e criar de novo (o nome só pode ser reaproveitado depois de apagar o recusado).
4. Só seguir quando os 10 estiverem aprovados. Quem trava é o servidor: com o modelo fora de `APPROVED` o envio devolve "Mensagem pronta aguardando aprovação da Meta."

## Passo 3. Fora do horário: liberar o número e registrar na Cloud API

Só começar com o estabelecimento fechado e o dono presente.

1. **Avisar o dono, antes de seguir (item obrigatório):** no motor Meta o aviso de "novo pedido" do cardápio digital deixa de chegar por WhatsApp no celular do número (o número sai do aplicativo). Os pedidos continuam chegando no sistema (Monitor de Pedidos e cozinha). Seguir só com o "ok" dele.
2. **Esvaziar a fila da Evolution:** conferir que não há conta esperando a vez (`select count(*) from whatsapp_fila where tenant_id = '<tenant>' and situacao = 'pendente';` = 0). Se houver, esperar sair ou, com o "sim" do dono, marcar como falhou (vão para "Não enviadas"): depois da virada essa fila não sai mais (ela é só da Evolution).
3. No celular do número da lanchonete: **tirar o número do aplicativo WhatsApp** (o número não pode estar em nenhum app para entrar na Cloud API). Apagar a conta do número no aplicativo, ou migrar, conforme a Meta pedir. A partir daqui o WhatsApp não funciona no celular.
4. No Commandah: desconectar a Evolution (Clientes › WhatsApp › Configurar WhatsApp › Desconectar). A partir daqui o sistema não manda nem recebe por esse número.
5. No app da Meta, adicionar o número e verificar pelo **código por SMS** (ou ligação). Anotar o `<phone_number_id>`.
6. Registrar o número na Cloud API (`POST /<phone_number_id>/register` com o PIN de duas etapas que o dono escolher; guardar o PIN no cofre do dono).
7. Anotar o número exibido e o nome exibido (o nome exibido passa por aprovação da Meta).

Sai deste passo: `<phone_number_id>`, número exibido, nome exibido.

## Passo 4. Gravar as credenciais no Commandah (com "sim" do dono)

Com o "sim" escrito do dono, o Claude roda no banco de produção (via CLI do Supabase desta máquina), uma vez:

```sql
select public.whatsapp_meta_salvar(
  '<tenant>', '<waba_id>', '<phone_number_id>',
  '<token>', '<app_secret>', '<verify_token>',
  '<numero exibido>', '<nome exibido>');
```

Assinatura: `whatsapp_meta_salvar(p_tenant, p_waba, p_phone, p_token, p_app_secret, p_verify, p_numero, p_nome)`, todos `text`. Só o `service_role` executa. A função:

- guarda os três segredos no Vault, com os nomes `whatsapp_meta_token:<tenant>`, `whatsapp_meta_app_secret:<tenant>` e `whatsapp_meta_verify:<tenant>`;
- grava na instância o `meta_waba_id`, `meta_phone_id`, número e nome exibidos;
- muda o `motor` do estabelecimento para `meta`;
- na virada (o estabelecimento vinha da Evolution), zera a `ultima_entrada_em` de todas as conversas dele: a janela de 24 h da Meta conta só do que chegar pela API oficial. Sem isso a lista ficaria verde e o texto livre voltaria com erro da Meta. Conferir: `select count(*) from whatsapp_conversas where tenant_id = '<tenant>' and ultima_entrada_em is not null;` = 0 logo depois do passo 4.

Depois: não deixar o comando (com os valores) em histórico de terminal, arquivo ou conversa. Conferir sem ler segredo: `select motor, meta_numero_exibido from whatsapp_instancias where tenant_id = '<tenant>';`.

## Passo 5. Webhook do app da Meta

No app da Meta (WhatsApp › Configuração › Webhook):

1. URL de retorno: `https://<projeto>.supabase.co/functions/v1/whatsapp?meta=<tenant>`
2. Verify token: o mesmo do passo 4. A Meta faz um GET e a função responde o `hub.challenge`.
3. Assinar o campo `messages` (mensagens recebidas e situação de entrega). A situação dos modelos o sistema consulta direto na Meta, não precisa de webhook para isso.
4. A função confere a assinatura de cada chamada com o app secret: se a assinatura não bate, ignora.
5. **Inscrever o app na WABA** (sem isto a Meta não manda nenhum webhook, mesmo com a URL verificada): `POST /<waba_id>/subscribed_apps` com o token. Conferir com `GET /<waba_id>/subscribed_apps` (o app aparece na lista).

## Passo 6. Teste (ainda fora do horário)

1. Abrir Clientes › WhatsApp › Configurar WhatsApp: tem de aparecer o cartão **API oficial** com número, nome, qualidade, limite diário, os 10 modelos **Aprovado** e o limite do mês (padrão R$ 100,00).
2. Mandar uma mensagem do celular de teste para o número: ela aparece em Clientes › WhatsApp.
3. Responder pela tela (janela aberta, texto livre, grátis): chega no celular.
4. Mandar um modelo (por exemplo o cardápio) a um número que não escreveu nas últimas 24 h: chega no celular e a conversa mostra a prévia.
5. Conferir o custo: a faixa do mês passa a mostrar 1 mensagem pronta e o gasto de um modelo (cerca de R$ 0,04). No dia seguinte a função confere o valor real com a Meta.
   - Conferir na Meta real a **moeda da conta** (`GET /<waba_id>?fields=currency` = `BRL`): com outra moeda o sistema não grava o valor real (fica o estimado).
   - Conferir o **corte do dia** do `pricing_analytics`: chamar `GET /<waba_id>?fields=pricing_analytics.start(<ontem 00:00 de Brasília>).end(<ontem 23:59>).granularity(DAILY)` e ver se o `start` dos pontos é 00:00 de Brasília (03:00 UTC) ou 00:00 UTC. Se for UTC, o valor de cada dia fica 3 h deslocado: anotar no HANDOFF e ajustar `conferirCustoOntem` em `meta.ts`.
6. **Conferir os códigos de limite da Meta:** o sistema trata 130429 (vazão) e 131056 (muitas mensagens para o mesmo cliente) como "espera curta" (tenta de novo em 5 min). Confirmar na documentação atual da Meta qual código vem quando o número passa do **limite de clientes por 24 h** (tier) e, se for outro, anotar no HANDOFF para tratar como "volta amanhã".
7. Só então reabrir o estabelecimento. Avisar a equipe: o número agora é da API oficial, a conversa só aceita texto livre por 24 h depois da última mensagem do cliente.

## Passo 7. Volta atrás (se algo der errado)

Só dá certo se o número **voltar ao aplicativo WhatsApp** (o número registrado na Cloud API não funciona no aplicativo até ser removido da API).

1. Remover o número da Cloud API / da WABA no app da Meta e reinstalar o WhatsApp no celular com o número (código SMS).
2. No banco (com "sim" do dono):

```sql
update whatsapp_instancias set motor = 'evolution' where tenant_id = '<tenant>';
```

3. No Commandah: Configurar WhatsApp › Conectar número e ler o QR com o celular.
4. Os segredos `whatsapp_meta_*:<tenant>` ficam no Vault (não atrapalham). Para apagar: `delete from vault.secrets where name like 'whatsapp\_meta\_%:<tenant>';`.
5. O histórico de conversas e de custo fica no banco; nada se perde.

Sem o número de volta ao aplicativo, a Evolution não conecta: nesse caso o caminho é consertar o lado da Meta (modelo recusado, número em análise), não voltar o motor.
