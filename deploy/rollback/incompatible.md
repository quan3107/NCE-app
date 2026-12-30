<!-- deploy/rollback/incompatible.md tests a post-drain restore in an isolated local stack. -->
# Restore after an incompatible migration

This procedure exercises only the database part of
[DEP-13](../../docs/deployment-user-stories.md#dep-13--back-up-and-restore-application-data-p1)
on disposable synthetic data. Never use it to overwrite a database. Require
the [activation helpers](https://github.com/quan3107/NCE-app/issues/256)
and [coursework evidence](https://github.com/quan3107/NCE-app/issues/266)
on the reviewed checkout. Stop on any failed, missing or ambiguous check.

## At the original drain

Hold the release lock and keep the frontend and API in maintenance until
explicit handoff. Confirm traffic denial independently. Block outbound email
and stop all application and owner writes. On the source use the private
[compatible drill](compatible.md) setup through the definition of
`capture_rows`. Stop before `capture_rows frozen`. Use `set -euo pipefail`,
inherit_errexit, umask 077,
no tracing and the recorded database container ID. Use only the local base
and release overlays. Keep a new 0700 `point` directory per attempt, outside
Git. Include the attempt, recovery challenge, source cluster, volume, time,
old revision, verified image digests and manifest identity in the protected
operator record. Require the [administrator bootstrap](../database/administrator.md)
marker and independent confirmation of the rehearsal environment. This
local drill supports only the rehearsal marker and no role-specific
database overrides. During the drain, before candidate migration, run

```bash
(
  set -C
  no_writers
  rehearsal_sql < deploy/rollback/role-evidence.sql > "$point/roles"
  rehearsal_sql < deploy/rollback/database-settings.sql > "$point/db-settings"
  printf 'database\tnce.bootstrap=rehearsal\n' | cmp -s "$point/db-settings" -
  record="$point" capture_rows rows
  no_writers
  rehearsal_compose exec -T postgres pg_dump -U postgres -d nce -Fc > "$point/db.dump"
  rehearsal_compose exec -T postgres pg_restore -l < "$point/db.dump" > "$point/list"
  test -s "$point/roles" && test -s "$point/rows" || exit 1
  test -s "$point/list"
  no_writers
  (cd "$point" && sha256sum db.dump roles rows db-settings > hashes)
)
```

Discard the entire attempt on any capture failure and start in a new directory.
Authenticate the four hashes independently and retain the immutable original
under the same challenge. A local listing alone proves no recoverability.
Require an actual test restore, verified encrypted off-host copies and
independent DEP-13 evidence before relying on a hosted recovery point.
To reproduce the negative case only in this disposable source, rename
`grades.final_score` to `broken_score`. Repeat the row capture to a different
path and require a mismatch. Keep this source intact and closed.

If traffic or writers ever resumed, first freeze again, preserve a second
complete point and reconcile later commits **before** starting the restore.
Use the agreed final evidence after replay. Stop here if that plan is missing.

## On an independent target

1. Use a **new** [private project](../README.md) and empty volume with only
   PostgreSQL 17 running. No tunnel, published ports, shared volumes,
   replication, workers, external delivery or real secrets. Choose a new
   project ID and create fresh private runtime credentials. Require a
   different cluster identifier, container and volume from the failed source.
   Confirm the target's identity out of band. Set `database_id` from that
   record and `record` to a fresh 0700 directory. Use read-only access to
   the trusted point. Verify its identity, age, hashes and provenance first.
   Never restore untrusted SQL as owner.
2. Skip migration, seed and API startup. In a fresh target shell bind the
   private settings, project, verified previous API image and revision to
   this target alone. Run the compatible setup only through the check
   `[[ $api_image == "$previous_api_id" ]]`. Then load just the
   `capture_rows` function definition. **Skip** the standalone `no_writers`
   and `capture_rows frozen` commands. The empty database has no job table.
   Check connections below and run `no_writers` only after restoration.
   Require the original schema's role contract. Run the following
   once, with normal ownership and ACL restoration enabled.

```bash
(cd "$point" && sha256sum db.dump roles rows db-settings | cmp -s hashes -)
printf 'database\tnce.bootstrap=rehearsal\n' | cmp -s "$point/db-settings" -
test -n "$database_id"
test "$(private_database_id)" = "$database_id"
source deploy/database/create-roles.sh
create_rehearsal_roles
rehearsal_sql < deploy/rollback/request-roles.sql
(set -C; rehearsal_sql < deploy/rollback/role-evidence.sql > "$record/roles")
cmp -s "$point/roles" "$record/roles"
test "$(private_database_id)" = "$database_id"
# No job schema exists until restore. Reject any other connection or prepared work.
test "$(rehearsal_sql -c "SELECT NOT EXISTS (
  SELECT FROM pg_stat_activity WHERE datname=current_database() AND pid<>pg_backend_pid()
) AND NOT EXISTS (
  SELECT FROM pg_prepared_xacts WHERE database=current_database()
)")" = t
rehearsal_compose exec -T postgres pg_restore -U postgres -d nce \
  --single-transaction --exit-on-error < "$point/db.dump"
no_writers
# Restoring into the existing database skips its database-level settings.
test "$(private_database_id)" = "$database_id"
test "$(rehearsal_sql -c "SELECT NOT EXISTS (SELECT FROM pg_catalog.pg_db_role_setting
  WHERE setdatabase=(SELECT oid FROM pg_catalog.pg_database WHERE datname='nce'))")" = t
rehearsal_sql -c "ALTER DATABASE nce SET nce.bootstrap = 'rehearsal'"
(set -C; rehearsal_sql < deploy/rollback/database-settings.sql > "$record/db-settings")
cmp -s "$point/db-settings" "$record/db-settings"
test "$(rehearsal_sql -c "SELECT current_setting('nce.bootstrap')")" = rehearsal
(set -C; rehearsal_sql < deploy/rollback/role-evidence.sql > "$record/restored-roles")
cmp -s "$point/roles" "$record/restored-roles"
probes
capture_rows restored
cmp -s "$point/rows" "$record/restored"
```

The [role check](role-evidence.sql) compares attributes, grantors,
membership options, database owner and database privileges including
`PUBLIC` and grant options without passwords. A restore into an existing
database skips its access control list. Require an exact match before and
after restore. On a separate disposable source revoke `CONNECT` on database
`nce` from `PUBLIC` while keeping the two explicit application grants.
Require the first role comparison against a default target to fail. Stop
before restore and API startup. Never relax source restrictions to match.

The [request-role setup](request-roles.sql)
covers the current self-hosted role set only. Reject any mismatch. Retain
failed targets for private diagnosis. Never repair a partial restore in place.

The [settings inventory](database-settings.sql) rejects missing or unexpected
values through exact comparison. Never execute settings from the dump or
clear an existing marker. In a disposable negative test, compare the target
inventory immediately before the literal `ALTER DATABASE` to the approved
source and require a mismatch. Afterward require an exact match and the
expected environment in a fresh connection.

3. For the no-later-writes case only, verify asset references against the
   independent media copies and keep all traffic denied. On the local
   synthetic target test paused readiness and recheck the rows.

```bash
(
  set -euo pipefail
  export NCE_WORKERS_PAUSED=true
  no_writers
  stop_failed_target() {
    local failure=$?
    trap - EXIT
    # drain requires a healthy API. Stop even an unhealthy startup here.
    rehearsal_compose stop --timeout 120 api || echo 'Verify target shutdown manually' >&2
    no_writers
    exit "$failure"
  }
  trap stop_failed_target EXIT
  start_api
  check_api >/dev/null
  capture_rows paused
  cmp -s "$point/rows" "$record/paused"
  drain
  no_writers
  trap - EXIT
)
```

Run this block directly so Bash stops on errors. If interrupted or cleanup
fails, independently verify that the target API is stopped, PostgreSQL is
alone on the private network and no writers remain before investigating.
On a disposable target, repeat with a separate record directory and a
deliberately mismatched copy of the expected rows. Require failure, a
stopped API and a successful independent `no_writers` check.

Leave both projects closed. Before any real promotion require the complete
DEP-13 checks including account counts and security changes, session and
reset revocation, signed audio expiry or rotation, protected bytes, delivery
ledger reconciliation and old sender shutdown. Require the retained frontend,
approved smoke, one verified runner and explicit operator approval. Never
promote based solely on row digests, a healthy container or this local drill.
