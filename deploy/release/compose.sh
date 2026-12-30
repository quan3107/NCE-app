#!/bin/bash
# deploy/release/compose.sh operates one existing, private rehearsal stack per host.
set -euo pipefail
umask 077

rehearsal_docker() {
  local limit=60 remaining
  case $1 in
    pull|run) limit=600 ;;
    compose)
      case " $* " in
        *" stop "*) limit=135 ;;
        *" up "*) limit=110 ;;
        *" exec "*) limit=75 ;;
      esac
      ;;
  esac
  # The caller's deadline covers a whole sequence, including slow commands.
  if [[ -n ${poll_deadline:-} ]]; then
    remaining=$((poll_deadline - SECONDS))
    (( remaining > 0 )) || return 124
    if (( remaining < limit )); then limit=$remaining; fi
  fi
  /usr/bin/timeout --foreground --kill-after=5s "${limit}s" docker --context default "$@"
}

rehearsal_compose() {
  rehearsal_docker compose --env-file "$d/settings" -p "$project" \
    -f deploy/compose.yaml -f deploy/tunnel/compose.yaml \
    -f deploy/storage/compose.yaml -f deploy/release/compose.yaml "$@"
}

rehearsal_sql() {
  rehearsal_compose exec -T -e PGCONNECT_TIMEOUT=5 \
    -e 'PGOPTIONS=-c statement_timeout=60000 -c lock_timeout=5000' \
    postgres psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d nce "$@"
}

image_id() {
  local id label
  id=$(rehearsal_docker image inspect --format '{{.Id}}' "$1")
  [[ $id =~ ^sha256:[0-9a-f]{64}$ ]]
  label=$(rehearsal_docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$id")
  [[ $label == "$revision" ]]
  printf '%s\n' "$id"
}

# The only peers allowed before drain and after startup are this API and PostgreSQL.
api_id() {
  local id members status
  id=$(rehearsal_compose ps -q api)
  [[ $id =~ ^[0-9a-f]{64}$ ]]
  members=$(rehearsal_docker network inspect --format \
    '{{.Driver}} {{.Internal}} {{range $id, $_ := .Containers}}{{$id}} {{end}}' "${project}_default")
  [[ $members == "bridge true $database_id $id " || $members == "bridge true $id $database_id " ]]
  status=$(rehearsal_docker inspect --format '{{.State.Health.Status}} {{len .HostConfig.PortBindings}}' "$id")
  [[ $status == 'healthy 0' ]]
  printf '%s\n' "$id"
}

# Unlike mutating owner jobs these read-only commands must run with the old API up.
preflight_job() {
  case "$1" in
    prisma:status|prisma:diff|prisma:diff:reverse|prisma:migrations:verify:pending) ;;
    *) return 1 ;;
  esac
  rehearsal_docker run --pull=never --rm -i --read-only --tmpfs /tmp \
    --network "container:$database_id" "$owner_image" sh -ec '
      read -r password
      case "$password" in ""|*[!0-9a-f]*) exit 1 ;; esac
      test "${#password}" = 64
      # Random dotenv tips would invalidate an otherwise identical plan.
      export DOTENV_CONFIG_QUIET=true
      export DIRECT_URL="postgresql://postgres:$password@127.0.0.1:5432/nce"
      exec npm run "$1"
    ' sh "$1" < "$d/postgres_password"
}

check_database_health_probe() {
  local command
  command=$(rehearsal_docker inspect --format '{{json .Config.Healthcheck.Test}}' "$database_id")
  [[ $command == '["CMD","pg_isready","-h","127.0.0.1","-U","postgres","-d","postgres"]' ||
     $command == '["CMD","pg_isready","-h","127.0.0.1","-U","postgres","-d","nce"]' ]]
}

preflight() {
  local status=0 pending=false direction code
  check_database_health_probe
  api_id >/dev/null
  rehearsal_docker run --pull=never --rm --network none --read-only --tmpfs /tmp \
    -e DATABASE_URL=postgresql://offline@127.0.0.1:5432/nce "$owner_image" npm run prisma:validate
  preflight_job prisma:migrations:verify:pending
  preflight_job prisma:status > "$record/status" 2>&1 || status=$?
  if (( status )); then
    [[ $status == 1 ]]
    grep -Eq 'Following migrations? have not yet been applied' "$record/status"
    if grep -Eqi 'failed|diverg|missing from the local migrations directory' "$record/status"; then exit 1; fi
    pending=true
  fi
  for direction in prisma:diff prisma:diff:reverse; do
    code=0
    preflight_job "$direction" > "$record/$direction" 2>&1 || code=$?
    if (( code )); then
      [[ $pending == true && $code == 2 ]]
    fi
  done
  # Compare the actual plan with the independently reviewed plan before maintenance.
  if [[ $pending == true ]]; then
    (cd "$record" && sha256sum status prisma:diff prisma:diff:reverse) > "$record/actual"
    cmp "$record/actual" "$record/approved"
  fi
  # A pending migration may create indexes required by the new governance
  # probe. Check the installed catalog here and the full target after DDL.
  local healthy
  healthy=$(rehearsal_sql -c "SELECT current_user='postgres' AND current_database()='nce'
    AND current_setting('server_version_num')::int / 10000=17
    AND NOT pg_is_in_recovery()
    AND EXISTS (SELECT FROM pg_extension WHERE extname='citext')
    AND NOT EXISTS (SELECT FROM pg_constraint WHERE connamespace='public'::regnamespace AND NOT convalidated)
    AND NOT EXISTS (SELECT FROM pg_index WHERE NOT indisvalid OR NOT indisready)
    AND NOT EXISTS (SELECT FROM pg_locks WHERE NOT granted)")
  [[ $healthy == t ]]
}

drain() {
  local id result
  id=$(api_id)
  rehearsal_compose stop --timeout 120 api
  result=$(rehearsal_docker inspect --format '{{.State.Status}} {{.State.ExitCode}} {{.State.OOMKilled}}' "$id")
  [[ $result == 'exited 0 false' ]]
}

no_writers() {
  local id clear poll_deadline=$((SECONDS + 30))
  # Older projects probe nce. Only retry an idle local probe or vacuum.
  # Require a clean sample afterward, rechecking network isolation too.
  while (( SECONDS < poll_deadline )); do
    id=$(private_database_id)
    [[ $database_id == "$id" ]]
    clear=$(rehearsal_sql -c "WITH others AS (
      SELECT backend_type, usename, client_addr, application_name, state, query,
        backend_xid, backend_xmin FROM pg_stat_activity
      WHERE datname=current_database() AND pid <> pg_backend_pid()
    ) SELECT CASE
      WHEN EXISTS (SELECT FROM others WHERE (
        backend_type='autovacuum worker' OR (
          backend_type='client backend' AND usename='postgres'
          AND client_addr='127.0.0.1'::inet AND application_name='pg_isready'
          AND coalesce(query,'')='' AND (state IS NULL OR state='idle')
          AND backend_xid IS NULL AND backend_xmin IS NULL
        )) IS NOT TRUE)
        OR EXISTS (SELECT FROM pg_prepared_xacts WHERE database=current_database())
        OR EXISTS (SELECT FROM pgboss.job WHERE state='active') THEN 'blocked'
      WHEN EXISTS (SELECT FROM others) THEN 'retry'
      ELSE 't' END")
    case $clear in
      t) (( SECONDS < poll_deadline )); return ;;
      retry) sleep 1 ;;
      *) return 1 ;;
    esac
  done
  return 1
}

migrate() {
  no_writers
  local task
  for task in pgboss:install prisma:migrate:deploy seed:reference prisma:status \
    prisma:migrations:verify:exact prisma:diff prisma:diff:reverse; do
    rehearsal_job "$task"
  done
}

probes() {
  local plans
  no_writers
  rehearsal_sql < backend/tests/prisma/runtimeRoleBoundary.probe.sql
  rehearsal_sql < backend/tests/prisma/schemaGovernance.probe.sql
  plans=$(mktemp "$record/self-hosted-plans.XXXXXXXX")
  rehearsal_sql < deploy/database/selfHosted.probe.sql > "$plans"
  [[ -s $plans ]]
}

check_api() {
  local id identity
  id=$(api_id)
  identity=$(rehearsal_docker inspect --format '{{.Image}} {{.RestartCount}}' "$id")
  [[ $identity == "$api_image 0" ]]
  rehearsal_docker exec "$id" node -e '
    if (process.env.NCE_WORKERS_PAUSED !== process.argv[1]) process.exit(1)
    fetch("http://127.0.0.1:4000/health", {signal: AbortSignal.timeout(3000)})
      .then(async r => {
        const body = await r.json()
        if (r.status !== 200 || body.ok !== true || body.checks.ieltsConfig.ready !== true) process.exit(1)
      })
      .catch(() => process.exit(1))
  ' "$NCE_WORKERS_PAUSED"
  printf '%s\n' "$id"
}

start_api() {
  local id quiet
  rehearsal_compose up -d --no-deps --force-recreate --no-build --pull never --wait --wait-timeout 90 api
  id=$(check_api)
  if [[ $NCE_WORKERS_PAUSED == true ]]; then
    quiet=$(rehearsal_sql -c "SELECT NOT EXISTS (SELECT FROM pg_stat_activity
      WHERE usename='nce_job_runner' OR application_name='nce-app-jobs')")
    [[ $quiet == t ]]
  else
    printf '%s\n' "$id" > "$record/active"
  fi
}

runner() {
  local id ip started count ready poll_deadline=$((SECONDS + 180))
  id=$(check_api)
  [[ $id == "$(< "$record/active")" ]]
  ip=$(rehearsal_docker inspect --format "{{(index .NetworkSettings.Networks \"${project}_default\").IPAddress}}" "$id")
  [[ $ip =~ ^[0-9.]+$ ]]
  started=$(rehearsal_docker inspect --format '{{.State.StartedAt}}' "$id")
  [[ $started =~ ^[0-9T:.-]+Z$ ]]
  while (( SECONDS < poll_deadline )); do
    ready=$(rehearsal_sql -c "SELECT count(*) > 0 AND
      bool_and(client_addr IS NOT DISTINCT FROM '$ip'::inet AND application_name='nce-app-jobs'
        AND usename='nce_job_runner') AND EXISTS (SELECT FROM pgboss.job
        WHERE name LIKE 'notifications.%' AND state='completed' AND started_on > '$started')
      FROM pg_stat_activity WHERE usename='nce_job_runner' OR application_name='nce-app-jobs'")
    if [[ $ready == t ]]; then
      count=$(rehearsal_docker logs "$id" 2>&1 | awk '/"msg":"Job runner started"/ {n++} END{print n+0}')
      [[ $count == 1 ]]
      check_api > "$record/verified"
      cmp "$record/active" "$record/verified"
      (( SECONDS < poll_deadline ))
      return
    fi
    sleep 5
  done
  return 1
}

operate() {
  [[ $# == 5 && $EUID == 0 ]]
  local stage=$1 revision=$2 attempt=$5
  [[ $revision =~ ^[0-9a-f]{40}$ && $4 =~ ^sha256:[0-9a-f]{64}$ && $3 =~ ^sha256:[0-9a-f]{64}$ ]]
  [[ $3 != "$4" && $attempt =~ ^[0-9a-f-]{36}$ ]]
  local d=/etc/nce/rehearsal record="/var/lib/nce/$attempt"
  local owner="ghcr.io/quan3107/nce-app-owner@$4"
  local project database_id api_image owner_image status tree
  project=$(< "$d/project")
  [[ $project =~ ^nce-[0-9a-f]{16}$ ]]
  cd "$record/source"
  tree=$(git rev-parse HEAD)
  [[ $tree == "$revision" ]]
  tree=$(git status --porcelain --ignored)
  [[ -z $tree ]]
  source deploy/database/jobs.sh
  export NCE_REHEARSAL_DIR="$d" NCE_RELEASE_IMAGE="ghcr.io/quan3107/nce-app-api@$3"
  export NCE_WORKERS_PAUSED=true
  if [[ $stage == resume || $stage == runner ]]; then export NCE_WORKERS_PAUSED=false; fi
  status=$(rehearsal_docker context inspect default --format '{{.Endpoints.docker.Host}}')
  [[ $status == unix:///var/run/docker.sock ]]
  rehearsal_compose config --quiet
  database_id=$(rehearsal_compose ps -q postgres)
  [[ $database_id =~ ^[0-9a-f]{64}$ ]]
  status=$(rehearsal_docker inspect --format \
    '{{.HostConfig.NetworkMode}} {{len .NetworkSettings.Networks}} {{len .HostConfig.PortBindings}} {{.State.Health.Status}}' "$database_id")
  [[ $status == "${project}_default 1 0 healthy" ]]
  if [[ $stage == preflight ]]; then
    printf '%s\n' "$database_id" > "$record/database"
    rehearsal_docker pull "$NCE_RELEASE_IMAGE"
    rehearsal_docker pull "$owner"
  fi
  [[ $database_id == "$(< "$record/database")" ]]
  api_image=$(image_id "$NCE_RELEASE_IMAGE")
  owner_image=$(image_id "$owner")
  case "$stage" in
    preflight) preflight ;;
    drain) drain ;;
    no-writers) no_writers ;;
    migrate) migrate ;;
    probes) probes ;;
    paused|resume) start_api ;;
    runner) runner ;;
    *) exit 1 ;;
  esac
}

stage_limit() {
  case $1 in
    preflight|migrate) echo 900 ;;
    no-writers) echo 45 ;;
    *) echo 180 ;;
  esac
}

bounded_stage() {
  # Bound the entire stage, including stalled Docker CLI calls. A timeout
  # never implies that a container-side operation has stopped.
  exec /usr/bin/timeout --kill-after=5s "$(stage_limit "$2")s" \
    /bin/bash -c 'source "$1"; shift; shopt -s inherit_errexit; operate "$@"' \
    nce-stage "$@" > /dev/null
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  bounded_stage "$0" "$@"
fi
