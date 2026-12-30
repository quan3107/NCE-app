<!-- deploy/README.md documents the private Compose rehearsal and its acceptance checks. -->

# Private backend rehearsal

Use a disposable Linux host and synthetic data. The [Compose file](compose.yaml)
runs PostgreSQL 17 and the [production API](../backend/README.md#production-image).
The API starts pg-boss in the same Node.js process. Neither service publishes a
port. The internal network also prevents outbound provider calls. Use
`docker compose exec` for checks. This setup cannot verify real Google, Brevo
or R2 access.

## Prepare the host

Use a local Linux Docker Engine with Buildx and Compose v2 or later.
These commands pin the default Docker context and builder. They ignore
ambient overrides and stop if that daemon or builder cannot be verified
as local. Use a clean checkout and record `git rev-parse HEAD` and `uname -m`.
Builds require [download access](../backend/README.md#production-image).
Use a normal source checkout with readable package manifests. For an archive,
extract the tracked sources with `umask 022` before creating private settings.
Mode 0600 on `backend/package.json` can prevent the image's non-root user from
reading the root-owned copy. Keep secrets outside that tree.
Run the blocks in order from the repository root in a dedicated Bash shell.
Stop on any error.

Create a **new** private directory outside Git on persistent storage. Save its
path and project name for future runs. Reuse both across restarts and upgrades.
Generate these synthetic settings only once. Changing the password file will
not change an initialized database's password.

```bash
set -euo pipefail
d=$(mktemp -d "${HOME:?}/nce-rehearsal-XXXXXXXX")
project_id=$(openssl rand -hex 8)
test -d "${d:?}"
[[ $d == "$HOME"/nce-rehearsal-* ]]
[[ $project_id =~ ^[a-f0-9]{16}$ ]]
project="nce-$project_id"
printf 'Private directory %s, project %s\n' "$d" "$project"
(
umask 077
runtime_pw=$(openssl rand -hex 32)
job_pw=$(openssl rand -hex 32)
google_key=$(openssl rand -hex 16)
brevo_key=$(openssl rand -hex 16)
test "$runtime_pw" != "$job_pw"
mkdir "$d/audio"
openssl rand -hex 32 > "$d/postgres_password"
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$d/jwt_private.pem"
openssl pkey -in "$d/jwt_private.pem" -pubout -out "$d/jwt_public.pem"
printf '%s\n' \
  "NCE_REHEARSAL_DIR=$d" \
  "NCE_RUNTIME_PASSWORD=$runtime_pw" \
  "NCE_JOB_PASSWORD=$job_pw" \
  "CORS_ALLOWED_ORIGINS=https://app.example.invalid" \
  "GOOGLE_CLIENT_ID=synthetic" \
  "GOOGLE_CLIENT_SECRET=$google_key" \
  "GOOGLE_REDIRECT_URI=https://api.example.invalid/api/v1/auth/google/callback" \
  "BREVO_API_KEY=$brevo_key" \
  "BREVO_SENDER_NAME=Rehearsal" \
  "BREVO_SENDER_EMAIL=check@example.invalid" > "$d/settings"
)
```

Put an authorized synthetic WAV file at `$d/audio/check.wav`. For example, use
`ffmpeg -f lavfi -i anullsrc=r=16000:cl=mono -t 1 "$d/audio/check.wav"` for silence.
Keep the directory and settings private (0700 directories and 0600 files).
The image runs as `node` (UID 1000 on the tested image). Ensure that UID can
read both JWT files, traverse the audio directory and read its files. Check
user namespace mappings if needed. Bind-backed Compose secrets retain host
permissions. Only PostgreSQL receives `postgres_password`. The API receives the
keypair and two restricted login URLs. Docker administrators can inspect its
environment. Never paste expanded Compose configuration or raw logs into a PR.

## Start PostgreSQL first

Set `d` and `project` to the saved values in a new shell. Compose validates all
variables even when starting one service. Use different random hexadecimal
passwords for the runtime and job accounts. The clean environment avoids
shell overrides of the private settings.

```bash
set -euo pipefail
rehearsal_docker() {
  env -i HOME="$HOME" PATH="$PATH" BUILDX_BUILDER=default docker --context default "$@"
}
rehearsal_compose() {
  rehearsal_docker compose \
    --env-file "${d:?Set the private directory}/settings" \
    -p "${project:?Set the project name}" -f deploy/compose.yaml "$@"
}
rehearsal_sql() {
  rehearsal_compose exec -T postgres psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d nce "$@"
}
endpoint=$(rehearsal_docker context inspect default --format '{{.Endpoints.docker.Host}}')
[[ "$endpoint" == unix:///* ]]
rehearsal_docker buildx inspect default | awk '
  $1 == "Driver:" { local_driver = ($2 == "docker") }
  $1 == "Endpoint:" { nodes++; if ($2 != "default") bad = 1 }
  END { exit !(local_driver && nodes && !bad) }'
rehearsal_docker version
rehearsal_docker compose version
rehearsal_compose config --quiet
rehearsal_compose config --services
rehearsal_compose build --builder default api
rehearsal_compose run --rm --no-deps api node -p 'require("./package.json").name'
rehearsal_compose up -d --wait --wait-timeout 90 postgres
rehearsal_compose exec -T postgres pg_isready -h 127.0.0.1 -U postgres -d nce
rehearsal_sql -c 'SHOW server_version'
rehearsal_sql -c 'SELECT current_database(), system_identifier FROM pg_control_system()'
rehearsal_compose ps -a
```

The one-off manifest check should print `backend`. Expect only `postgres`
running, accepting TCP connections on major 17. An
image's `5432/tcp` or `4000/tcp` entry alone does not publish a host port.
Verify there are no host bindings with
`rehearsal_docker inspect --format '{{json .HostConfig.PortBindings}}' "$(rehearsal_compose ps -q postgres)"`.
Confirm the project's default network is internal with
`rehearsal_docker network inspect --format '{{.Internal}}' "${project}_default"`.

Record the cluster identifier privately with the verified host, environment,
project and volume at first startup for independent owner confirmation.

## Initialize before serving

Follow [first-time database migration](database/migrate.md) to create the
restricted roles, build the separate one-off owner image and install pg-boss
before Prisma. Check exact history, both schema diffs and all three database
probes. The private Compose database uses loopback inside its network namespace.
Never publish PostgreSQL or send owner credentials to the API.

Follow [reference replay](database/reference.md) to run `seed:reference`
twice, compare managed values and check IELTS readiness as `nce_runtime`.
Require all three database probes to pass again. Stop on any failure.
Do not run demo seeds. Compose never migrates or seeds automatically.
For an installation that needs accounts, complete the one-time
[administrator approval and verification](database/administrator.md)
before starting the API. Skip this for an account-free infrastructure check.
Only for approved rehearsal accounts, follow the [synthetic class procedure](database/fixtures.md)
with the API stopped and the recipient restriction in place.

## Start and inspect the API

Leave `NCE_WORKERS_PAUSED` unset for normal operation. Under verified
maintenance only, set it to `true` in the private settings for a paused
startup. This keeps readiness available without registering pg-boss.
Recreate the API with `false` before restoring traffic and verify a fresh
completed job. A healthy HTTP response alone does not confirm worker
activity. Allow the full 120-second Compose stop window and require exit
code zero before treating a shutdown as a clean drain.

```bash
rehearsal_compose up -d --wait --wait-timeout 90 api
rehearsal_compose ps -a
rehearsal_compose exec -T api node -e '
  fetch("http://127.0.0.1:4000/health").then(async response => {
    const data = await response.json()
    console.log(response.status, data.ok, data.checks.ieltsConfig.ready)
    if (response.status !== 200 || !data.ok || !data.checks.ieltsConfig.ready) process.exit(1)
  })'
rehearsal_sql -c "SELECT name, completed_on FROM pgboss.job
  WHERE name LIKE 'notifications.%' AND state='completed'
  ORDER BY completed_on DESC LIMIT 3"
```

Look for two healthy services, HTTP 200, two true flags and a newly completed
notification job. Allow a minute or two for the scheduler. Inspect locally with
`rehearsal_compose logs --tail 50 api` and `rehearsal_compose ps -a`. A running
container can still be starting or unhealthy. Docker restarts exited processes,
not an unhealthy process that stays alive.

## Exercise failures in the disposable project only

The migrations already install an active IELTS version. On a fresh synthetic
database, verify exactly version 1 is active before this drill. Stop if that
precondition fails. Leave the API stopped during the change. Restore the row
even if a later check fails.

```bash
(
set -euo pipefail
active_ielts() {
  rehearsal_sql -c 'SELECT version FROM ielts_config_versions WHERE is_active'
}
test "$(active_ielts)" = 1
rehearsal_compose stop api
restore_ielts() {
  result=$?
  trap - EXIT
  set +e
  rehearsal_compose stop api || result=1
  rehearsal_sql -c 'UPDATE ielts_config_versions SET is_active=true WHERE version=1' || result=1
  test "$(active_ielts)" = 1 || result=1
  if [ "$result" -eq 0 ]; then
    time rehearsal_compose up -d --wait --wait-timeout 90 api || result=1
  fi
  exit "$result"
}
trap restore_ielts EXIT
rehearsal_sql -c 'UPDATE ielts_config_versions SET is_active=false WHERE version=1'
remaining=$(active_ielts)
test -z "$remaining"
rehearsal_compose up -d --no-deps --force-recreate api
failed_api=$(rehearsal_compose ps -aq api)
for attempt in {1..30}; do
  state=$(rehearsal_docker inspect --format '{{.State.ExitCode}} {{.RestartCount}}' "$failed_api")
  if [[ $state =~ ^1[[:space:]][1-9][0-9]*$ ]]; then break; fi
  sleep 1
done
rehearsal_compose ps -a
[[ $state =~ ^1[[:space:]][1-9][0-9]*$ ]]
rehearsal_compose logs api | grep -o 'IELTS configuration readiness check failed'
rehearsal_compose logs api | grep -o 'Server bootstrap failed'
)
```

The logger emits fixed event labels and approved counters. Use the two
labels above together because raw exception messages and stacks are omitted.
With no active version the production API must exit before listening. Expect
exit 1 and restart attempts while PostgreSQL stays healthy. A failed drill
attempts to restore the row and skips automatic recovery. Inspect the row and
both service states before retrying. After successful recovery,
wait at least ten seconds and terminate PID 1 from inside the API container.

```bash
api_id=$(rehearsal_compose ps -q api)
rehearsal_docker inspect --format '{{.RestartCount}} {{.State.Health.Status}}' "$api_id"
rehearsal_compose exec -T api sh -c 'kill -TERM 1'
rehearsal_docker inspect --format '{{.RestartCount}} {{.State.Health.Status}}' "$api_id"
```

Repeat the inspection until the restart count increases and health returns,
or stop after 90 seconds and inspect the logs. Recheck HTTP and worker activity.
An explicit Compose stop suppresses `unless-stopped` recovery.

## Prove persistence

The project-scoped `postgres_data` volume holds `/var/lib/postgresql/data`.
The read-only audio bind maps `$d/audio` to `/srv/nce/audio` at
`NCE_ASSET_ROOT`. Keep the same source and project. Never remove volumes or
prune storage during this drill.

```bash
rehearsal_audio() {
  rehearsal_compose exec -T api node --input-type=module -e '
    import fs from "node:fs"
    import assert from "node:assert/strict"
    import {createHash} from "node:crypto"
    assert.notEqual(process.getuid(), 0)
    const path = process.env.NCE_ASSET_ROOT + "/check.wav"
    assert.throws(() => fs.openSync(path, "r+"), {code: "EROFS"})
    console.log(createHash("sha256").update(fs.readFileSync(path)).digest("hex"))'
}
(
set -euo pipefail
rehearsal_sql -c 'CREATE SCHEMA rehearsal; CREATE TABLE rehearsal.marker (val uuid PRIMARY KEY);
  INSERT INTO rehearsal.marker VALUES (gen_random_uuid())'
rehearsal_sql -c 'SELECT val FROM rehearsal.marker' > "$d/marker"
rehearsal_audio > "$d/audio.sha"
test -s "$d/marker"
test -s "$d/audio.sha"
rehearsal_compose ps -q
rehearsal_compose up -d --force-recreate --no-build --wait --wait-timeout 90
rehearsal_compose ps -q
rehearsal_sql -c 'SELECT val FROM rehearsal.marker' | cmp - "$d/marker"
rehearsal_audio | cmp - "$d/audio.sha"
)
```

Both container IDs should change. Require nonempty original evidence and two
successful comparisons. Keep the original marker and checksum for reboot.

## Supervised clean-host acceptance

Use an approved disposable machine and synthetic data. Record the exact
revision and [both architecture checks](../backend/README.md#verify-both-linux-platforms).
Stop if any prerequisite in [the acceptance ticket](https://github.com/quan3107/NCE-app/issues/159)
is unverified. A local rehearsal cannot certify hosted secrets or provider access.

On the guest, confirm `systemctl is-enabled docker.service` and
`systemctl is-active docker.service`. An administrator can enable Docker on
that guest with `sudo systemctl enable --now docker.service`. Both containers
must be running before shutdown. At boot the daemon applies `unless-stopped`
independently, without Compose dependency ordering. The API may have to retry.

Record the guest identity, `/proc/sys/kernel/random/boot_id`, service health,
job timestamps, port bindings, SQL marker and audio checksum. Obtain explicit
approval for that guest and reboot only the guest. Never reboot a development
workstation. After reconnecting, verify the boot ID changed before running
any start command. Restore shell variables and functions only. Repeat the
readiness, private networking and comparison checks without `up` or `start`.
Require a completed job newer than the boot time. Record elapsed recovery
time, redacted results and any outstanding gates.
