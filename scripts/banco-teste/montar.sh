#!/bin/bash
# Monta um banco de teste do zero: stubs do Supabase + todas as migrations, na ordem.
# Usado pelo CI (teste-isolamento.yml) e na máquina local. Nada aqui fala com produção.
# Conexão pelas variáveis padrão do psql (PGHOST, PGPORT, PGUSER); banco em PGDATABASE (padrão commandah).
set -e
D="$(cd "$(dirname "$0")" && pwd)"
REPO="$(cd "$D/../.." && pwd)"
DB=${PGDATABASE:-commandah}
P() { psql -v ON_ERROR_STOP=1 -q "$@"; }
P -d postgres -c "drop database if exists $DB" >/dev/null
P -d postgres -c "create database $DB" >/dev/null
P -d "$DB" -f "$D/stubs.sql" >/dev/null
n=0
for f in "$REPO"/supabase/migrations/*.sql; do
  if ! out=$(P -d "$DB" -f "$f" 2>&1); then echo "FALHOU: $(basename "$f")"; echo "$out" | tail -5; exit 1; fi
  n=$((n+1))
done
echo "banco $DB montado: $n migrations"
