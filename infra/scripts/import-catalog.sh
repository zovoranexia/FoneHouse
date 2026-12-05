#!/usr/bin/env bash
# Load a catalog archive made by export-catalog.sh into THIS installation (typically a demo).
#
#   ./infra/scripts/import-catalog.sh backups/catalog-20261125-103000.tgz
#
# What it does, in one database transaction (all or nothing):
#   1. refuses to run if this database already has orders (the catalog is replaced, which would disconnect them);
#      FORCE=1 overrides that;
#   2. refuses if the database schema version differs from the one the archive came from (deploy the same code first);
#   3. replaces categories, brands, products, variants and images (and hero slides, announcements, flash sales when the
#      archive contains them) with the archived ones;
# then copies the picture files into the uploads volume.
# Customers, orders, staff accounts, payment settings and store settings of this installation are not touched.
#
# Environment: CATALOG_DB (default POSTGRES_DB from .env), UPLOADS_VOLUME (default <compose project>_uploads),
# FORCE=1, ANY_VERSION=1 (skip the schema-version check; not recommended).
# Cached pages may show the old catalog for up to two minutes; `docker compose --profile app restart api web` shows it at once.
set -euo pipefail
cd "$(dirname "$0")/../.."

FILE="${1:?Usage: import-catalog.sh <catalog-*.tgz>}"
[ -f "$FILE" ] || { echo "No such file: $FILE" >&2; exit 1; }

env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '"' || true; }
PGUSER="$(env_value POSTGRES_USER)"; PGUSER="${PGUSER:-fonehaus}"
PGDB="${CATALOG_DB:-$(env_value POSTGRES_DB)}"; PGDB="${PGDB:-fonehaus_shop}"
VOLUME="${UPLOADS_VOLUME:-${COMPOSE_PROJECT_NAME:-fonehaus-shop}_uploads}"
# GNU tar reads "C:\path" as host "C" (Git Bash on Windows); --force-local keeps paths literal wherever it is supported.
TAR=(tar); tar --force-local --version >/dev/null 2>&1 && TAR=(tar --force-local)
psql_q() { docker compose exec -T postgres psql -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=1 -X -q -At "$@"; }

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
"${TAR[@]}" -xzf "$FILE" -C "$WORK"
[ -f "$WORK/manifest.json" ] || { echo "Not a catalog archive (no manifest.json)." >&2; exit 1; }

json_field() { sed -n "s/.*\"$1\": *\"\{0,1\}\([^\",]*\)\"\{0,1\},\{0,1\}$/\1/p" "$WORK/manifest.json" | head -n1; }
ARCHIVE_MIGRATION="$(json_field migration)"
TABLES="$(json_field tables)"
LOCAL_MIGRATION="$(psql_q -c "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC, migration_name DESC LIMIT 1")"
echo "Archive: $(json_field exportedAt) from '$(json_field sourceDatabase)'. Tables: $TABLES"
if [ "$ARCHIVE_MIGRATION" != "$LOCAL_MIGRATION" ] && [ "${ANY_VERSION:-0}" != "1" ]; then
  echo "The database schema differs (archive: $ARCHIVE_MIGRATION, here: $LOCAL_MIGRATION). Deploy the same code version here first." >&2
  exit 1
fi

has() { case " $TABLES " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
ORDERED="categories brands products product_variants product_images hero_slides announcements flash_sales flash_sale_products"

{
  echo "BEGIN;"
  echo "SET LOCAL fonehaus.force = '${FORCE:-0}';"
  cat <<'SQL'
DO $$ BEGIN
  IF (SELECT count(*) FROM orders) > 0 AND current_setting('fonehaus.force') <> '1' THEN
    RAISE EXCEPTION 'This database already has orders. Importing replaces the catalog and would disconnect them. Re-run with FORCE=1 if you really want that.';
  END IF;
END $$;
SQL
  if has hero_slides; then
    echo 'DELETE FROM flash_sale_products; DELETE FROM flash_sales; DELETE FROM hero_slides; DELETE FROM announcements;'
  fi
  # Children first. Categories point at their parents with ON DELETE RESTRICT, so detach them before deleting.
  echo 'DELETE FROM product_images; DELETE FROM product_variants; DELETE FROM products; DELETE FROM brands;'
  echo 'UPDATE categories SET "parentId" = NULL; DELETE FROM categories;'
  echo 'CREATE TEMP TABLE _stage (j text) ON COMMIT DROP;'
  for t in $ORDERED; do
    has "$t" || continue
    echo 'TRUNCATE _stage;'
    echo 'COPY _stage FROM STDIN (FORMAT csv);'
    cat "$WORK/$t.jsonl"
    echo '\.'
    echo "INSERT INTO \"$t\" SELECT (jsonb_populate_record(NULL::\"$t\", j::jsonb)).* FROM _stage;"
  done
  echo "COMMIT;"
} | docker compose exec -T postgres psql -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=1 -X -q >/dev/null

echo "Database updated in '$PGDB':"
for t in $ORDERED; do
  has "$t" || continue
  echo "  $t: $(psql_q -c "SELECT count(*) FROM \"$t\"")"
done

if [ -s "$WORK/uploads.tgz" ] && [ "$("${TAR[@]}" -tzf "$WORK/uploads.tgz" | wc -l | tr -d ' ')" -gt 0 ]; then
  # Extracted as root, then handed to the unprivileged user the API runs as (uid 1000).
  docker run --rm -i -v "$VOLUME":/data alpine sh -c 'mkdir -p /data/public && tar xzf - -C /data/public && chown -R 1000:1000 /data/public' < "$WORK/uploads.tgz"
  echo "Picture files restored into volume $VOLUME: $("${TAR[@]}" -tzf "$WORK/uploads.tgz" | grep -vc '/$' || true)"
fi
echo "Done. Restart api and web (or wait ~2 minutes) to see the new catalog."
