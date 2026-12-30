# deploy/rollback/failure-lab.sh is sourced only by failures.mjs with a fresh local project.
set -euo pipefail
shopt -s inherit_errexit
umask 077
source deploy/database/jobs.sh
source deploy/database/create-roles.sh

rehearsal_docker() { docker --context default "$@"; }
rehearsal_compose() {
  rehearsal_docker compose --env-file "$d/settings" -p "$project" \
    -f deploy/compose.yaml -f "$d/overlay.yaml" "$@"
}
rehearsal_sql() {
  rehearsal_compose exec -T postgres psql -XqAt -v ON_ERROR_STOP=1 -U postgres -d nce "$@"
}
[[ $(rehearsal_docker context inspect default --format '{{.Endpoints.docker.Host}}') == unix:///var/run/docker.sock ]]
[[ $project =~ ^nce-[0-9a-f]{32}$ && $d == /tmp/nce-drill-* ]]
[[ $api_image =~ ^sha256:[a-f0-9]{64}$ && $owner_image =~ ^sha256:[a-f0-9]{64}$ ]]

prepare() {
  [[ -z $(rehearsal_docker ps -aq --filter label=com.docker.compose.project="$project") ]]
  [[ -z $(rehearsal_docker volume ls -q --filter label=com.docker.compose.project="$project") ]]
  [[ -z $(rehearsal_docker network ls -q --filter label=com.docker.compose.project="$project") ]]
  mkdir "$d/audio"
  openssl rand -hex 32 > "$d/postgres_password"
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out "$d/jwt_private.pem"
  openssl pkey -in "$d/jwt_private.pem" -pubout -out "$d/jwt_public.pem"
  # Only synthetic mounts need to cross UIDs. Their host parent stays
  # 0700. The owner password and database settings remain 0600.
  [[ $(stat -c %a "$d") == 700 ]]
  chmod 0755 "$d/audio"
  chmod 0644 "$d/jwt_private.pem" "$d/jwt_public.pem"
  printf '%s\n' "NCE_REHEARSAL_DIR=$d" "NCE_RUNTIME_PASSWORD=$(openssl rand -hex 32)" \
    "NCE_JOB_PASSWORD=$(openssl rand -hex 32)" "GOOGLE_CLIENT_SECRET=$(openssl rand -hex 16)" \
    "BREVO_API_KEY=$(openssl rand -hex 16)" "BREVO_SENDER_NAME=Rehearsal" \
    "BREVO_SENDER_EMAIL=check@example.invalid" "GOOGLE_CLIENT_ID=synthetic" \
    "GOOGLE_REDIRECT_URI=https://api.example.invalid/api/v1/auth/google/callback" \
    "CORS_ALLOWED_ORIGINS=https://app.example.invalid" > "$d/settings"
  printf '%s\n' 'services:' '  api:' "    image: $api_image" '    restart: "no"' > "$d/overlay.yaml"
  rehearsal_compose config --quiet
  # Compose keeps host ownership for file-backed secrets. Test actual access
  # as the image user before creating the database, including UID remapping.
  rehearsal_docker run --pull=never --rm --network none --read-only \
    --mount "type=bind,src=$d/jwt_private.pem,dst=/run/secrets/jwt_private,readonly" \
    --mount "type=bind,src=$d/jwt_public.pem,dst=/run/secrets/jwt_public,readonly" \
    --mount "type=bind,src=$d/audio,dst=/srv/nce/audio,readonly" \
    "$api_image" sh -ec 'test "$(id -u)" != 0
      test -r /run/secrets/jwt_private
      test -r /run/secrets/jwt_public
      test -x /srv/nce/audio'
}

bootstrap() {
  rehearsal_compose up --pull never --no-build --wait --wait-timeout 90 -d postgres
  database_id=$(private_database_id)
  printf '%s\n' "$database_id" > "$d/database"
  [[ $(rehearsal_sql -c "SELECT current_setting('server_version_num')::int / 10000") == 17 ]]
  create_rehearsal_roles
  for job in pgboss:install prisma:migrate:deploy seed:reference prisma:status prisma:migrations:verify:exact; do
    rehearsal_job "$job"
  done
  activate
  rehearsal_compose stop -t 120 api
  [[ $(private_database_id) == "$database_id" ]]
}

activate() {
  rehearsal_compose up --pull never --no-build --no-deps --force-recreate --wait --wait-timeout 90 -d api
}

require_database() {
  database_id=$(< "$d/database")
  [[ $database_id == "$(private_database_id)" ]]
  [[ $(rehearsal_sql -c 'SELECT version FROM ielts_config_versions WHERE is_active') == 1 ]]
}

unhealthy() {
  require_database
  rehearsal_sql -c 'UPDATE ielts_config_versions SET is_active=false WHERE version=1'
  [[ -z $(rehearsal_sql -c 'SELECT version FROM ielts_config_versions WHERE is_active') ]]
  if activate; then exit 1; fi
  local id status
  id=$(rehearsal_compose ps -aq api)
  status=$(rehearsal_docker inspect --format '{{.Image}} {{.State.Status}} {{.State.ExitCode}}' "$id")
  [[ $status == "$api_image exited 1" ]]
  rehearsal_docker logs "$id" > "$d/startup" 2>&1
  grep -q 'IELTS configuration readiness check failed' "$d/startup"
  grep -q 'Server bootstrap failed' "$d/startup"
  if grep -q 'Job runner started' "$d/startup"; then exit 1; fi
  rehearsal_sql -c 'UPDATE ielts_config_versions SET is_active=true WHERE version=1'
  require_database
  exit 42
}

broken_migration() {
  require_database
  local failed=20991231000000_drill_failure
  mkdir "$d/migrations"
  cp -R backend/src/prisma/migrations/. "$d/migrations"
  mkdir "$d/migrations/$failed"
  # Keep the original PostgreSQL error visible to Prisma's migration logger.
  printf '%s\n' 'SELECT 1/0;' > "$d/migrations/$failed/migration.sql"
  chmod -R a+rX "$d/migrations"
  if rehearsal_docker run --pull=never --rm -i --read-only --tmpfs /tmp \
    --network "container:$database_id" \
    --mount "type=bind,src=$d/migrations,dst=/app/backend/src/prisma/migrations,readonly" \
    "$owner_image" sh -ec '
      read -r password
      export DIRECT_URL="postgresql://postgres:$password@127.0.0.1:5432/nce"
      exec npm run prisma:migrate:deploy
    ' < "$d/postgres_password" > "$d/migration" 2>&1; then exit 1; fi
  grep -q 'division by zero' "$d/migration"
  [[ $(rehearsal_sql -c "SELECT count(*) FROM public._prisma_migrations
    WHERE migration_name='$failed' AND finished_at IS NULL AND rolled_back_at IS NULL") == 1 ]]
  if rehearsal_job prisma:status > "$d/status" 2>&1; then exit 1; fi
  grep -q "$failed" "$d/status"
  require_database
  exit 43
}
