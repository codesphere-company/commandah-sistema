# Coletor da VPS (Centro de controle, etapa 4)

> **Substituído pelo Grafana Alloy (30/11, t-controle-saude):** ver `infra/grafana/README.md`. Depois que o Alloy estiver
> mandando, desligue este coletor: `crontab -e` no root e apague a linha de `/opt/commandah-coletor/coletor.sh`
> (a pasta pode ficar). As tabelas `plataforma_vps`/`plataforma_uso_diario` e a função `vps_sinal` ficam até uma limpeza futura.

Manda a cada 5 min o uso da VPS do WhatsApp (CPU, memória, disco, os 4 serviços do Evolution) para o Centro de
controle (`commandah.com.br/?controle`, bloco Servidores). Desenho: `docs/superpowers/specs/2026-11-28-centro-controle-etapa4-design.md`.

Precisa da migration `20261202000000_controle_servidores` aplicada. Instalação só com o "sim" do dono.

## 1. Segredo (Claude, na pasta do repositório)

Gere um segredo hexadecimal e grave no vault do Supabase com o nome `vps_segredo`:

```bash
SEG=$(openssl rand -hex 32)
npx supabase db query --linked --yes "select vault.create_secret('$SEG', 'vps_segredo')" < /dev/null
```

Para trocar depois, use `vault.update_secret` no mesmo nome e atualize o `.env` da VPS. O segredo não vai para o
GitHub.

## 2. Instalar na VPS (chave `~/.ssh/commandah_vps`, `root@189.24.15.163`)

```bash
ssh root@189.24.15.163 'mkdir -p /opt/commandah-coletor && chmod 700 /opt/commandah-coletor'
scp infra/coletor/coletor.sh root@189.24.15.163:/opt/commandah-coletor/coletor.sh
ssh root@189.24.15.163 'chmod 700 /opt/commandah-coletor/coletor.sh'
```

Na VPS, crie `/opt/commandah-coletor/.env` com `chmod 600`:

```
SUPABASE_URL=https://ezfoymdesmarpunmixbs.supabase.co
SUPABASE_ANON_KEY=<a chave anon pública do site, a mesma de core/config.js>
VPS_SEGREDO=<o segredo do passo 1>
```

Agende no cron do root (`crontab -e`):

```
*/5 * * * * /opt/commandah-coletor/coletor.sh >/dev/null 2>&1
```

## 3. Conferir

- `COLETOR_DRY=1 /opt/commandah-coletor/coletor.sh` imprime o que seria mandado (sem o segredo).
- `/opt/commandah-coletor/coletor.sh` e, no banco, `select visto_em from plataforma_vps` deve ser de agora.
- No painel, o cartão "VPS do WhatsApp" mostra "Último sinal agora".
