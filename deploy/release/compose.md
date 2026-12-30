<!-- deploy/release/compose.md specifies the private Compose adapter prerequisites. -->
# Existing rehearsal stack only

Use the [private project](../README.md) with the [tunnel](../tunnel/README.md)
and [storage](../storage/README.md) overlays already commissioned. Require a
single compatible API with graceful drain, PostgreSQL 17 and a working scheduler.
Verify edge maintenance separately. Never bootstrap a new database this way.

Install compose.sh as /opt/nce/release/compose.sh (0755) under the locked
controller. Require Bash 5, Node 24, Docker Compose v2, local default Docker
socket, readable JSON container logs and private read access to GHCR. Store
the existing project name (nce- plus 16 lowercase hex characters) in
/etc/nce/rehearsal/project with the original settings, audio and secrets under
that same directory. Keep the parent private, preserve the original container
UID access and configure the original stack with these paths before adoption.
Check the existing volume, runtime isolation, production preflight and
notification recipient restrictions before enabling automation.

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
