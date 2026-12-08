# Recuperação de desastre: remontar o Commandah do backup

Roteiro para quando o projeto do Supabase (`ezfoymdesmarpunmixbs`) for perdido de vez e o sistema tiver que voltar
num projeto novo. Ensaiado em 08/12/2026 na bancada local: backup aberto, banco novo montado pelas migrations e dados
restaurados com as contagens iguais às da produção (1.643 vendas, 1.620 sócios, 56 logins, 1.399 NFC-e).

Se o Supabase só caiu (fora do ar por um tempo), **não use este roteiro**: veja a queda de 01/12 no `HANDOFF.md`
(Restart project) e espere. Enquanto isso o computador do caixa continua vendendo sem internet.

## O que o backup tem e o que não tem

| Vai no backup (todo dia) | NÃO vai no backup (refazer à mão) |
| --- | --- |
| Todas as tabelas do schema `public` (vendas, sócios, fiado, caixa, notas, cadastros em `app_data`, impressoras, WhatsApp, cobrança) | Senhas guardadas no cofre do banco (`vault`): token da Brasil NFe de cada estabelecimento e os segredos dos jobs (`cobranca_segredo`, `notas_entrada_segredo`, `controle_segredo`, `mensalidade_segredo`, `vps_segredo`) |
| Logins (`auth.users` e `auth.identities`), com as senhas já embaralhadas | Jobs agendados (`pg_cron`): são recriados pelas migrations |
| | Secrets das Edge Functions (lista no passo 5) |
| | Configurações do painel do Supabase: login, captcha, URLs de redirecionamento, e-mail |
| | Webhooks cadastrados fora: Evolution (WhatsApp), ConnectTEF, Mercado Pago |

## Onde estão os backups e a senha

- **GitHub:** Actions › Backup Supabase DB › execução › Artifacts › `supabase-backup-criptografado` (guarda 90 dias).
- **Google Drive do clube:** pasta `Commandah-backup` (guarda 120 dias).
- Cada backup tem dois arquivos: `public-AAAAMMDDTHHMMSSZ.dump.gpg` e `auth-AAAAMMDDTHHMMSSZ.dump.gpg`.
- **Senha:** no gerenciador de senhas do dono, como "Commandah - senha do backup (BACKUP_PASSPHRASE)". Trocada em
  08/12/2026: backups anteriores a 08/12 18:45 UTC usam a senha antiga, que se perdeu, e não abrem.
- Sem a senha nenhum backup abre. Se trocar a senha, rode um backup na hora (Actions › Run workflow).

## Passo a passo

Ferramentas: Postgres 17 ou mais novo no PC (`pg_restore`, `psql`), `gpg` (vem no Git Bash) e o CLI do Supabase.

1. **Abrir o backup** numa pasta só sua (o gpg pede a senha). Os arquivos abertos têm os dados dos sócios e as
   senhas embaralhadas dos logins: apague no fim (passo 11).

   ```bash
   umask 077; mkdir -p ~/restauro && cd ~/restauro
   gpg --decrypt public-AAAAMMDDTHHMMSSZ.dump.gpg > public.dump
   gpg --decrypt auth-AAAAMMDDTHHMMSSZ.dump.gpg   > auth.dump
   ```

2. **Criar o projeto novo** no Supabase (mesma região, São Paulo) e ligar as extensões `pg_cron`, `pg_net` e `vault`.
   Anote o endereço novo (`https://<ref>.supabase.co`), a chave pública (publishable/anon) e a connection string do
   Session pooler.

3. **Montar as tabelas pelas migrations**, na ordem, como o CI faz. Antes, ligue o CLI ao projeto NOVO: sem isso o
   `--linked` aponta para o projeto antigo.

   ```bash
   npx supabase link --project-ref <ref novo>
   for f in supabase/migrations/*.sql; do npx supabase db query --linked --yes -f "$f" < /dev/null || break; done
   ```

   Antes, troque `ezfoymdesmarpunmixbs` pelo ref novo nas migrations que agendam jobs com `net.http_post`
   (`grep -ln ezfoymdesmarpunmixbs supabase/migrations`), senão os jobs chamam o projeto antigo.

4. **Restaurar só os dados**, primeiro os logins (as tabelas do `public` apontam para `auth.users`). As migrations
   semeiam algumas linhas: esvazie o `public` antes para não dar chave repetida.

   ```bash
   DB="<connection string do Session pooler>"
   psql "$DB" -c "do \$\$ declare t text; begin for t in select format('%I.%I',schemaname,tablename) from pg_tables where schemaname='public' loop execute 'truncate '||t||' cascade'; end loop; end \$\$;"
   pg_restore -d "$DB" --data-only --no-owner auth.dump
   pg_restore -d "$DB" --data-only --no-owner --disable-triggers public.dump
   ```

   Confira as contagens (vendas, sócios, `app_data`, logins) com as do último dia conhecido.

5. **Segredos**, sempre por arquivo, nunca digitados no comando (o `npx` repete o comando na tela e o terminal guarda
   no histórico). Cofre: um `.sql` com `select vault.create_secret('<valor>', '<nome>');` por linha (nomes na tabela
   acima), rodado com `npx supabase db query --linked --yes -f segredos.sql`. Edge Functions: um `segredos.env` com
   `NOME=valor` por linha, enviado com `npx supabase secrets set --env-file segredos.env`. Apague os dois arquivos logo
   depois. Lista das Edge Functions: `ALLOWED_ORIGINS`, `BRASILNFE_API`, `BRASILNFE_TOKEN`,
   `CARDAPIO_SEGREDO`, `COBRANCA_SEGREDO`, `CONNECTTEF_CHAVE`, `CONNECTTEF_URL`, `CONNECTTEF_TOKEN_AVISO`,
   `CONTROLE_SEGREDO`, `EVOLUTION_API_KEY`, `EVOLUTION_URL`, `GEMINI_API_KEY`, `MENSALIDADE_SEGREDO`,
   `MP_PLATAFORMA_TOKEN`, `NOTAS_ENTRADA_SEGREDO`, `SITE_URL`, `TURNSTILE_SECRET`, `WHATSAPP_WEBHOOK_URL` (lista
   completa: `grep -rhoE "Deno.env.get\('[A-Z_]+'\)" supabase/functions | sort -u`). O token da Brasil NFe de cada
   estabelecimento é cadastrado de novo na tela da NFC-e.

6. **Publicar as Edge Functions** no projeto novo:
   `npx supabase functions deploy <nome> --project-ref <ref> --use-api --yes` para cada pasta de `supabase/functions`
   (`whatsapp` com `--no-verify-jwt`).

7. **Apontar o site para o projeto novo:** troque o endereço e a chave pública em `assets/js/core/config.js`,
   `painel/painel.js`, `publico/cardapio.js`, `publico/pagar.js`, nas metas CSP de `index.html`, `cardapio.html`,
   `pagar.html` e `painel/index.html`, e em `supabase/functions/*/index.ts` onde aparecer. Rode
   `node scripts/bump-version.js`, abra o PR e publique.

8. **Painel do Supabase:** captcha (Turnstile) ligado com a chave secreta, URL do site `https://commandah.com.br`,
   redirecionamentos e e-mail como no projeto antigo.

9. **Fora do Supabase:**
   - Agente de impressão: o endereço padrão está em `agente-impressao/src/Config.cs`; publicar versão nova ou trocar
     o endereço nas configurações de cada computador e parear de novo.
   - Webhooks: Evolution (WhatsApp), ConnectTEF e Mercado Pago passam a apontar para as funções do projeto novo.
   - GitHub: troque o secret `SUPABASE_DB_URL` pela connection string nova e rode o backup na hora.

10. **Duas etapas do dono:** os fatores de 2 etapas (`auth.mfa_factors`) não vão no backup. Logo depois de restaurar,
    o dono cadastra o código de 2 etapas de novo; até isso, a conta dele entra só com a senha.

11. **Apagar os arquivos abertos:** `rm -rf ~/restauro` (os `.gpg` continuam no GitHub e no Drive).

12. **Conferir no clube:** entrar com PIN, abrir o caixa, vender, imprimir a ficha, emitir uma NFC-e e ver a venda
    no relatório. Aparelhos abertos precisam recarregar a página.

## Ensaio

O backup é restaurado sozinho todo dia pelo workflow (conferência de linhas por tabela). O ensaio completo deste
roteiro (abrir com a senha, montar pelas migrations, restaurar só os dados) foi feito em 08/12/2026; repetir a cada
3 meses ou depois de trocar a senha.
