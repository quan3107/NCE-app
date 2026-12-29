# backend/owner.Dockerfile — one-off PostgreSQL administration, separate from the API.
FROM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS base
WORKDIR /app
RUN --mount=type=tmpfs,target=/var/lib/apt/lists \
    apt-get update && apt-get install -y --no-install-recommends ca-certificates

FROM base AS tools
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY src/prisma/schema.prisma src/prisma/
RUN ./node_modules/.bin/prisma generate --schema src/prisma/schema.prisma

FROM base AS owner
# verifyMigrationHistory resolves backend/src/prisma from the parent directory.
WORKDIR /app/backend
ENV NODE_ENV=production
COPY --from=tools /app/node_modules ./node_modules
COPY --from=tools /app/src/prisma/generated ./src/prisma/generated
COPY package.json prisma.config.ts tsconfig.json ./
COPY scripts/ scripts/
COPY src/ src/
USER node
# Starting the image without a command must never change a database.
CMD ["node", "--version"]
