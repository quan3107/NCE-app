<!-- deploy/database/reference.md verifies idempotence and readiness on a disposable database. -->

# Replay the reference seed

Use only the new, isolated [migrated database](migrate.md) after all three
database probes pass. Keep the API and other clients stopped. Continue in
the same Bash session with the original project, credentials, database ID
and owner image. Do not run on a populated installation.

```bash
set +x
set -euo pipefail
source deploy/database/reference.sh
verify_rehearsal_reference
```

Require two successful `seed:reference` jobs, unchanged reference counts
and values, and successful `verify:ielts-config` with an active version and
positive counts. Only the two seed jobs use the password for `postgres`.
The readiness container receives only the `nce_runtime` connection.
The comparison uses aggregate snapshots from the private database shell.
It includes all 22 listed configuration and CMS tables, including drafts
which may be empty. Review that list whenever the seed changes.

## Additional tests on a disposable copy

A migration already inserts IELTS v1. A new install can be ready
before the first seed. To test failure and recovery, use a separate disposable
copy. With only v1 present, disable it in that copy and run
`rehearsal_readiness`. Require a nonzero exit with no active version. Run
the reference seed to restore v1 and require readiness again. For a preservation
test, customize the homepage label, a navigation label and the active version
name in that copy after the first seed. Capture the customized state before the next run.

```bash
before=$(rehearsal_sql < deploy/database/reference.sql)
verify_rehearsal_reference
after=$(rehearsal_sql < deploy/database/reference.sql)
test -n "$before"
test "$before" = "$after"
```

Require identical snapshots and confirm the three edited values remain.
Keep these synthetic edits out of the actual release database.

## Before serving

Never use demo seeds. On failure stop before serving, keep raw output private
and diagnose the failed step. Do not reset or overwrite managed settings.
After success repeat the [database checks](checks.md). For installations
with accounts, complete the [first administrator job](administrator.md)
before [API startup](../README.md#start-and-inspect-the-api).
