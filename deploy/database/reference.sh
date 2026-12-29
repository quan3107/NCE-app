# deploy/database/reference.sh — verify reference bootstrap before opening a fresh rehearsal.
# Use only after both migration diffs and all three database probes pass.
rehearsal_readiness() (
  set +x
  set -euo pipefail
  local id runtime
  [[ $owner_image =~ ^sha256:[0-9a-f]{64}$ ]] || exit 1
  id=$(private_database_id) || exit 1
  [[ $id == "$database_id" ]] || exit 1
  runtime=$(sed -n 's/^NCE_RUNTIME_PASSWORD=//p' "$d/settings")
  [[ $runtime =~ ^[0-9a-f]{64}$ ]] || exit 1
  # This container gets only the restricted login, never the owner password.
  printf '%s\n' "$runtime" | rehearsal_docker run --pull=never --rm -i \
    --read-only --tmpfs /tmp --network "container:$id" "$owner_image" sh -ec '
      read -r password
      export DATABASE_URL="postgresql://nce_runtime:$password@127.0.0.1:5432/nce"
      exec npm run verify:ielts-config
    '
)

verify_rehearsal_reference() (
  set +x
  set -euo pipefail
  local first second
  [[ $(private_database_id) == "$database_id" ]] || exit 1
  # Refuse unexpected application data before any writes.
  rehearsal_sql < deploy/database/reference.sql >/dev/null || exit 1
  rehearsal_job seed:reference || exit 1
  first=$(rehearsal_sql < deploy/database/reference.sql) || exit 1
  # Drafts may be empty. The bootstrap must populate the other reference tables.
  if ! awk -F'|' 'NF != 3 || ($1 != "cms_page_drafts" && $2 < 1) {exit 1}
      END {if (NR != 22) exit 1}' <<< "$first"; then
    echo 'Missing baseline reference rows' >&2
    exit 1
  fi
  rehearsal_job seed:reference || exit 1
  second=$(rehearsal_sql < deploy/database/reference.sql) || exit 1
  if [[ $first != "$second" ]]; then
    echo 'Reference data changed on the second seed' >&2
    exit 1
  fi
  echo 'Reference counts and values unchanged on replay'
  rehearsal_readiness
)
