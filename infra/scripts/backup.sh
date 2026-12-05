#!/usr/bin/env bash
# Nightly backup: PostgreSQL dump + uploaded files (product images AND private payment receipts).
#
#   ./infra/scripts/backup.sh                 # writes to ./backups, keeps 14 days
#   BACKUP_DIR=/mnt/backup KEEP_DAYS=30 ./infra/scripts/backup.sh
#
# Cron example (02:30 every night):   30 2 * * * cd /opt/fonehaus-shop && ./infra/scripts/backup.sh >> backups/backup.log 2>&1
# Also keep a copy of .env somewhere safe and OFF this server: without PAYMENT_SECRETS_KEY the stored gateway
# credentials cannot be decrypted, and without JWT secrets every session is invalidated.
set -euo pipefail
cd "$(dirname "$0")/../.."

BACKUP_DIR="${BACKUP_DIR:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"
umask 077

env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '"' || true; }
PGUSER="$(env_value POSTGRES_USER)"; PGUSER="${PGUSER:-fonehaus}"
PGDB="$(env_value POSTGRES_DB)"; PGDB="${PGDB:-fonehaus_shop}"

echo "[$STAMP] dumping database $PGDB"
docker compose exec -T postgres pg_dump -U "$PGUSER" -d "$PGDB" --format=custom --no-owner > "$BACKUP_DIR/db-$STAMP.dump"

echo "[$STAMP] archiving uploads"
VOLUME="$(docker compose config --format json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(JSON.parse(s).volumes.uploads.name))" 2>/dev/null || echo fonehaus-shop_uploads)"
docker run --rm -v "$VOLUME":/data:ro -v "$(cd "$BACKUP_DIR" && pwd)":/backup alpine \
  sh -c 'umask 077 && tar czf "/backup/uploads-'"$STAMP"'.tgz" -C /data .'

echo "[$STAMP] pruning backups older than $KEEP_DAYS days"
find "$BACKUP_DIR" -maxdepth 1 -type f \( -name 'db-*.dump' -o -name 'uploads-*.tgz' \) -mtime +"$KEEP_DAYS" -delete
ls -lh "$BACKUP_DIR" | tail -n 6
