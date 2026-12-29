<!-- deploy/database/roles.md describes the one-time PostgreSQL role setup. -->

# Create the database roles

Use only a **fresh dedicated cluster** for the private [Compose rehearsal](../README.md).
PostgreSQL roles apply across the cluster. Follow the preparation and PostgreSQL
startup steps there, keeping the same Bash session, project, private directory
and original generated files. Confirm the project and volume belong to this
empty rehearsal. Keep the API stopped. Never use a shared server or existing
installation. Run from the repository root with tracing off.

```bash
set +x
set -euo pipefail
source deploy/database/create-roles.sh
create_rehearsal_roles
```

The helper uses the documented noninteractive `rehearsal_sql` connection as
`postgres`. It checks `postgres` and `template1` before the transaction on
`nce`, since role creation affects the whole cluster. Keep other clients
disconnected. The checks cannot protect against concurrent changes or prove
the volume's origin. The four password prompts consume the two distinct
generated passwords from the pipe. Do not type responses, put passwords in
arguments or enable SQL logging. The role DDL and password changes share one
transaction. Stop on any error. Do not retry after success, change the saved
credentials, or drop existing roles to bypass a collision.

Before migrations, confirm both logins have explicit CONNECT grants. Expect
one membership row, service_role to nce_runtime from postgres with flags
`f|t|f` in the order below. The worker must have none. Prisma creates the
two request roles later.

```bash
rehearsal_sql -c "SELECT datacl FROM pg_database WHERE datname = current_database()"
rehearsal_sql -c "SELECT roleid::regrole, member::regrole, grantor::regrole,
  admin_option, set_option, inherit_option FROM pg_auth_members
  WHERE member IN ('nce_runtime'::regrole, 'nce_job_runner'::regrole)"
```
