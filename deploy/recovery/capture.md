<!-- deploy/recovery/capture.md describes a local logical recovery point. -->
# Capture the private PostgreSQL 17 rehearsal

Run `bash deploy/recovery/capture.sh` on the trusted Docker host. Require
the reviewed checkout, Bash 5, GNU utilities, jq and Restic (tested with
0.20.0). Use a dedicated private shell with tracing disabled, umask 077
and no ambient Docker or Restic overrides. Keep diagnostics private.
Use a provisioned tmpfs with enough space for the full dump and inventory,
encrypted swap or no swap, and no core dumps. Check for orphan staging
directories after power loss or SIGKILL. Never put plaintext in Git.

Bind these inputs independently before scheduling any run.

- `NCE_DB_CONTAINER` is the full approved PostgreSQL container ID on the
  local default engine. `NCE_CLUSTER` is the system identifier recorded
  at bootstrap. Require the private rehearsal marker. Freeze DDL, role,
  grant and configuration changes throughout. Ordinary row writes can
  continue. Follow the separate release drain for deployment points.
- Set `RESTIC_REPOSITORY` to the absolute path of the dedicated encrypted database repository,
  `NCE_REPOSITORY_ID` to its independently recorded full ID and
  `RESTIC_PASSWORD_FILE` to the absolute path of a private 0600 file outside it.
  Escrow the random password independently of both the VM and repository.
  Never initialize a missing destination during a scheduled run.

The exporter holds one read-only snapshot across the custom dump, row
counts and full-row fingerprints, [role inventory](../rollback/role-evidence.sql)
and [database settings](../rollback/database-settings.sql). The inventory
includes membership options and grantors, omitting password verifiers.
The capture rejects any role configuration entries before copying roles.
Recreate passwords independently.
The dump includes user data and credentials. Restrict access to the entire
point. Do not use a database receipt as a release verification receipt.

## Disposable check

Use a fresh local repository and synthetic rehearsal cluster only. Generate
a temporary password in private storage, run `restic init` once and record
`restic cat config | jq -er .id` privately. Export the five inputs above.
Use a new private recovery directory on protected storage. Stop on errors.

```bash
set -euo pipefail
umask 077
point=$(bash deploy/recovery/capture.sh)
[[ $point =~ ^[0-9a-f]{64}$ ]]
restic restore "$point" --target "${recovered:?}" --verify
(cd "$recovered" && sha256sum cluster captured roles settings records db.dump | cmp -s hashes -)
```

With a different password file, require a nonzero restore result. Change
the pinned source cluster or repository ID and require capture to fail
without a receipt. Repeat with each path relative. In a separate synthetic
cluster add a custom setting to a role and require rejection before the
inventory is written. The capture timestamp is Unix seconds at snapshot
start. Record the ID, source, timestamp and successful verification in an
independent private ledger. Require an isolated database restore, media
checks and external custody before counting a point as recoverable.
