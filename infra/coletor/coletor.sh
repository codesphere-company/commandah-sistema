#!/bin/bash
# Coletor da VPS do WhatsApp para o Centro de controle (etapa 4, 28/11/2026).
# Desenho: docs/superpowers/specs/2026-11-28-centro-controle-etapa4-design.md. Instalação: infra/coletor/README.md.
# A cada 5 min (cron do root) manda CPU (média de 5 min), memória, disco e se os 4 serviços do Evolution estão no ar
# para a função vps_sinal do Supabase, com o segredo do vault 'vps_segredo'. Falha em silêncio: o painel mostra
# "sem sinal" depois de 15 min. Um curl só, sem nada instalado além do que o Ubuntu já tem.
# COLETOR_DRY=1 só imprime o que mandaria, sem o segredo (para conferir).
set -u
ENV_FILE="${COLETOR_ENV:-/opt/commandah-coletor/.env}"
if [ "${COLETOR_DRY:-}" != "1" ]; then
  [ -r "$ENV_FILE" ] || exit 0
  # shellcheck disable=SC1090
  . "$ENV_FILE"
fi

ncpu=$(nproc)
load5=$(awk '{print $2}' /proc/loadavg)
cpu=$(awk -v l="$load5" -v n="$ncpu" 'BEGIN { printf "%.1f", l / n * 100 }')
read -r mem_total mem_livre < <(free -m | awk '/^Mem:/ { print $2, $7 }')
mem_usada=$((mem_total - mem_livre))
read -r disco_total disco_usado < <(df -BG --output=size,used / | tail -1 | tr -d 'G')

servicos=""
for nome in evolution-evolution-1 evolution-caddy-1 evolution-postgres-1 evolution-redis-1; do
  if [ "$(docker inspect -f '{{.State.Running}}' "$nome" 2>/dev/null)" = "true" ]; then ok=true; else ok=false; fi
  servicos="${servicos}${servicos:+,}{\"nome\":\"$nome\",\"ok\":$ok}"
done
dados="{\"cpu\":$cpu,\"memUsadaMb\":$mem_usada,\"memTotalMb\":$mem_total,\"discoUsadoGb\":$disco_usado,\"discoTotalGb\":$disco_total,\"servicos\":[$servicos]}"

if [ "${COLETOR_DRY:-}" = "1" ]; then printf '%s\n' "$dados"; exit 0; fi

# O segredo vai pelo stdin do curl (não aparece na lista de processos). Só hexadecimal: não precisa escapar.
printf '{"p_segredo":"%s","p":%s}' "$VPS_SEGREDO" "$dados" | curl -s -m 20 -o /dev/null -X POST \
  "$SUPABASE_URL/rest/v1/rpc/vps_sinal" \
  -H "apikey: $SUPABASE_ANON_KEY" -H "Authorization: Bearer $SUPABASE_ANON_KEY" -H "Content-Type: application/json" \
  --data-binary @- || true
