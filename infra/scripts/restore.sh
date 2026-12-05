#!/usr/bin/env bash
# Restore a database dump made by backup.sh into the running postgres container.
#
#   ./infra/scripts/restore.sh backups/db-20261124-023000.dump
#
# DESTRUCTIVE: replaces the contents of the database. Stop the app first:  docker compose --profile app stop api web nginx
set -euo pipefail
cd "$(dirname "$0")/../.."
FILE="${1:?Usage: restore.sh <dump file>}"
[ -f "$FILE" ] || { echo "No such file: $FILE" >&2; exit 1; }

env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '"' || true; }
PGUSER="$(env_value POSTGRES_USER)"; PGUSER="${PGUSER:-fonehaus}"
PGDB="$(env_value POSTGRES_DB)"; PGDB="${PGDB:-fonehaus_shop}"

read -r -p "This will REPLACE database '$PGDB' with $FILE. Type the database name to continue: " answer
[ "$answer" = "$PGDB" ] || { echo "Aborted."; exit 1; }

docker compose exec -T postgres pg_restore -U "$PGUSER" -d "$PGDB" --clean --if-exists --no-owner --single-transaction < "$FILE"
echo "Restored. Restart the app:  docker compose --profile app up -d"
