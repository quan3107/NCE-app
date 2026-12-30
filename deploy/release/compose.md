<!-- deploy/release/compose.md specifies the private Compose adapter prerequisites. -->
# Existing rehearsal stack only

Use the [private project](../README.md) with the [tunnel](../tunnel/README.md)
and [storage](../storage/README.md) overlays already commissioned. Require a
single compatible API with graceful drain, PostgreSQL 17 and a working scheduler.
Verify edge maintenance separately. Never bootstrap a new database this way.

Install compose.sh as /opt/nce/release/compose.sh (0755) under the locked
controller. Require Bash 5, GNU timeout at /usr/bin/timeout, Node 24,
Docker Compose v2, local default Docker
socket, readable JSON container logs and private read access to GHCR. Store
the existing project name (nce- plus 16 lowercase hex characters) in
/etc/nce/rehearsal/project with the original settings, audio and secrets under
that same directory. Keep the parent private, preserve the original container
UID access and configure the original stack with these paths before adoption.
Check the existing volume, runtime isolation, production preflight and
notification recipient restrictions before enabling automation.

Commission the PostgreSQL container with the checked-in TCP health probe
against `postgres`. This keeps periodic probes out of the `nce` writer
check. Check `nce` separately through preflight, migration and database
probes. Preflight also accepts the original probe against `nce` so existing
stacks can upgrade without replacing the database container. Other installed
commands require separate review before maintenance.

The trusted approval adapter must prepare /var/lib/nce/ATTEMPT/source as
a clean, root-controlled Git checkout of the independently approved SHA.
Use an isolated fresh checkout without ignored or generated files. Review
the migration history against the installed base, owner privilege, lock
impact and integrity checks under [migration governance](../../docs/prisma-supabase-migration-governance.md).
For pending SQL, review both schema diff directions and the status output
privately with the same pinned owner image, database and preflight job
environment (including `DOTENV_CONFIG_QUIET=true`). Require only
explained pending changes. Place the reviewed output hashes in the attempt
directory as `approved` using `sha256sum status prisma:diff prisma:diff:reverse`
from the directory of reviewed captures. Never produce approval from the
unreviewed runtime captures. Reject a mismatch and investigate privately.
Preflight checks the installed catalog for citext, invalid indexes,
unvalidated public constraints and waiting locks. Apply the complete target
schema probe after migration. Pending SQL can supply required indexes.

The host pulls both indexes by digest, confirms revision labels and compares
the database container across stages. Only read-only preflight jobs run
beside the old API. Mutations use [isolated owner jobs](../database/jobs.sh)
after drain and recovery verification. All [database probes](../database/checks.md)
precede paused startup. The approved external HTTPS smoke hook must pass
before recreation with workers enabled. Verify one healthy API, its single
runner registration, matching worker connections and a new completed
notification job within about three minutes. Keep maintenance on if any
step fails. A release with resumed workers can already have committed writes.

The installed adapter limits each preflight and migration to 15 minutes,
each standalone writer check to 45 seconds and every other stage to three
minutes. Allow five seconds for termination before forced cleanup. The SQL
probes limit connection and lock waits to five seconds and statements to
one minute. Bound Docker calls to a minute by default, 75 seconds for SQL,
110 seconds for startup, 135 seconds for shutdown and ten minutes for pulls
and owner jobs. Writer checks retry only autovacuum and the original local
pg_isready probe for up to 30 seconds. Require an idle or initializing
loopback postgres connection with the exact application name and no query
or transaction identifiers, then a sample with zero other sessions.
Other sessions, prepared transactions and active jobs block
immediately. On timeout retain maintenance and reconcile running containers,
locks and migration state before retrying. A terminated client cannot
guarantee that its operation stopped.

Inspect both plans in the private attempt file `self-hosted-plans.*`
under the [database review procedure](../database/checks.md). Require the
approved smoke adapter to check review evidence before success. A partial
file from a failed stage is never proof of a successful probe. Keep these
files private and retain them with the attempt record.
