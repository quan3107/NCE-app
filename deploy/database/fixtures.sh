# deploy/database/fixtures.sh — pass only approved inputs to a private owner
# job. Derive the API targets from the same rendered settings used at startup.
create_rehearsal_class() (
  set +x
  set -euo pipefail
  local id file
  [[ $owner_image =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
  [[ $(git rev-parse HEAD) == "$revision" ]] || exit 1
  id=$(private_database_id) || exit 1
  [[ $id == "$database_id" ]] || exit 1
  for file in "$d/class-approval.json" "$d/class-logins.json"; do
    [[ -f $file && ! -L $file && $(stat -c %a "$file") == 600 ]] || exit 1
  done

  # Never send the full release environment to the owner container.
  # Construct the complete input before Docker starts. A failed Compose or
  # jq command must never feed a partial approval to the database job.
  local input
  input=$(rehearsal_compose config --format json 2>/dev/null |
    jq -ce --arg audio "$d/audio" --slurpfile approval "$d/class-approval.json" \
      --slurpfile accounts "$d/class-logins.json" '
    .services.api.environment as $api |
    select($api.NCE_ASSET_ROOT == "/srv/nce/audio") |
    select([.services.api.volumes[] | select(.target == $api.NCE_ASSET_ROOT)] |
      length == 1 and .[0].type == "bind" and .[0].read_only and .[0].source == $audio) |
    select(($approval|length) == 1 and ($accounts|length) == 1) |
    select($api.DATABASE_URL | test("^postgresql://nce_runtime:[a-f0-9]{64}@postgres:5432/nce\\z")) |
    select($api.JOB_DATABASE_URL | test("^postgresql://nce_job_runner:[a-f0-9]{64}@postgres:5432/nce\\z")) |
    {approval:$approval[0], accounts:$accounts[0], settings:{
      database:"postgres:5432/nce", mode:$api.NODE_ENV, mail:$api.NCE_MAIL_ENVIRONMENT,
      recipients:$api.NCE_REHEARSAL_RECIPIENTS, account:$api.R2_ACCOUNT_ID,
      jurisdiction:$api.R2_JURISDICTION, bucket:$api.R2_BUCKET
    }}' 2>/dev/null) || exit 1
  {
    sed -n '1p' "$d/postgres_password"
    printf '%s\n' "$input"
  } | rehearsal_docker run --pull=never --rm -i --read-only --tmpfs /tmp \
    --mount "type=bind,src=$d/audio,dst=/srv/nce/audio,readonly" \
    --network "container:$id" "$owner_image" sh -ec '
      read -r password
      case "$password" in ""|*[!0-9a-f]*) exit 1 ;; esac
      test "${#password}" = 64
      export DIRECT_URL="postgresql://postgres:$password@127.0.0.1:5432/nce"
      exec npm run --silent bootstrap:rehearsal
    '
)
