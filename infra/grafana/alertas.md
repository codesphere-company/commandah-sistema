# Alertas do Grafana (e-mail do dono)

Criar em *Alerting › Alert rules*, pasta "Commandah", avaliação a cada 1 min, contato = e-mail do dono.
O WhatsApp de alerta sai da própria VPS; por isso os alertas de servidor vão por e-mail.

| Alerta | Consulta (PromQL) | Condição | Pendente por |
| --- | --- | --- | --- |
| VPS sem dados | `absent_over_time(up{job="prometheus.scrape.vps"}[5m])` | = 1 | 0 (já olha 5 min) |
| Disco da VPS | `100 * (1 - node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes{mountpoint="/"})` | > 85 | 10 min |
| Contêiner parado | `time() - container_last_seen{name=~"evolution.*\|.*caddy.*\|.*postgres.*\|.*redis.*"}` | > 300 | 0 |
| WhatsApp desconectado | `probe_success{job=~".*evolution.*"}` | < 1 | 10 min |
| CPU do Supabase | `100 * (1 - avg(rate(node_cpu_seconds_total{job="prometheus.scrape.supabase",mode="idle"}[5m])))` | > 80 | 10 min |
| Conexões do Supabase | `100 * sum(pg_stat_database_num_backends{job="prometheus.scrape.supabase"}) / max(pg_settings_max_connections{job="prometheus.scrape.supabase"})` | > 80 | 5 min |
| Erros 5xx da Cloudflare | `100 * sum(increase(cloudflare_zone_requests_status{status=~"5.."}[10m])) / sum(increase(cloudflare_zone_requests_total[10m]))` | > 1 | 10 min |

Os nomes das métricas do Supabase e da Cloudflare podem variar com a versão: conferir no *Explore* antes de salvar a
regra e ajustar aqui se mudar.
