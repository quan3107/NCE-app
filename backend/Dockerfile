# backend/Dockerfile — build the API and in-process pg-boss runner without shipping build tools.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
WORKDIR /app
# The slim base lacks the system CA bundle and OpenSSL used for Prisma detection.
RUN --mount=type=tmpfs,target=/var/lib/apt/lists \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates

FROM base AS builder
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY src/ src/
# The locked CLI fetches its schema engine here because install scripts are disabled.
# Passing the schema directly bypasses the local config and its test helper.
RUN ./node_modules/.bin/prisma generate --schema src/prisma/schema.prisma
RUN --network=none ./node_modules/.bin/tsc --project tsconfig.json --sourceMap false

FROM base AS prod-deps
COPY package.json package-lock.json ./
# Prisma CLI and TypeScript are also optional peers of the generated client.
RUN npm ci --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund \
    && npm pkg delete scripts devDependencies

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps /app/package.json ./
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "--import", "./dist/config/deployment.js", "dist/server.js"]
