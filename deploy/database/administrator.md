<!-- deploy/database/administrator.md — authorize the first private installation login. -->

# Create the first administrator

Use this once after [reference initialization](reference.md), before starting
the API or creating any other account. Keep the same private Bash session,
approved release, immutable owner image and isolated PostgreSQL container.
Rehearsal uses a controlled synthetic mailbox. A future production installation
requires separate owner approval, a new cluster, its own mailbox and new secrets.
This job does not grant that approval. Never use it to repair or upgrade a site.

1. Have the owner verify the host, project, volume, environment and database
   against the installation record. Compare the following result with the
   PostgreSQL cluster identifier recorded at provisioning. Physical clones
   share that identifier. Never authorize a clone as a new installation.
   Stop on any mismatch or missing approval.

   ```bash
   rehearsal_sql -c 'SELECT current_database(), system_identifier FROM pg_control_system()'
   ```

2. Have the owner supply a private, mode 0600 JSON file at
   `$d/first-admin.json` outside Git. Use exactly five string fields.
   Set `environment` to `rehearsal` (or separately approved `production`),
   `cluster` to the approved decimal identifier and `email` to the lowercase
   login. Generate `password` in a password manager as 24 fresh random bytes
   encoded in 48 lowercase hex characters. This format excludes the three
   64-character database passwords. Never truncate or derive a password
   from an existing secret.
   Set `approval` to `create-first-admin:<environment>:<cluster>:nce:<email>`
   using the approved values. This is an operator confirmation. Access to
   the private host and owner credentials enforces authorization.

3. Run from the repository root. The job supports only the private loopback
   endpoint in the verified database container's network namespace.

```bash
set +x
set -euo pipefail
test "$(git rev-parse HEAD)" = "$revision"
test "$(private_database_id)" = "$database_id"
[[ $owner_image =~ ^sha256:[0-9a-f]{64}$ ]]
test "$(stat -c %a "$d/first-admin.json")" = 600
# Verify both API secrets retain the required format, disjoint from
# account passwords. Never forward these values to the owner process.
(
  for key in NCE_RUNTIME_PASSWORD NCE_JOB_PASSWORD; do
    value=$(sed -n "s/^$key=//p" "$d/settings")
    [[ $value =~ ^[a-f0-9]{64}$ ]] || exit 1
  done
)
{ sed -n '1p' "$d/postgres_password"; sed -n '1,$p' "$d/first-admin.json"; } |
  rehearsal_docker run --pull=never --rm -i --read-only --tmpfs /tmp \
    --network "container:$database_id" "$owner_image" sh -ec '
      read -r password
      case "$password" in ""|*[!0-9a-f]*) exit 1 ;; esac
      test "${#password}" = 64
      export DIRECT_URL="postgresql://postgres:$password@127.0.0.1:5432/nce"
      exec npm run --silent bootstrap:admin
    '
rehearsal_sql -c "SELECT current_setting('nce.bootstrap'), count(*) FROM users
  WHERE role = 'admin' AND status = 'active' AND \"deletedAt\" IS NULL"
```

Require exit zero, the approved environment and exactly one active administrator.
Keep only the password manager copy of the credential. Remove the private input
after verification. Record revision, environment, approval reference and result
without identity or secrets. Keep database logs private. If interrupted, inspect
the committed state before doing anything else. Never clear the database marker
or delete users to retry. The job refuses any existing user or marker.
The marker is a database setting. Preserve it during recovery and confirm it
after restores, especially when restoring a logical dump into a new database.

On a disposable test installation, first supply an incorrect cluster with its
own matching confirmation and verify zero users. Substitute each synthetic
database credential privately as the account password in turn and verify
failure with zero users. Restore the fresh login. Race two approved invocations
on the empty target. Require exactly one success, then a failed replay and
unchanged account. Verify password login and keep public registration limited
to students and teachers.
