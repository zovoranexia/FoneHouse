# Deploying shop.fonehaus.tl

> Panduan lengkap berbahasa Indonesia untuk VPS Ubuntu 26.04 (langkah demi langkah, termasuk pengamanan server, konfigurasi backoffice, backup dan pemecahan masalah): [PANDUAN-VPS-UBUNTU.md](PANDUAN-VPS-UBUNTU.md).

One Ubuntu VPS, Docker Compose, nginx in front with a Let's Encrypt certificate.

```
Internet ──443──► nginx ──┬─► web  (Next.js: storefront + /admin)      ┐
                          ├─► api  (NestJS, /api/*)                     ├─ "frontend" network
                          └─► /uploads/* straight from the uploads volume
api ──► postgres, redis   ("backend" network, never published)
```

Only nginx publishes ports (80, 443). PostgreSQL and Redis listen on the loopback interface of the host at most.
The browser only ever talks to one origin (`https://shop.fonehaus.tl`), so cookies are first-party and no CORS is involved.

## 1. Server

- Ubuntu 22.04/24.04, 2 vCPU, 4 GB RAM, 40 GB disk (images and receipts grow; plan for backups elsewhere).
- DNS: an `A` (and `AAAA`) record for `shop.fonehaus.tl` pointing at the server.
- Firewall: allow only SSH, HTTP and HTTPS.

```bash
sudo ufw default deny incoming && sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw enable
curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker "$USER"   # log out and in again
```

Docker publishes container ports by editing iptables itself and **bypasses ufw**; that is why the compose file only
publishes nginx's ports and binds anything else to `127.0.0.1`.

## 2. Configuration

```bash
git clone <repository> /opt/fonehaus-shop && cd /opt/fonehaus-shop
cp .env.example .env && chmod 600 .env
./infra/scripts/generate-secrets.sh        # prints fresh secrets; paste them into .env
```

Set at least:

| Variable | Production value |
| --- | --- |
| `POSTGRES_PASSWORD`, `REDIS_PASSWORD` | generated |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | generated, different from each other |
| `PAYMENT_SECRETS_KEY` | generated (32 bytes, base64). **Back it up**: gateway credentials in the database cannot be read without it |
| `SHOP_DOMAIN`, `LETSENCRYPT_EMAIL` | `shop.fonehaus.tl`, an address that is read |
| `WEB_URL`, `CORS_ORIGINS`, `NEXT_PUBLIC_SITE_URL` | `https://shop.fonehaus.tl` |
| `COOKIE_DOMAIN` | empty |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | your mail provider. **Required for sign-up**: new customers must confirm their e-mail address, so with no working SMTP nobody can create an account (`REQUIRE_EMAIL_VERIFICATION=false` is the escape hatch) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | the first Super Admin (empty password = random, printed once) |

The API refuses to start in production if a required secret is missing or malformed, and says which one.
`NEXT_PUBLIC_SITE_URL` is compiled into the web image: changing it needs `docker compose --profile app build web`.

## 3. First start

```bash
# 1. TLS: creates a temporary certificate, starts the stack, then swaps in the real one. Try STAGING=1 first.
STAGING=1 ./infra/scripts/init-letsencrypt.sh
sudo rm -rf infra/certbot/conf && ./infra/scripts/init-letsencrypt.sh   # certbot runs as root, so its files are root-owned

# 2. Seed roles, permissions, settings, payment methods, shipping zones and the Super Admin (no sample catalog)
docker compose --profile app run --rm migrate ./node_modules/.bin/prisma db seed
```

Migrations run automatically on every `up` (the one-shot `migrate` service); the API starts only after they succeed.
The seed is idempotent. Read the generated admin password from its output if you left `SEED_ADMIN_PASSWORD` empty, sign in
at `https://shop.fonehaus.tl/admin/login` and change it.

Then in the backoffice:

1. **Settings → Payment methods**: enter the bank account(s), T-Pay / Mosan merchant numbers and QR codes, and PayPal
   credentials; each method can be enabled once its checklist is complete.
2. **PayPal webhook**: in the PayPal developer dashboard add `https://shop.fonehaus.tl/api/payments/webhooks/paypal`
   and store the webhook ID in the payment method's secrets.
3. **Store settings, Shipping zones**: office address, opening hours, contact details, delivery fees.
4. Add categories, brands, products, the hero slides and announcements.

## 4. Checks after every deploy

```bash
docker compose --profile app ps                      # every service "healthy" (migrate: exited 0)
curl -fsS https://shop.fonehaus.tl/healthz              # web
curl -fsS https://shop.fonehaus.tl/api/health           # api + database + redis
curl -sI https://shop.fonehaus.tl | grep -iE 'strict-transport|content-security|x-frame'
```

API checks (needs the admin password): `SMOKE_API_URL=https://shop.fonehaus.tl/api SMOKE_ADMIN_PASSWORD=… pnpm --filter @fonehaus/api smoke:admin`.

## 5. Updating and rolling back

```bash
git pull
APP_VERSION=2026-12-01 docker compose --profile app up -d --build   # new tag, old images stay for rollback
docker compose --profile app logs -f --tail=100 api web
```

Roll back with `APP_VERSION=<previous tag> docker compose --profile app up -d` (no `--build`). Migrations are forward-only:
take a database backup before a deploy that contains a migration, and do not roll back across one without restoring it.

## 6. Backups

```bash
./infra/scripts/backup.sh          # database dump + uploads archive (incl. private payment receipts), 14 days kept
./infra/scripts/restore.sh backups/db-<stamp>.dump
```

Schedule it (`crontab -e`): `30 2 * * * cd /opt/fonehaus-shop && ./infra/scripts/backup.sh >> backups/backup.log 2>&1`,
copy `backups/` and `.env` to storage **off the server**, and test a restore on a spare machine before launch.
Uploaded files restore with `docker run --rm -v fonehaus-shop_uploads:/data -v "$PWD/backups":/b alpine tar xzf /b/uploads-<stamp>.tgz -C /data`.

### Copying the catalog to a demo site

`./infra/scripts/export-catalog.sh` (read-only) packs categories, brands, active products, variants, images and the picture files they use into `backups/catalog-<stamp>.tgz`;
`./infra/scripts/import-catalog.sh <archive>` loads it into another installation in one transaction. Customers, orders, receipts, payment and store settings, staff, coupons and
reviews are never exported; variant cost prices and the order-derived figures (rating, units sold, views) are removed. The import refuses a database that already has orders
(`FORCE=1` overrides) or a different schema version. `WITH_CONTENT=1` adds hero slides, announcements and flash sales; `ALL_STATUSES=1` adds draft/archived products. See section 16 of PANDUAN-VPS-UBUNTU.md (Indonesian).

Without SSH access between two installations of this app, `node infra/scripts/clone-catalog.mjs` (env `SOURCE_URL`, `TARGET_URL`, `TARGET_EMAIL`, `TARGET_PASSWORD`; `DRY_RUN=1` to preview) reads the source's public API and
recreates the catalog on the target through its admin API, re-uploading uploaded pictures. Stock is set to `DEMO_STOCK` for variants that are in stock, flash-sale discounts are undone, items whose slug already
exists are skipped.

## 7. Security notes

- **Headers**: nginx sends HSTS; the web app sends a Content-Security-Policy (scripts allowed from this origin and PayPal only),
  `X-Frame-Options: DENY`, `nosniff`, a strict referrer policy and a restrictive Permissions-Policy; the API sends Helmet's set.
  `/admin` responses are `no-store` and `noindex`.
- **Rate limits**: nginx (10 requests/minute on `/api/auth/*`, 20/s on the API, 30/s on pages) in front of the API's own limiter
  and account lock-out. Unknown host names and direct-IP requests are dropped.
- **Receipts are private**: payment proofs live in `uploads/private`. nginx can see the whole uploads volume but its only mapping (`/uploads/` → `uploads/public/`) cannot reach it; only the API serves receipts,
  for staff holding `orders:view_payment_proof`, and every view is audit-logged.
- **Containers**: `api` and `web` run as an unprivileged user with a read-only root filesystem, all Linux capabilities dropped and `no-new-privileges`; every service has log rotation. nginx, PostgreSQL, Redis and certbot use their stock images.
- **Swagger** is off in production and `/api/docs` is blocked at nginx.
- **Restrict the backoffice** to your office network if you can: see the commented `location ^~ /admin` block in
  `infra/nginx/templates/shop.conf.template`.
- Keep the host patched (`unattended-upgrades`), use SSH keys only, and enable the provider's disk snapshots.

## 8. Go-live checklist

- [ ] DNS resolves; `https://shop.fonehaus.tl` shows a valid certificate; `http://` redirects to `https://`
- [ ] `docker compose --profile app ps` is healthy; `/api/health` reports database and redis up
- [ ] Super Admin password changed; no sample data (`SEED_SAMPLE_DATA_PROD=false`); demo accounts absent
- [ ] Every enabled payment method has real details; a test order paid by each method has been completed, including a rejected and an approved receipt
- [ ] PayPal is in **live** mode with the live client ID/secret and webhook; a small real payment and a refund were tested
- [ ] A test registration delivers the confirmation e-mail (not in spam: SPF/DKIM for the sending domain), the link activates the account, and an order confirmation arrives too
- [ ] Tetun, Portuguese and Indonesian texts reviewed by native speakers; hero slides and products have real photos
- [ ] Store settings: contact details, office address and hours, shipping fees, tax setting
- [ ] Backups scheduled, copied off-server, and a restore rehearsed; `.env` stored in a password manager
- [ ] Staff accounts created with the narrowest roles that work; the audit log is being reviewed
- [ ] Terms, privacy and returns pages written (links in the footer currently point to the Support page)

## 9. Known gaps (decide before launch)

- **No monitoring or alerting** is bundled. At minimum point an uptime check at `/api/health` and watch disk space (uploads, database, logs).
- **Single server**: one VPS is a single point of failure. The backup/restore scripts are the recovery plan; rehearse them.
- **Placeholder images**: the sample catalog references `/seed/*` images that are deliberately not part of the images. Production data should use uploaded photos (seed with `SEED_SAMPLE_DATA_PROD=false`).
- **Not exercised here**: real Let's Encrypt issuance, PayPal live mode, a real SMTP provider and an Ubuntu host. The stack was verified behind nginx with a self-signed certificate on a development machine.
