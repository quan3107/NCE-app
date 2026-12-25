# English Education Backend

Node.js 20 + Express 5 + TypeScript scaffold providing REST APIs for the English education platform.

Production database deployment and safe reference initialization are documented in
[`docs/production-database-bootstrap.md`](../docs/production-database-bootstrap.md).

## Setup

```bash
npm install
npm run prisma:generate
```

Create a `.env` based on `.env.example`, then start the dev server:

```bash
npm run dev
```

To produce production-ready output run:

```bash
npm run build
npm start
```

## Production image

Keep the image's default command for rehearsal and production. Its deployment
preload rejects any effective `NODE_ENV` other than `production` before loading
the server. Running `node dist/server.js` directly skips this check.
The image runs as the non-root `node` user on Node.js 24
with `NODE_ENV=production`. The API listens on port 4000 by default and runs
pg-boss in the same process. Build with Docker BuildKit and network access
for the base image, Debian packages, npm and Prisma's schema engine download
from `binaries.prisma.sh`. The build needs no database or credentials.
For Node updates, refresh the multi-platform digest in `backend/Dockerfile`
and verify it still includes Linux AMD64 and ARM64.

At runtime, supply `DATABASE_URL`, `JOB_DATABASE_URL`, `CORS_ALLOWED_ORIGINS`,
`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BREVO_API_KEY`, `BREVO_SENDER_NAME`
and `BREVO_SENDER_EMAIL`. Mount the JWT keys and protected assets read-only
and set `JWT_PRIVATE_KEY_PATH`, `JWT_PUBLIC_KEY_PATH` and `NCE_ASSET_ROOT` to
their paths inside the container. Use distinct runtime and job logins. Keep
`DIRECT_URL` in the separate database bootstrap job. For hosted use, set the
registered `GOOGLE_REDIRECT_URI` and supply the private bucket's R2 settings.

From the repository root, build and inspect the image, then run offline checks.

```bash
docker build -t nce-backend:local backend
docker image inspect --format '{{.Config.User}} {{json .Config.Cmd}} {{json .Config.Env}}' nce-backend:local
docker history --no-trunc nce-backend:local
docker run --rm --network none nce-backend:local sh -c 'id && ls -a && ls dist/prisma dist/jobs node_modules/.bin'
docker run --rm --network none nce-backend:local node --input-type=module -e '
  import { PrismaClient } from "./dist/prisma/generated.js"
  import bcrypt from "bcrypt"
  import assert from "node:assert/strict"
  assert.equal(typeof PrismaClient, "function")
  assert.ok(bcrypt.compareSync("smoke", bcrypt.hashSync("smoke", 4)))
'
docker run --rm --network none nce-backend:local
```

The last command should exit 1 with `Invalid environment configuration` for
missing settings such as `DATABASE_URL`. This checks startup validation only.
It does not establish database or job runner readiness.

### Verify both Linux platforms

From the repository root, run the following with a local Docker daemon and Buildx.
The builds need the download access described above. Leave runtime settings unset.

```bash
node backend/scripts/verifyImagePlatforms.mjs
```

The command checks Buildx and the active Docker context. It blocks builds
unless both the builder and daemon are local. It builds each supported
target with `--load` from the same backend context and replaces the local tags
`nce-backend:verify-linux-amd64` and `nce-backend:verify-linux-arm64`.
It checks image metadata and history, then uses `--network none` to verify
the actual architecture, Node.js 24, non-root execution, runtime files and
exclusions, generated Prisma client, native bcrypt, pg-boss import and exit
code 1 on missing configuration.

The bounded JSON report omits raw logs and distinguishes native and emulated
runs by host architecture. Any failed check or unavailable target returns a
nonzero exit code. The command installs no emulators, pushes no images and
does not test database readiness or run workers.

## Database Seeding

1. Set `NODE_ENV=development` or `NODE_ENV=test`; every other value is rejected. Confirm the database URL points to a disposable environment.
2. Set `DEMO_SEED_CONFIRM_DATABASE` to the exact node-postgres database name from the loopback URL, then run `npm run seed:demo` to reset and load representative users, courses, and assignments. Reserved escapes and extra leading slashes remain part of that name.
3. Optionally run `seed:demo:ielts-assignments`, `seed:demo:ielts-sandbox`, or `seed:demo:nce-content` to add the corresponding local fixtures.
4. Review the per-table summary log to verify the seed executed successfully.
   > Warning: every `seed:demo*` command is destructive or overwrites disposable fixture values. Each requires exact `NODE_ENV=development` or `NODE_ENV=test`, rejects remote hosts, and uses exact-name confirmation to permit only the intended disposable local database.

## Database Verification

Copy `.env.local.example` to the gitignored `.env.local` and set its owner-only
`DIRECT_URL`. For every hosted owner command, also set
`DIRECT_DATABASE_CA_CERT_PATH` to the project Server root certificate downloaded
from Supabase Database Settings using an absolute path. The launcher converts
the bare owner URL into a consumer-specific, CA-backed authenticated TLS URL.
The `prisma:status`, `prisma:migrate`, `prisma:deploy`,
`prisma:diff`, `prisma:diff:reverse`, `prisma:migrations:verify:pending`,
`prisma:migrations:verify:exact`,
`pgboss:install`, and seed scripts load that file only inside a
short-lived child process. Raw Prisma migration commands fail when `DIRECT_URL`
is absent instead of silently using the `nce_runtime` URL from `.env`.
The launcher consumes only these approved owner settings from `.env.local`;
arbitrary local values are not copied into the child environment. Remote owner
URLs with preconfigured or weakening SSL options are rejected.

CI and deployment jobs may inject `DIRECT_URL` directly instead of creating
`.env.local`; remote jobs must inject `DIRECT_DATABASE_CA_CERT_PATH` with it.
The launcher scopes these settings to owner-only Prisma, pg-boss installation,
and seed processes. The running backend loads only `.env`, using the
least-privilege `DATABASE_URL` plus a pgboss-only `JOB_DATABASE_URL`.

The `verify:ielts-config` command is different: it is a runtime-readiness check,
so it reads `DATABASE_URL` directly and does not require `DIRECT_URL`.

### Local database role bootstrap

After creating the local `nce_app` database, create every migration-prerequisite
role as the same `postgres` owner used by `DIRECT_URL`. The boundary migrations
create and normalize the two non-login `nce_app_*` request roles.

```bash
psql postgresql://postgres:postgres@localhost:5432/postgres <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'service_role') THEN
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'authenticator') THEN
    CREATE ROLE authenticator NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'nce_runtime') THEN
    CREATE ROLE nce_runtime LOGIN PASSWORD 'nce_runtime'
      NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
      NOREPLICATION NOBYPASSRLS;
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'nce_job_runner') THEN
    CREATE ROLE nce_job_runner LOGIN PASSWORD 'nce_job_runner'
      NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE
      NOREPLICATION NOBYPASSRLS;
  END IF;
END
$$;
GRANT service_role TO nce_runtime
  WITH ADMIN FALSE, SET TRUE, INHERIT FALSE;
SQL
```

Use `../docs/architecture-db.md` for the migration status/deploy/diff sequence,
the notification retry column and index check, the guarded
`assignments_backup_20260204` cleanup check, and the expected Prisma diff exit
codes.

Prisma migrations are the sole application-schema history. Use
`../docs/prisma-supabase-migration-governance.md` for trusted-base history
verification, native deployed-checksum verification, disposable replay, hosted
preflight, backup, lock review, and forward recovery. The historical Supabase
migration ledger is retained but is not an application deployment source.

PR-48A separates backend request roles from Supabase Data API roles. Read
`../docs/supabase-data-api-runtime-boundary.md` before deploying the role/grant
migration or running hosted role probes.

## Tests & Quality

- `npm test` - runs Vitest in the Node environment.
- `npm run lint` - applies ESLint checks.
- `npm run format` - verifies Prettier formatting.

## AI Feedback Operations

AI feedback is disabled by default with `AI_FEEDBACK_ENABLED=false`. Hosted
OpenAI-compatible generation runs only on the backend, using `AI_API_KEY`,
`AI_BASE_URL`, route model IDs, reasoning efforts, timeout limits, and image
capability flags from `.env`.

The default routes both use `gpt-5.6-luna`: `low_cost` uses medium reasoning and
`premium` uses high reasoning. Automatic writing feedback prefers `premium`,
automatic objective explanations prefer `low_cost`, and required images select
an image-capable route. Verify model access and image-input support for the
provider account before enabling visual IELTS Writing Task 1 feedback. Admins
can inspect redacted provider readiness at `GET /api/v1/ai-feedback/health`.

See `../docs/ai-feedback-setup.md` for setup, disable/fallback behavior, budget
controls, image policy, and live-provider readiness guidance. See
`../docs/ai-feedback-prompts.md` for prompt contracts, criteria versioning,
parser failure policy, and provider-free harness behavior.

## Cleanup and Retention Jobs

The pg-boss runner schedules `cleanup.retention` daily at 03:17. The job
soft-deletes expired or otherwise unusable auth sessions older than
`CLEANUP_AUTH_SESSION_RETENTION_DAYS` and clears stale failure metadata from
failed or dead-letter notification rows older than
`CLEANUP_NOTIFICATION_METADATA_RETENTION_DAYS`. Defaults are conservative:
30 days for auth sessions and 90 days for notification failure metadata.
Execute mode selects IDs in bounded batches before mutating rows. Tune
`CLEANUP_RETENTION_BATCH_SIZE` and `CLEANUP_RETENTION_MAX_BATCHES` if a backlog
needs a slower or faster drain.

Dry-run mode is available through `runCleanupRetentionJob({ mode: 'dry-run' })`
for operational checks. Execute mode returns processed counts for that bounded
run, logs the cleanup totals, and writes a redacted audit entry. If
`reachedBatchLimit` is true, more eligible rows may remain for a later run.
Cleanup does not delete remote object storage data; storage retention should be
handled by a documented provider lifecycle policy.

The cleanup index migration uses ordinary `CREATE INDEX` statements to match the
repository's existing migration style. For large production `auth_sessions` or
`notifications` tables, schedule the migration during low traffic or use a
separate concurrent-index rollout.

## Structure

- `src/app.ts` - Express app factory with core middleware, versioned routing, and error handling.
- `src/server.ts` - HTTP bootstrapper that reads validated env config and exposes the Express app.
- `src/config/` - Environment parsing (`env.ts`) and shared logger configuration (`logger.ts`).
- `src/middleware/` - Shared HTTP middleware stubs (`authGuard`, `roleGuard`, `errorHandler`).
- `src/modules/` - Feature modules (auth, users, courses, assignments, submissions, grades, notifications) with Zod schemas, controllers, and routers returning `501 Not Implemented` placeholders.
- `src/modules/router.ts` - Composes feature routers under `/api/v1`.
- `src/utils/` - Domain-agnostic helpers (date utilities).
- `src/jobs/` - pg-boss workers for notifications, AI feedback, and cleanup.
- `src/prisma/` - Prisma schema and migrations.
- `tests/` - Vitest + Supertest suites (pending coverage for new modules).

## Current API Scaffolding

- All feature routes mount under `/api/v1` with resource-oriented prefixes (e.g. `/users`, `/courses/:courseId/assignments`).
- Controllers validate input via module-local Zod schemas and emit `501` responses until domain logic arrives.
- Error handling is centralized via `middleware/errorHandler.ts`; authentication and authorization guards currently pass through.
- Environment variables are validated at startup; review `src/config/env.ts` for required keys before running locally.
