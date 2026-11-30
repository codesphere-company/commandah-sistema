# Servidores no Grafana Cloud (Centro de controle, t-controle-saude)

O Centro de controle (`commandah.com.br/?controle`) mostra só os problemas dos clientes. Os servidores (VPS do
WhatsApp, contêineres do Evolution, Supabase e Cloudflare) ficam num painel do **Grafana Cloud** (plano grátis),
alimentado por um agente **Grafana Alloy** na VPS. Desenho: `docs/superpowers/specs/2026-11-30-controle-saude-design.md`.

**Regra:** a chave de serviço do Supabase e o token da Cloudflare ficam **só na VPS**, em `/opt/commandah-alloy/.env`
(root, `chmod 600`). Para o Grafana Cloud sai só o token de escrita de métricas. Nada disso vai para o GitHub.
Instalar e mexer na VPS só com o "sim" do dono.

**Risco a decidir pelo dono (revisão final, 30/11):** a chave do Supabase que o Alloy usa (`service_role` ou secreta)
passa por cima do RLS de todos os clientes; guardada na VPS do Evolution, uma invasão da VPS vira acesso total ao banco.
Alternativa: a integração hospedada do Grafana Cloud para o endpoint de métricas do Supabase (a chave fica no Grafana,
não na VPS). O `usermod -aG docker alloy` também dá ao Alloy poder de root na VPS (o cAdvisor lê o socket do Docker).

## 1. O que o dono cria (uma vez)

1. **Conta Grafana Cloud** (grátis) em grafana.com. Em *My Account › Stack › Prometheus › Details*, anote a
   *Remote Write URL* e o *Username/Instance ID*. Crie um token *Access Policy* só com `metrics:write`.
2. **Token da Cloudflare** em *My Profile › API Tokens › Create Token › Custom*: permissão *Zone › Analytics › Read*,
   só na zona `commandah.com.br`. Anote também o *Zone ID* (página da zona, coluna direita).
3. **Chave do Supabase** para o endpoint de métricas: a `service_role` (ou uma chave secreta nova só para isto, em
   *Project Settings › API Keys*). Ref do projeto: `ezfoymdesmarpunmixbs`.

## 2. Instalar na VPS (chave `~/.ssh/commandah_vps`, `root@189.24.15.163`)

```bash
ssh root@189.24.15.163 '
  apt-get install -y gpg && mkdir -p /etc/apt/keyrings &&
  wget -q -O - https://apt.grafana.com/gpg.key | gpg --dearmor > /etc/apt/keyrings/grafana.gpg &&
  echo "deb [signed-by=/etc/apt/keyrings/grafana.gpg] https://apt.grafana.com stable main" > /etc/apt/sources.list.d/grafana.list &&
  apt-get update && apt-get install -y alloy &&
  mkdir -p /opt/commandah-alloy && chmod 700 /opt/commandah-alloy && usermod -aG docker alloy'
scp infra/grafana/config.alloy root@189.24.15.163:/etc/alloy/config.alloy
```

Na VPS, crie `/opt/commandah-alloy/.env` (`chmod 600`, dono root):

```
GCLOUD_PROM_URL=https://prometheus-prod-XX-prod-XX.grafana.net/api/prom/push
GCLOUD_PROM_USER=<Instance ID>
GCLOUD_TOKEN=<token metrics:write>
SUPABASE_REF=ezfoymdesmarpunmixbs
SUPABASE_SECRET=<chave service_role ou secreta>
CF_API_TOKEN=<token Analytics Read>
CF_ZONE=<Zone ID do commandah.com.br>
EVOLUTION_URL=http://127.0.0.1:8080
EVOLUTION_KEY=<AUTHENTICATION_API_KEY do Evolution>
EVOLUTION_INSTANCE=<nome da instância do WhatsApp de alertas>
```

Ligue o `.env` e o limite de memória no serviço (`systemctl edit alloy`):

```
[Service]
EnvironmentFile=/opt/commandah-alloy/.env
MemoryMax=200M
```

```bash
ssh root@189.24.15.163 'alloy fmt /etc/alloy/config.alloy && systemctl daemon-reload && systemctl enable --now alloy && systemctl restart alloy'
```

## 3. Conferir

- `systemctl status alloy` ativo; `systemctl show alloy -p MemoryCurrent` abaixo de 200 MB.
- No Grafana *Explore*: `node_cpu_seconds_total`, `container_last_seen{name=~"evolution.*"}`, `probe_success{job="evolution"}`,
  alguma série `pg_*`/`node_*` do Supabase (`job="supabase"`) e `cloudflare_zone_requests_total`.
- Importar `painel-servidores.json` (*Dashboards › New › Import*, escolher a fonte Prometheus do stack).
- Criar os alertas de `alertas.md` e testar um com o botão *Test* da regra.
- Copiar o endereço do painel para `CONTROLE_GRAFANA_URL` em `assets/js/core/config.js` (bump + checagens).
- Desligar o coletor antigo: remover a linha do cron de `/opt/commandah-coletor/coletor.sh` (ver `infra/coletor/README.md`).
