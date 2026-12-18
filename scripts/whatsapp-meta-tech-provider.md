# WhatsApp oficial: Commandah como Tech Provider ("Conectar com o Facebook")

Roteiro do dono, passo a passo. Com ele, cada estabelecimento conecta o próprio número em Configurações › WhatsApp › **Conectar com o Facebook**, sem o dono do Commandah mexer na Meta de cada cliente. Desenho: `docs/superpowers/specs/2026-12-15-whatsapp-conectar-design.md`.

Este arquivo não leva dado real. Onde aparecer `<...>`, use o valor na hora, direto na tela ou no comando, e não grave em arquivo, commit ou conversa.

Regras do roteiro todo:

- Token, app secret e verify token nunca vão para arquivo, commit, print ou chat. Os 4 secrets (passo 9) o dono grava com `!`; o Claude não grava secret.
- Migration, deploy, secret e merge só com o "sim" escrito do dono, em cada um.
- O sistema só é publicado às 07:00 (robô). Os passos 1 a 8 são na Meta e não mexem no sistema.
- O jeito manual (`scripts/whatsapp-meta-virar.md`) continua valendo como reserva para quem não puder usar o Facebook.

## Passo 1. Portfólio do Commandah e verificação

Depende do CNPJ do Commandah.

1. No Meta Business Suite, criar (ou usar) o portfólio empresarial do Commandah.
2. Em Configurações da empresa › Central de segurança, iniciar a **verificação da empresa** (CNPJ, endereço, telefone e documento que a Meta pedir).
3. Esperar a aprovação. Sem portfólio verificado o app não passa na revisão (passo 7).

## Passo 2. App do tipo Empresa e produto WhatsApp

1. Em developers.facebook.com, criar um app do tipo **Empresa**, ligado ao portfólio do passo 1.
2. Adicionar o produto **WhatsApp**.
3. Anotar o **ID do app** (vira `META_APP_ID`) e o **segredo do app**, em Configurações › Básico (vira `META_APP_SECRET`). Guardar só no cofre de senhas do dono.

## Passo 3. Login do Facebook para Empresas e Embedded Signup

1. Adicionar o produto **Login do Facebook para Empresas**.
2. Criar uma **configuração** do tipo WhatsApp Embedded Signup, com as permissões `whatsapp_business_management` e `whatsapp_business_messaging`, e a **coexistência** ligada (o número continua no celular).
3. Anotar o **ID da configuração** (`config_id`; vira `META_CONFIG_ID`).

## Passo 4. Domínio

Em Login do Facebook para Empresas › Configurações:

1. Domínios permitidos para o SDK JavaScript e URIs de redirecionamento válidos: `https://app.commandah.com.br`.
2. Ligar "Login com o SDK JavaScript".
3. Em Configurações › Básico, domínio do app: `app.commandah.com.br`.

## Passo 5. Webhook do app

Em WhatsApp › Configuração › Webhook:

1. URL de retorno: `https://<projeto>.supabase.co/functions/v1/whatsapp?meta=app`
2. Verify token: um texto longo e aleatório que só o dono sabe (o mesmo valor vira `META_VERIFY_TOKEN`). A Meta faz um GET e a função responde o `hub.challenge`; **só passa depois do passo 9 (secrets) e do deploy (passo 10)**. Se a URL for verificada antes, falha: volte aqui depois.
3. Assinar os campos: `messages`, `smb_message_echoes`, `history`, `smb_app_state_sync`, `account_update`.

## Passo 6. Modelos de mensagem

Os 10 modelos continuam sendo criados em cada WABA (tabela e nomes em `scripts/whatsapp-meta-virar.md`, "Os 10 modelos"). Quem cria é o Claude, pela Graph API, depois que o estabelecimento conecta. Sem os modelos aprovados só saem respostas dentro da janela de 24 h.

## Passo 7. Revisão do app e vídeo

1. Pedir **acesso avançado** a `whatsapp_business_management` e `whatsapp_business_messaging` (Revisão do app).
2. A Meta pede um vídeo do fluxo completo: entrar no Facebook, escolher o número, confirmar no celular, tela "Pronto" e uma mensagem enviada e recebida. O Claude grava o vídeo na bancada quando o dono pedir.
3. Colocar o app em modo **Ativo** depois da aprovação.

## Passo 8. Tech Provider

1. Em Configurações da empresa, concluir o cadastro como **Tech Provider** (aceitar os termos e, se pedido, a revisão adicional).
2. Conferir o aviso de pagamento: a Meta cobra as mensagens pagas no cartão do **estabelecimento**, cadastrado na conta Meta dele. Sem cartão só saem respostas na janela de 24 h.

## Passo 9. Os 6 secrets (só com "sim"; o dono roda com `!`)

Secrets do projeto, nomes exatos:

```
! npx supabase secrets set META_APP_ID=<id do app> --project-ref <projeto>
! npx supabase secrets set META_APP_SECRET=<segredo do app> --project-ref <projeto>
! npx supabase secrets set META_VERIFY_TOKEN=<verify token do passo 5> --project-ref <projeto>
! npx supabase secrets set META_CONFIG_ID=<config_id do passo 3> --project-ref <projeto>
! npx supabase secrets set META_SYSTEM_USER_ID=<id do usuário do sistema commandah-servidor> --project-ref <projeto>
! npx supabase secrets set META_SYSTEM_TOKEN=<token "Nunca expira" do commandah-servidor> --project-ref <projeto>
```

Conferir sem ler valor: `npx supabase secrets list --project-ref <projeto>` (só os nomes). O token de cada estabelecimento vai para o Vault (`whatsapp_meta_token:<tenant>`) sozinho, quando ele conecta.

18/12/2026: o modelo de Cadastro Incorporado da Meta dá token de 60 dias. Com `META_SYSTEM_TOKEN` e `META_SYSTEM_USER_ID`, a conexão atribui a conta do cliente ao usuário do sistema `commandah-servidor` (`POST /<waba>/assigned_users`, MANAGE) e guarda o token permanente no Vault. Sem eles, guarda o de 60 dias (o log avisa).

## Passo 10. Ordem de publicação (cada item com "sim")

O Claude roda os itens técnicos; você só diz "sim" em cada um (os secrets do passo 9 você roda com `!`).

1. **Antes de qualquer coisa**, `deno check` em `supabase/functions/whatsapp` e `supabase/functions/cardapio` (o deno não está instalado neste PC: instalar ou rodar onde houver).
2. **Conferir o banco (só leitura)** antes da migration nova: não pode haver `waba` nem `phone` repetidos em `whatsapp_instancias` (a migration cria índice único e falharia):
   ```sql
   select meta_waba_id, count(*) from whatsapp_instancias where meta_waba_id is not null group by 1 having count(*) > 1;
   select meta_phone_id, count(*) from whatsapp_instancias where meta_phone_id is not null group by 1 having count(*) > 1;
   ```
   As duas têm de voltar vazias.
3. Migrations do WhatsApp, nesta ordem, cada uma com `migration repair`: `20270103040000_whatsapp_meta`, `20270103050000_whatsapp_custo_cron`, `20270103060000_cobranca_avisos_admin`, `20270103070000_whatsapp_meta_correcoes` e depois `20270108010000_whatsapp_conectar`. As `dono_*` (`20270103000000` e `20270103010000`) já estão na main e seguem o fluxo delas; se ainda não aplicadas em produção, aplicar antes, pela ordem do nome. A versão (número antes do nome) tem de ser única: conferir com `ls supabase/migrations` antes do push.
4. Secrets (passo 9).
5. Deploy das funções `whatsapp` **e** `cardapio` (a `cardapio` importa `../whatsapp/meta.ts`).
6. Webhook (passo 5): agora a Meta consegue verificar a URL.
7. **Merge** do PR às 07:00 (o CSP libera `connect.facebook.net` e `www.facebook.com`).
8. Entrada em NOVIDADES e artigo `whatsapp-conectar-facebook` na Central de Ajuda já vão no mesmo PR.

## Passo 11. Primeiro teste real (um estabelecimento, de dia, sem pressa)

1. Configurações › WhatsApp › Conectar com o Facebook, como dono/admin. Seguir "Antes de começar › Entrar no Facebook › Confirmar no celular › Pronto".
2. **Conferir o número achado:** o evento da coexistência chega só com o `waba_id`; o servidor busca o número em `GET /<waba>/phone_numbers`. Com **1 número** conecta; com **0 ou mais de 1** falha no passo "dados". Anotar qual caso apareceu e, se falhar, o que a conta tinha.
3. Mandar uma mensagem de um celular de teste: chega no sistema (uma vez só: o webhook da Evolution ignora estabelecimento com `motor = 'meta'`, para não duplicar).
4. Responder pelo sistema e pelo celular: os dois aparecem na conversa (eco do celular).
5. Conferir que o histórico entrou (`history`) com a direção certa (enviada/recebida).
6. Conferir o cartão da tela: situação, número, qualidade, limite e custo do mês.

## Regras de uso que o cliente precisa saber

- **Inatividade:** o celular precisa abrir o WhatsApp Business pelo menos a cada 14 dias. Sem abrir, a Meta desconecta (`PRIMARY_INACTIVITY`). O sistema avisa a partir de 10 dias sem eco do celular ("Abra o WhatsApp Business no celular").
- **Desconectar** só pelo aplicativo: Configurações › Conta › Plataforma comercial. O sistema não desconecta.
- Um número só por estabelecimento; só dono/admin conectam; o caixa só vê a situação.
