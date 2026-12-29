<!-- deploy/database/checks.md covers the self-hosted PostgreSQL checks after migration. -->

# Inspect the migrated database

Keep the API stopped. Use the [private rehearsal](../README.md) shell from the
repository root with the same project and the clean release under test. Run
all three scripts as `postgres` on `nce` with `ON_ERROR_STOP=1`. Stop on any
nonzero exit, unexpected grant or unexplained plan.

```bash
set -euo pipefail
rehearsal_sql < backend/tests/prisma/runtimeRoleBoundary.probe.sql
rehearsal_sql < backend/tests/prisma/schemaGovernance.probe.sql
rehearsal_sql < deploy/database/selfHosted.probe.sql
```

- The runtime probe exercises the [access matrix](../../docs/supabase-data-api-runtime-boundary.md)
  in rolled-back transactions. It requires exactly three SET-only memberships
  for `nce_runtime`, all from `postgres`.
- The governance probe checks `citext`, structural integrity, valid indexes,
  leading indexes for public foreign keys and the partial navigation index.
- The self-hosted probe checks PostgreSQL 17, role flags, membership paths,
  explicit CONNECT grants, queue schema access, direct login privileges,
  object ownership, public table RLS and absence of `pg_graphql`. It prints
  two read-only plans.
  Inspect any changes to grants and policies against the access matrix.
  No provider dashboard, grants or pooler are required.

Review the anonymous readiness query for filtering active IELTS versions
and selecting the latest. Check the service role's queued notification scan
for retry eligibility and oldest-first ordering. On empty tables the
planner can prefer a scan or a small sort. Record which indexes it chooses.
These plans verify query shape and permissions only. Recheck with representative
synthetic volume before drawing performance conclusions or changing indexes.
Never record query results containing user data.
