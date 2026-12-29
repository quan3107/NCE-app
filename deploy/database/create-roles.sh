# deploy/database/create-roles.sh — initialize a new private Compose cluster once.
# Source after defining rehearsal_sql in deploy/README.md. Run from the repo root.
create_rehearsal_roles() (
  set +x
  set -euo pipefail
  local runtime worker owner sql password guard database
  # Accept only the generator's single-line format. Never evaluate the settings.
  runtime=$(sed -n 's/^NCE_RUNTIME_PASSWORD=//p' "$d/settings")
  worker=$(sed -n 's/^NCE_JOB_PASSWORD=//p' "$d/settings")
  owner=$(<"$d/postgres_password")
  for password in "$runtime" "$worker" "$owner"; do
    if [[ ! $password =~ ^[0-9a-f]{64}$ ]]; then
      echo 'Expected three generated rehearsal passwords' >&2
      exit 1
    fi
  done
  if [[ $runtime == "$worker" || $owner == "$runtime" || $owner == "$worker" ]]; then
    echo 'Use distinct rehearsal passwords' >&2
    exit 1
  fi

  # Roles are cluster-wide. Check the other databases first, then guard nce
  # inside the same transaction as the role changes.
  guard=$(<deploy/database/empty.sql)
  [[ -n $guard ]] || exit 1
  for database in postgres template1; do
    rehearsal_sql -d "$database" --single-transaction \
      -c "SET LOCAL nce.expected_database = '$database'" -c "$guard" || exit 1
  done

  # Keep SQL and password input separate. psql reads the confirmations from
  # stdin without a TTY and sends SCRAM verifiers instead of plaintext DDL.
  sql=$(<deploy/database/roles.sql)
  [[ -n $sql ]] || exit 1
  printf '%s\n' "$runtime" "$runtime" "$worker" "$worker" |
    rehearsal_sql --single-transaction -c "SET LOCAL nce.expected_database = 'nce'" \
      -c "$guard" -c "$sql" \
      -c '\password nce_runtime' -c '\password nce_job_runner'
)
