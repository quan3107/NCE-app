#!/bin/bash
# deploy/recovery/restore.sh verifies a trusted Restic point on a fresh offline rehearsal cluster.
# Never start an application, worker or sender here. A failed target must not be reused.
set +x
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
source deploy/database/create-roles.sh
d=${NCE_TARGET_PRIVATE:?}
id=${NCE_TARGET_CONTAINER:?}
[[ $id =~ ^[a-f0-9]{64}$ && $d == /* && -d $d && ! -L $d ]]
[[ $(stat -c %a "$d") == 700 ]]
[[ $(realpath -e "$d") == "$d" ]]
for input in "$d/settings" "$d/postgres_password"; do
  [[ -f $input && ! -L $input && $(stat -c %a "$input") == 600 ]]
done
[[ $NCE_SOURCE_CLUSTER =~ ^[1-9][0-9]{15,19}$ ]]
[[ $NCE_TARGET_CLUSTER =~ ^[1-9][0-9]{15,19}$ && $NCE_TARGET_CLUSTER != "$NCE_SOURCE_CLUSTER" ]]
[[ $NCE_MAX_AGE_SECONDS =~ ^[1-9][0-9]{0,8}$ ]]
[[ $NCE_POINT =~ ^[0-9a-f]{64}$ && $NCE_REPOSITORY_ID =~ ^[0-9a-f]{64}$ ]]
[[ $RESTIC_PASSWORD_FILE == /* && $RESTIC_REPOSITORY == /* ]]
[[ $(restic --no-cache cat config | jq -er .id) == "$NCE_REPOSITORY_ID" ]]
[[ $(stat -f -c %T /dev/shm) == tmpfs ]]
point=$(mktemp -d /dev/shm/nce-restore-XXXXXXXX)
trap 'rm -rf -- "$point"' EXIT
trap 'exit 1' INT TERM HUP
restic --no-cache restore "$NCE_POINT" --target "$point" --verify >/dev/null
(
  cd "$point"
  for file in cluster captured roles settings records db.dump hashes; do
    [[ -f $file && ! -L $file && -s $file ]]
  done
  sha256sum cluster captured roles settings records db.dump | cmp -s hashes -
)
[[ $(< "$point/cluster") == "$NCE_SOURCE_CLUSTER" ]]
printf 'database\tnce.bootstrap=rehearsal\n' | cmp -s - "$point/settings"
captured=$(< "$point/captured")
[[ $captured =~ ^[1-9][0-9]{9}$ ]]
age_check() {
  age=$(( $(date +%s) - captured ))
  (( age >= 0 && age <= NCE_MAX_AGE_SECONDS ))
}
age_check

docker_local() { docker --context default "$@"; }
database() { timeout 15m docker --context default exec -i "$id" "$@"; }
rehearsal_sql() { database psql -XqAt -U postgres -d nce -v ON_ERROR_STOP=1 "$@"; }
offline() {
  # Only disposable tmpfs data and the private password file are allowed.
  # In particular no host PostgreSQL socket, Docker socket or extra volume.
  docker_local inspect "$id" | jq -e --arg password "$d/postgres_password" '
    length == 1 and (.[0] |
      .State.Running and
      (.HostConfig | .NetworkMode == "none" and (.PortBindings | length == 0)
        and (.Tmpfs | keys == ["/var/lib/postgresql/data"])
        and .Privileged == false and .PidMode == ""
        and .IpcMode == "private" and .RestartPolicy.Name == "no"
        and (.CapAdd | length == 0) and (.Devices | length == 0)
        and (.VolumesFrom | length == 0)) and
      (.Mounts | length == 1 and (.[0] | .Type == "bind" and
        .Source == $password and .Destination == "/run/owner" and
        .RW == false and .Propagation == "rprivate"))
    )' > /dev/null
  # A declared tmpfs alone does not tell us where the running server writes.
  # This drill supports only the standard data directory and an inline WAL.
  local data
  data=$(rehearsal_sql -c 'SHOW data_directory')
  [[ $data == /var/lib/postgresql/data ]]
  [[ $(database realpath -e "$data") == "$data" ]]
  [[ $(database realpath -e "$data/pg_wal") == "$data/pg_wal" ]]
  [[ $(database stat -f -c %T "$data" "$data/pg_wal") == $'tmpfs\ntmpfs' ]]
  [[ $(rehearsal_sql -c 'SELECT system_identifier FROM pg_control_system()') == "$NCE_TARGET_CLUSTER" ]]
  # Role and membership changes can originate in any database.
  [[ $(rehearsal_sql -c "SELECT NOT EXISTS (SELECT FROM pg_stat_activity
      WHERE pid<>pg_backend_pid() AND backend_type='client backend')
      AND NOT EXISTS (SELECT FROM pg_prepared_xacts)") == t ]]
}
[[ $(docker_local context inspect default -f '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]]
offline
# Restoring into a precreated database skips its CREATE DATABASE statement.
# Compare the definition rendered by the same PG17 tools, without executing it.
database_definition() {
  database pg_restore --create --schema-only -f - | awk '
    /^CREATE DATABASE nce WITH / { capture = 1; starts++ }
    capture { print }
    capture && /^ALTER DATABASE nce OWNER TO postgres;$/ { capture = 0; ends++ }
    END { if (starts != 1 || ends != 1) exit 1 }
  '
}
database_definition < "$point/db.dump" > "$point/definition"
database pg_dump -U postgres -d nce -Fc --schema-only | database_definition |
  cmp -s "$point/definition" -
create_rehearsal_roles
rehearsal_sql < deploy/rollback/request-roles.sql
rehearsal_sql < deploy/rollback/role-evidence.sql | cmp -s "$point/roles" -
offline
database pg_restore -U postgres -d nce --exit-on-error --single-transaction < "$point/db.dump"
rehearsal_sql -c "ALTER DATABASE nce SET nce.bootstrap = 'rehearsal'"
rehearsal_sql < deploy/rollback/database-settings.sql | cmp -s "$point/settings" -
rehearsal_sql < deploy/rollback/role-evidence.sql | cmp -s "$point/roles" -

# Compare the full ACL blocks, including owners and grantor switches. Other
# schema text can change on round-trip (e.g. redundant CHECK parentheses).
grants() {
  database pg_restore --schema-only -f - | awk '
    /^-- Name: / { acl = /; Type: (DEFAULT )?ACL;/ }
    /^-- PostgreSQL database dump complete/ { acl = 0 }
    acl { print }
  '
}
grants < "$point/db.dump" > "$point/expected-acl"
test -s "$point/expected-acl"
database pg_dump -U postgres -d nce -Fc --schema-only | grants | cmp -s "$point/expected-acl" -
database pg_dump -U postgres -d nce -Fc --schema-only | database_definition |
  cmp -s "$point/definition" -
for probe in backend/tests/prisma/runtimeRoleBoundary.probe.sql \
             backend/tests/prisma/schemaGovernance.probe.sql deploy/database/selfHosted.probe.sql; do
  rehearsal_sql < "$probe" > /dev/null
done
rehearsal_sql -c 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' -f - \
  < deploy/recovery/records.sql | cmp -s "$point/records" -
offline
age_check
printf 'Database comparison passed. Snapshot age %s seconds. Keep access closed.\n' "$age"
