#!/usr/bin/env bash
# Export the PRODUCT CATALOG (categories, brands, products, variants, images and the picture files they use) into one
# archive that import-catalog.sh can load into another installation, e.g. a public demo.
#
#   ./infra/scripts/export-catalog.sh                  # catalog only -> ./backups/catalog-<stamp>.tgz
#   WITH_CONTENT=1 ./infra/scripts/export-catalog.sh   # also hero slides, announcements and flash sales
#   ALL_STATUSES=1 ./infra/scripts/export-catalog.sh   # also draft and archived products (default: ACTIVE only)
#
# It only READS. What leaves the server is limited on purpose:
#   * never exported: customers, orders, payment receipts, payment-method settings (their secrets are encrypted with this
#     server's key), store settings, staff accounts, reviews, wishlists, carts, coupons, audit logs, newsletter list;
#   * removed from the data: the variants' cost price, reserved stock, and the figures that come from orders and reviews
#     (rating, units sold, views, flash-sale units sold).
# Soft-deleted rows are skipped. Only picture files that the exported rows actually point to are copied.
#
# Environment: OUT_DIR (default ./backups), CATALOG_DB (default POSTGRES_DB from .env), UPLOADS_VOLUME
# (default <compose project>_uploads).
set -euo pipefail
cd "$(dirname "$0")/../.."

OUT_DIR="${OUT_DIR:-./backups}"
STAMP="$(date +%Y%m%d-%H%M%S)"
env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '"' || true; }
PGUSER="$(env_value POSTGRES_USER)"; PGUSER="${PGUSER:-fonehaus}"
PGDB="${CATALOG_DB:-$(env_value POSTGRES_DB)}"; PGDB="${PGDB:-fonehaus_shop}"
VOLUME="${UPLOADS_VOLUME:-${COMPOSE_PROJECT_NAME:-fonehaus-shop}_uploads}"
PSTATUS="p.status = 'ACTIVE'"; [ "${ALL_STATUSES:-0}" = "1" ] && PSTATUS="true"

# GNU tar reads "C:\path" as host "C" (Git Bash on Windows); --force-local keeps paths literal wherever it is supported.
TAR=(tar); tar --force-local --version >/dev/null 2>&1 && TAR=(tar --force-local)
psql_q() { docker compose exec -T postgres psql -U "$PGUSER" -d "$PGDB" -v ON_ERROR_STOP=1 -X -q -At "$@"; }

mkdir -p "$OUT_DIR"; umask 077
WORK="$(mktemp -d "$OUT_DIR/.catalog-export-XXXXXX")"
trap 'rm -rf "$WORK"' EXIT

# One JSON object per line (CSV-quoted by COPY, so quotes and newlines survive). The import turns each line back into a row.
export_table() { # <table> <select returning one json text per row>
  psql_q -c "COPY ($2) TO STDOUT WITH (FORMAT csv)" > "$WORK/$1.jsonl"
  echo "  $1: $(wc -l < "$WORK/$1.jsonl" | tr -d ' ') rows"
}

echo "Exporting the catalog of database '$PGDB' (${PSTATUS/p.status = /products with status }) ..."
export_table categories "SELECT (to_jsonb(c) || jsonb_build_object('parentId', (SELECT x.id FROM categories x WHERE x.id = c.\"parentId\" AND x.\"deletedAt\" IS NULL)))::text FROM categories c WHERE c.\"deletedAt\" IS NULL ORDER BY c.\"createdAt\""
export_table brands "SELECT to_jsonb(b)::text FROM brands b WHERE b.\"deletedAt\" IS NULL ORDER BY b.\"createdAt\""
export_table products "SELECT (to_jsonb(p) || jsonb_build_object('ratingAvg', 0, 'ratingCount', 0, 'soldCount', 0, 'viewCount', 0, 'brandId', (SELECT b.id FROM brands b WHERE b.id = p.\"brandId\" AND b.\"deletedAt\" IS NULL)))::text FROM products p WHERE p.\"deletedAt\" IS NULL AND $PSTATUS ORDER BY p.\"createdAt\""
export_table product_variants "SELECT ((to_jsonb(v) - 'costPrice') || jsonb_build_object('reservedStock', 0))::text FROM product_variants v JOIN products p ON p.id = v.\"productId\" WHERE v.\"deletedAt\" IS NULL AND p.\"deletedAt\" IS NULL AND $PSTATUS ORDER BY v.\"createdAt\""
export_table product_images "SELECT (to_jsonb(i) || jsonb_build_object('variantId', (SELECT v.id FROM product_variants v WHERE v.id = i.\"variantId\" AND v.\"deletedAt\" IS NULL)))::text FROM product_images i JOIN products p ON p.id = i.\"productId\" WHERE p.\"deletedAt\" IS NULL AND $PSTATUS ORDER BY i.\"createdAt\""

TABLES="categories brands products product_variants product_images"
if [ "${WITH_CONTENT:-0}" = "1" ]; then
  OK_PRODUCT="EXISTS (SELECT 1 FROM products p WHERE p.id = %s AND p.\"deletedAt\" IS NULL AND $PSTATUS)"
  HERO_PRODUCT="$(printf "$OK_PRODUCT" 'h."productId"')"
  export_table hero_slides "SELECT (to_jsonb(h) || jsonb_build_object('productId', CASE WHEN $HERO_PRODUCT THEN h.\"productId\" ELSE NULL END))::text FROM hero_slides h ORDER BY h.\"sortOrder\""
  export_table announcements "SELECT to_jsonb(a)::text FROM announcements a ORDER BY a.\"createdAt\""
  export_table flash_sales "SELECT to_jsonb(f)::text FROM flash_sales f ORDER BY f.\"startsAt\""
  FSP_PRODUCT="$(printf "$OK_PRODUCT" 'fp."productId"')"
  export_table flash_sale_products "SELECT (to_jsonb(fp) || jsonb_build_object('soldCount', 0))::text FROM flash_sale_products fp WHERE $FSP_PRODUCT ORDER BY fp.\"sortOrder\""
  TABLES="$TABLES hero_slides announcements flash_sales flash_sale_products"
fi

# Picture files: every /uploads/... URL found in the exported rows (public folder only).
cat "$WORK"/*.jsonl | grep -oE '/uploads/[^"\\ ]+' | sed 's#^/uploads/##' | sort -u > "$WORK/files.txt" || true
# grep exits 1 when nothing matches (every picture uploaded, none external); under pipefail that would abort the whole export.
OTHER="$( { cat "$WORK"/*.jsonl | grep -oE '"(https?://|/seed/)[^"\\ ]+' || true; } | sort -u | wc -l | tr -d ' ')"
echo "  picture files used: $(wc -l < "$WORK/files.txt" | tr -d ' ') uploaded, $OTHER other (external or built-in placeholders, not copied)"
if [ -s "$WORK/files.txt" ]; then
  docker run --rm -i -v "$VOLUME":/data:ro alpine tar czf - -C /data/public -T - < "$WORK/files.txt" > "$WORK/uploads.tgz"
else
  "${TAR[@]}" -czf "$WORK/uploads.tgz" -T /dev/null
fi

MIGRATION="$(psql_q -c "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC, migration_name DESC LIMIT 1")"
printf '{\n  "format": 1,\n  "exportedAt": "%s",\n  "sourceDatabase": "%s",\n  "migration": "%s",\n  "tables": "%s",\n  "allStatuses": %s\n}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$PGDB" "$MIGRATION" "$TABLES" "$([ "${ALL_STATUSES:-0}" = "1" ] && echo true || echo false)" > "$WORK/manifest.json"

OUT="$OUT_DIR/catalog-$STAMP.tgz"
"${TAR[@]}" -czf "$OUT" -C "$WORK" .
echo "Done: $OUT ($(du -h "$OUT" | cut -f1)). Copy it to the other server and run import-catalog.sh there."
