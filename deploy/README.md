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

## Crash and reboot with committed coursework

Run this separate DEP-12 drill only in an approved, isolated disposable
Ubuntu guest. Keep the original VM powered off. Use the private stack
above with the [synthetic class](database/fixtures.md) initialized **before**
API startup. Leave workers enabled and exclude all other writers. Use
the same release, project, settings, PostgreSQL volume and audio bind
throughout. Save the guest identity, revision, image IDs, container IDs,
cluster identifier, boot ID and timestamps privately. Use a stopwatch
outside the guest. Stop on a mismatch, a timeout or an extra restart.

### Establish the baseline

1. Check Docker is active and enabled. Require exactly the healthy API and
   PostgreSQL on the internal bridge, no published ports and both restart
   policies set to `unless-stopped`. Record the API restart count and
   `.State.StartedAt` with `rehearsal_docker inspect`. Allow at least ten
   seconds of stable operation.
2. Run the HTTP and SQL checks above. Require HTTP 200 with both readiness
   flags true, the expected PostgreSQL 17 cluster and a fresh completed
   notification job. Use the following query at every checkpoint. Set
   `started` from the **current** API container each time. A completion
   timestamp alone can include work claimed before the interruption.

```bash
set -euo pipefail
started=$(rehearsal_docker inspect -f '{{.State.StartedAt}}' "$(rehearsal_compose ps -q api)")
[[ $started =~ ^[0-9T.:Z-]+$ ]]
rehearsal_sql -c "SELECT count(*) FROM pgboss.job
  WHERE name LIKE 'notifications.%' AND state='completed'
    AND started_on > '$started' AND completed_on >= started_on"
```

3. Require a positive count within three minutes. Reuse the committed
   [marker](#prove-persistence) or create it once with that section's SQL
   in a fresh project. Run the following in the private shell with
   `umask 077`. Save the first successful output to a new private baseline
   file. Repeat to separate files and compare with `cmp` after each event.
   Keep the baseline immutable. Require identical nonempty results.

```bash
coursework_snapshot() (
  set -euo pipefail
  rehearsal_sql -f - < deploy/database/coursework.sql
  for table in courses enrollments assignments submissions grades \
    nce_lessons nce_exercises nce_course_lesson_assignments; do
    expected=2
    if [[ $table == enrollments ]]; then expected=5; fi
    test "$(rehearsal_sql -c "SELECT count(*) FROM public.$table")" = "$expected"
    # Sort full rows so the same check covers composite keys too.
    rehearsal_sql -c "SELECT to_jsonb(t) FROM public.$table t ORDER BY 1" | sha256sum
  done
  test "$(rehearsal_sql -c 'SELECT count(*) FROM rehearsal.marker')" = 1
  rehearsal_sql -c 'SELECT val FROM rehearsal.marker'
)
```

4. From the non-root API verify the two Ogg files are read-only. Use
   [protected playback](database/fixtures.md#check-protected-playback)
   to request fresh signed links as the enrolled student. Require HTTP 200
   with JSON from each lookup, then HTTP 200 with `audio/ogg` from each
   signed URL. Compare both downloads with the mounted files and original
   SHA-256 digests. Require denial for the unenrolled peer and 401 for
   unsigned audio. Keep tokens, addresses, URLs and responses private.

### Interrupt only the API

Inside the approved guest, identify the saved API container by full ID,
project, service and image. Check it still owns the same guest PID via
`.State.Pid`. On Ubuntu with systemd cgroups, open a PID file descriptor
with `os.pidfd_open` in a privileged guest process. Require PID greater
than one, `/proc/<pid>/exe` pointing to `/usr/local/bin/node` and the exact
`0::/system.slice/docker-<full-id>.scope` cgroup. Abort on any difference.
Use `signal.pidfd_send_signal` on that descriptor to send SIGKILL once.
This pins the target through the checks. Do not stop the container or
signal a host PID from the workstation.

Within 90 seconds require the same API container, one restart increment,
a later start time and restored readiness. Repeat all baseline checks,
including a job started after the new API start. Keep the boot ID unchanged.

### Observe one supervised reboot

The prerequisites in #159 apply to clean-host acceptance. This offline
drill uses the private baseline above and leaves that acceptance open.

1. Confirm the guest name and save its `/proc/sys/kernel/random/boot_id`.
   Obtain fresh approval for one reboot of that guest. Start the timer
   and reboot only the disposable guest. Leave the workstation running.
2. Reconnect to the same guest and require a changed boot ID. Restore
   only shell variables and functions. Observe Docker and the two saved
   container IDs without issuing `up`, `start` or `restart` commands.
   Docker may reset restart counts across a daemon restart.
3. Compare the API's new `.State.StartedAt` with the guest boot time
   (`btime` in `/proc/stat`, in Unix seconds). Require a start after boot.
   Repeat every baseline check, including the job query with the new
   start time. Record elapsed times and redacted results.

If recovery fails, preserve private evidence and stop. Manual recovery
or a second reboot cannot count as a pass.

### Local evidence and outstanding checks

On 2026-12-31 UTC, the offline x86-64 Ubuntu copy `nce-restart-rehearsal`
ran API and owner images built from `b72e3c5c` with PostgreSQL 17.
After SIGKILL the API restarted once, passed readiness in 7 seconds and
completed two fresh notification jobs within 68 seconds. After the single
guest reboot both services were healthy within 15 seconds, HTTP readiness
passed within 16 seconds and two fresh jobs were verified within 49 seconds.
No manual starts were needed. Both interruptions preserved the cluster,
marker, two submissions, two grades, two lessons, two exercises and both
read-only audio files. Signed downloads matched and peer and unsigned
access remained denied. These timings describe one local run. The run
used full-row hashes for submissions, grades, lessons and exercises.

On 2026-12-31 UTC a second isolated Ubuntu guest, `nce-restart-verification`,
ran the expanded check on `c610b108` with PostgreSQL 17.12. The API
restarted once after SIGKILL. HTTP readiness returned in 7 seconds and
both notification jobs completed within 69 seconds. After one approved
guest reboot, the boot ID changed and both original containers and HTTP
were healthy within 16 seconds. No manual start was needed. Both
`notifications.due-soon` and `notifications.deliver-queued` started after
the new API start and completed within 47 seconds of the reboot request.

Full-row SHA-256 hashes matched the baseline after **both** interruptions
for all eight tables. The two courses, five enrollments, two assignments
(including the unpublished listening draft and its instructions), two
submissions, two grades, two lessons, two exercises and two course-to-lesson
links were unchanged. The cluster and committed marker matched. At all
three checkpoints both read-only Ogg files matched byte for byte on signed
downloads and returned the correct first 32 bytes on range requests.
Peer lookups returned 403. Anonymous lookups and unsigned audio returned 401.

Neither guest had public ingress, a connector or external storage access.
Keep [hosted Tunnel recovery](https://github.com/quan3107/NCE-app/issues/215)
open. On a separately approved host repeat the
[Tunnel recovery checks](tunnel/README.md#verify-isolation-privacy-and-recovery),
including automatic reconnection, external health, direct-port isolation,
access controls and privacy. Verify private object access separately.
