#!/usr/bin/env bash
# Prints fresh values for every secret in .env. Copy them in by hand; nothing is written to disk.
#   ./infra/scripts/generate-secrets.sh
set -euo pipefail
b64() { openssl rand -base64 "$1" | tr -d '\n'; }
hex() { openssl rand -hex "$1" | tr -d '\n'; }
echo "POSTGRES_PASSWORD=$(hex 24)"
echo "REDIS_PASSWORD=$(hex 24)"
echo "JWT_ACCESS_SECRET=$(b64 48)"
echo "JWT_REFRESH_SECRET=$(b64 48)"
echo "PAYMENT_SECRETS_KEY=$(b64 32)   # 32 bytes; losing it means re-entering gateway credentials"
echo "SEED_ADMIN_PASSWORD=$(b64 18)"
