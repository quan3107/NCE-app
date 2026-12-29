<!-- deploy/database/migrate.md describes first-time PostgreSQL deployment on a private Compose network. -->

# Migrate a fresh private database

Use **only** a new disposable Compose project with no application data. Do not
use this procedure for upgrades or recovery. For an existing installation
follow [production bootstrap](../../docs/production-database-bootstrap.md)
and [migration governance](../../docs/prisma-supabase-migration-governance.md),
including maintenance, a tested backup, lock review and deployed history checks.
Never run a reset, resolve a failed migration or edit a historical file to
make a check pass.

## Prepare

Use a clean checkout of the approved release with Node 24, the locked backend
dependencies and a trusted base ref. Compare migration files against that base
before any DDL. Review the pending SQL and lock impact. The example assumes
`origin/main` is the approved base. Do not obtain it from the candidate branch.

```bash
set +x
set -euo pipefail
umask 077
npm --prefix backend run prisma:migrations:verify -- --git-base origin/main
```

In the [private rehearsal shell](../README.md) start PostgreSQL alone and
[build the owner image](owner.md) from the same revision. Keep the API and
all other clients stopped throughout. Use the same shell, project, saved
settings and immutable image ID for the remaining commands. Keep command
output private. Record the revision, architecture, PostgreSQL version and
results without credentials.

```bash
rehearsal_docker run --pull=never --rm --network none --read-only --tmpfs /tmp \
  -e DATABASE_URL=postgresql://offline@127.0.0.1:5432/nce "$owner_image" npm run prisma:validate
source deploy/database/jobs.sh
database_id=$(private_database_id)
rehearsal_sql -c "SELECT current_user, current_database(), current_setting('server_version')"
rehearsal_sql -c "SELECT count(*) FROM pg_stat_activity
  WHERE datname = current_database() AND pid <> pg_backend_pid()"
```

Require `postgres`, `nce`, major 17, no other sessions, and a healthy container
alone on the internal bridge with zero port bindings. Check the volume belongs
to this new project. Never publish 5432. These checks cover local Docker
isolation only. On a hosted machine also inspect forwarding and firewall rules
and confirm from an approved external network that no PostgreSQL endpoint is
reachable over IPv4 or IPv6.

## Review the empty target

[Create the roles](roles.md) once. This rejects a populated target. An empty
database has no Prisma ledger. Explicitly confirm that state instead of
ignoring a failed pending-history query. Never skip pending-history verification
on a database with existing migrations.

```bash
ledger=$(rehearsal_sql -c "SELECT to_regclass('public._prisma_migrations') IS NULL")
test "$ledger" = t
status=0
rehearsal_job prisma:status > "$d/initial-status" 2>&1 || status=$?
test "$status" = 1
grep -Eq 'Following migrations? have not yet been applied' "$d/initial-status"
if grep -Eqi 'failed|diverg|missing from the local migrations directory' "$d/initial-status"; then
  exit 1
fi
for direction in prisma:diff prisma:diff:reverse; do
  status=0
  rehearsal_job "$direction" > "$d/initial-$direction" 2>&1 || status=$?
  test "$status" = 2
done
```

The exit codes above apply only to a fresh target with all migrations pending.
Review the three captures privately. Require the entire release migration list
as pending. Expect the schema-to-empty diff to remove the application schema
and the reverse to add it. Stop for any unexplained difference or failure.
Do not apply the diff output.

## Install and verify

Run only after completing that review. Each command receives the owner
password over stdin in a fresh container sharing PostgreSQL's loopback.
This is specific to the private host. Non-loopback connections require
[verified TLS](owner.md), including the Compose hostname `postgres`.

```bash
test "$(git rev-parse HEAD)" = "$revision"
test "$(private_database_id)" = "$database_id"
rehearsal_job pgboss:install
rehearsal_job prisma:migrate:deploy
rehearsal_job prisma:status
rehearsal_job prisma:migrations:verify:exact
rehearsal_job prisma:diff
rehearsal_job prisma:diff:reverse
```

Require exit zero throughout, status up to date, matching migration count,
order and checksums, and no difference in either direction. Run [all three
database probes](checks.md). Keep the API stopped until reference bootstrap
and runtime IELTS readiness also pass. On failure preserve the private
evidence, diagnose the first failed step and start a new disposable project
after correction. Never reuse a partially initialized volume as a fresh target.
