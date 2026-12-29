# deploy/database/jobs.sh — run one approved tool at a time before the API starts.
# Source in the private rehearsal shell after building the release owner image.
private_database_id() (
  set -euo pipefail
  local id state network
  id=$(rehearsal_compose ps -q postgres) || exit 1
  [[ $id =~ ^[0-9a-f]{64}$ ]] || exit 1
  network="${project}_default"
  state=$(rehearsal_docker inspect --format \
    '{{.HostConfig.NetworkMode}} {{len .NetworkSettings.Networks}} {{len .HostConfig.PortBindings}} {{.State.Health.Status}}' \
    "$id") || exit 1
  [[ $state == "$network 1 0 healthy" ]] || exit 1
  # Require a private bridge with PostgreSQL as its only attached container.
  state=$(rehearsal_docker network inspect --format \
    '{{.Driver}} {{.Internal}} {{len .Containers}} {{range $id, $_ := .Containers}}{{$id}}{{end}}' \
    "$network") || exit 1
  [[ $state == "bridge true 1 $id" ]] || exit 1
  printf '%s\n' "$id"
)

rehearsal_job() (
  set +x
  set -euo pipefail
  local id
  [[ $# == 1 && $owner_image =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
  case $1 in
    prisma:status|prisma:diff|prisma:diff:reverse|prisma:migrations:verify:exact|\
    pgboss:install|prisma:migrate:deploy|seed:reference) ;;
    *) echo 'Unsupported rehearsal command' >&2; exit 1 ;;
  esac
  id=$(private_database_id) || exit 1
  [[ $id == "$database_id" ]] || exit 1
  # Only the child sees the URL. No secret in argv, Docker metadata or the API.
  rehearsal_docker run --pull=never --rm -i --read-only --tmpfs /tmp \
    --network "container:$id" "$owner_image" sh -ec '
      read -r password
      case "$password" in ""|*[!0-9a-f]*) exit 1 ;; esac
      test "${#password}" = 64
      export DIRECT_URL="postgresql://postgres:$password@127.0.0.1:5432/nce"
      exec npm run "$1"
    ' sh "$1" < "$d/postgres_password"
)
