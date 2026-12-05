#!/usr/bin/env bash
# First-time TLS certificate for the shop (Let's Encrypt, HTTP-01 challenge).
#
#   ./infra/scripts/init-letsencrypt.sh            # real certificate
#   STAGING=1 ./infra/scripts/init-letsencrypt.sh  # test against Let's Encrypt staging (no rate limits)
#
# Prerequisites: DNS for SHOP_DOMAIN points at this server, ports 80 and 443 are open, and .env contains
# SHOP_DOMAIN and LETSENCRYPT_EMAIL. nginx will not start without a certificate and certbot needs nginx to answer the
# challenge, so we bridge the gap with a throw-away self-signed certificate.
set -euo pipefail
cd "$(dirname "$0")/../.."

env_value() { grep -E "^$1=" .env 2>/dev/null | tail -n1 | cut -d= -f2- | tr -d '"' || true; }
DOMAIN="${SHOP_DOMAIN:-$(env_value SHOP_DOMAIN)}"
EMAIL="${LETSENCRYPT_EMAIL:-$(env_value LETSENCRYPT_EMAIL)}"
DOMAIN="${DOMAIN:-shop.fonehaus.tl}"
[ -n "$EMAIL" ] || { echo "Set LETSENCRYPT_EMAIL in .env (expiry notices go there)." >&2; exit 1; }

LIVE="infra/certbot/conf/live/$DOMAIN"
mkdir -p infra/certbot/www infra/certbot/conf "$LIVE"

if [ -f "$LIVE/fullchain.pem" ] && ! grep -q "fonehaus-bootstrap" "$LIVE/.bootstrap" 2>/dev/null; then
  echo "A certificate for $DOMAIN already exists in $LIVE. Remove infra/certbot/conf to start over." >&2
  exit 1
fi

echo "→ creating a temporary self-signed certificate for $DOMAIN"
docker compose --profile app run --rm --no-deps --entrypoint "openssl" certbot \
  req -x509 -nodes -newkey rsa:2048 -days 1 -subj "/CN=$DOMAIN" \
  -keyout "/etc/letsencrypt/live/$DOMAIN/privkey.pem" -out "/etc/letsencrypt/live/$DOMAIN/fullchain.pem"
echo "fonehaus-bootstrap" > "$LIVE/.bootstrap"

echo "→ starting the stack"
docker compose --profile app up -d --build
# The certificate folders are bind mounts. If infra/certbot/conf was deleted and recreated (e.g. to replace a staging
# certificate), containers that were already running still see the OLD, now-removed folder: recreate the two that use it.
docker compose --profile app up -d --force-recreate --no-deps nginx certbot

echo "→ removing the temporary certificate (kept aside until the real one is issued)"
docker compose --profile app run --rm --no-deps --entrypoint "sh" certbot \
  -c "rm -rf /etc/letsencrypt/bootstrap-bak && mkdir -p /etc/letsencrypt/bootstrap-bak && cp -a /etc/letsencrypt/live/$DOMAIN/. /etc/letsencrypt/bootstrap-bak/ && rm -rf /etc/letsencrypt/live/$DOMAIN /etc/letsencrypt/archive/$DOMAIN /etc/letsencrypt/renewal/$DOMAIN.conf"
# If issuing fails (DNS not ready, rate limit) put the temporary certificate back, so nginx can still restart.
restore_bootstrap() {
  if [ ! -f "$LIVE/fullchain.pem" ]; then
    echo "✖ issuing failed — restoring the temporary certificate so nginx keeps starting" >&2
    mkdir -p "$LIVE" && cp -a infra/certbot/conf/bootstrap-bak/. "$LIVE/" 2>/dev/null || true
  fi
}
trap restore_bootstrap ERR

echo "→ requesting the real certificate from Let's Encrypt${STAGING:+ (STAGING — not trusted by browsers)}"
docker compose --profile app run --rm --no-deps --entrypoint "certbot" certbot \
  certonly --webroot -w /var/www/certbot -d "$DOMAIN" \
  --email "$EMAIL" --agree-tos --no-eff-email --rsa-key-size 4096 ${STAGING:+--staging} --non-interactive

trap - ERR
rm -rf infra/certbot/conf/bootstrap-bak 2>/dev/null || true
echo "→ reloading nginx"
docker compose --profile app exec nginx nginx -s reload
echo "Done. https://$DOMAIN should now present a valid certificate; renewal runs automatically."
