# syntax=docker/dockerfile:1.7
#
# FoneHaus API (NestJS + Prisma). Build from the repository root:
#   docker build -f apps/api/Dockerfile -t fonehaus-api .
#
# The same image runs the server, `prisma migrate deploy` and the seed (see docker-compose.yml).

ARG NODE_VERSION=22

# ── base: Node + pnpm + OpenSSL (Prisma's query engine needs it) ─────────────
FROM node:${NODE_VERSION}-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    CI=true
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && npm install -g pnpm@12.18.0
WORKDIR /app

# ── manifests: the layer that only changes when dependencies change ──────────
FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

# ── build: full install, compile shared + API ────────────────────────────────
FROM manifests AS build
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --filter "@fonehaus/api..."
COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY apps/api apps/api
RUN pnpm --filter @fonehaus/shared build \
 && pnpm --filter @fonehaus/api exec prisma generate \
 && pnpm --filter @fonehaus/api build

# ── prod-deps: production dependencies only, with the Prisma client generated ─
FROM manifests AS prod-deps
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store,sharing=locked \
    pnpm install --frozen-lockfile --prod --filter "@fonehaus/api..."
COPY apps/api/prisma apps/api/prisma
COPY apps/api/prisma.config.ts apps/api/
RUN cd apps/api && ./node_modules/.bin/prisma generate

# ── runtime ──────────────────────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production \
    API_PORT=4000 \
    UPLOAD_DIR=/app/uploads
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=build /app/package.json /app/pnpm-workspace.yaml ./
COPY --from=build /app/packages/shared/package.json ./packages/shared/package.json
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/apps/api/package.json ./apps/api/package.json
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY apps/api/prisma ./apps/api/prisma
COPY apps/api/prisma.config.ts ./apps/api/prisma.config.ts
# Uploaded files live on a volume; the unprivileged "node" user owns it.
RUN mkdir -p /app/uploads/public /app/uploads/private && chown -R node:node /app/uploads
USER node
WORKDIR /app/apps/api
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=40s --retries=5 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.API_PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/main.js"]
