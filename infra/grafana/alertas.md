# Alertas do Grafana (e-mail do dono)

Criar em *Alerting › Alert rules*, pasta "Commandah", avaliação a cada 1 min, contato = e-mail do dono.
O WhatsApp de alerta sai da própria VPS; por isso os alertas de servidor vão por e-mail.

| Alerta | Consulta (PromQL) | Condição | Pendente por |
| --- | --- | --- | --- |
| VPS sem dados | `absent_over_time(up{job="vps"}[5m])` | = 1 | 0 (já olha 5 min) |
| Disco da VPS | `100 * (1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})` | > 85 | 10 min |
| Contêiner parado | `time() - container_last_seen{job="docker",name=~"evolution.*\|.*caddy.*\|.*postgres.*\|.*redis.*"}` | > 300 | 0 |
| WhatsApp desconectado | `probe_success{job="evolution"}` | < 1 | 10 min |
| CPU do Supabase | `100 * (1 - avg(rate(node_cpu_seconds_total{job="supabase",mode="idle"}[5m])))` | > 80 | 10 min |
| Conexões do Supabase | `100 * sum(pg_stat_database_num_backends{job="supabase"}) / max(pg_settings_max_connections{job="supabase"})` | > 80 | 5 min |
| Erros 5xx da Cloudflare | `100 * sum(increase(cloudflare_zone_requests_status{status=~"5.."}[10m])) / sum(increase(cloudflare_zone_requests_total{job="cloudflare"}[10m]))` | > 1 | 10 min |

Os nomes das métricas do Supabase e da Cloudflare podem variar com a versão: conferir no *Explore* antes de salvar a
regra e ajustar aqui se mudar.

## GitHub (02/12)

Dois testes HTTP em *Testing & synthetics › Synthetics*, a cada 2 min, uma sonda, URL `https://www.githubstatus.com/api/v2/components.json`,
que falham quando o corpo não casa com a expressão:

- `github-actions`: `"name":"Actions","status":"operational"`
- `github-git`: `"name":"Git Operations","status":"operational"`

Alerta "GitHub fora (check e publicação)" (uid `cmd-github-fora`, sem dados = OK): `avg_over_time(probe_success{job=~"github-actions|github-git"}[10m])` < 0.5 por 10 min. O painel da pasta Commandah é `painel-geral.json` (uid `commandah-geral`).
