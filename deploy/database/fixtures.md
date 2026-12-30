<!-- deploy/database/fixtures.md — populate a gated disposable rehearsal only. -->

# Create a synthetic class

Use a new private rehearsal with the [first administrator](administrator.md)
as its only account. Keep the API and worker stopped. Never target a customer
installation or reuse these inputs outside this rehearsal. Do not run demo
seeds. Use the same release, private Bash session, settings, project, image ID
and database ID as the [migration](migrate.md). Install jq on the operator host.

1. Before any hosted writes verify DEP-09 sender and outbound IP restrictions.
   Require the [recipient checks](../environments.md#before-creating-rehearsal-accounts)
   and confirm the protected target is an approved private rehearsal bucket.
   For the offline exercise only, use synthetic settings and the isolated
   bridge. No delivery, bucket access or hosted acceptance is implied.
2. Set `R2_ACCOUNT_ID`, `R2_JURISDICTION` (normally `default`), `R2_BUCKET` and
   `NCE_REHEARSAL_RECIPIENTS` in the saved private settings. The private Compose
   exercise needs only storage identifiers. Keep provider keys out of this job.
   Verify the rendered target privately. Do not change the settings or release
   between inspection, initialization and API startup.
3. Have the owner supply the independent rehearsal allowlist at
   `$d/class-approval.json`. Use one JSON object with exactly these string
   fields. Never generate this approval from the environment being tested.

   - `operation` must be `create-synthetic-class` and `environment` must be
     `rehearsal`.
   - `cluster` is the recorded PostgreSQL cluster identifier for this private
     project and its `nce` database. Verify host and volume too. A physical
     clone shares this identifier.
   - `account`, `jurisdiction` and `bucket` name the approved private R2 target.
   - `recipients` is the exact approved comma-separated list of controlled
     lowercase test mailboxes, in the same order as the runtime settings.

4. Put one JSON object in `$d/class-logins.json`. Its three fields are
   `teacher`, `student` and `peer`. Each value is an object with just
   `email` and `password`. Use three distinct synthetic addresses on the list
   and three new, unique 24-byte random passwords encoded as lowercase hex.
   Store them in the password manager. Both files must be private, mode 0600,
   outside Git. Do not use demo credentials or real identities.
5. Execute once from the release root.

```bash
set +x
set -euo pipefail
source deploy/database/fixtures.sh
create_rehearsal_class
rehearsal_sql -c "SELECT role, status, count(*) FROM users GROUP BY role, status ORDER BY role"
```

Require one active administrator, one active teacher and two active students.
Check the effective recipient restriction again on startup. Keep the roster
private. Remove the transient login file once verified. On any failure keep
the application closed and inspect the committed state privately. Never
reset a populated database to rerun this job. Record only release, environment,
counts and verdicts.

## Negative checks on a separate disposable installation

Before success, vary the approved cluster, bucket, mail list and account
passwords individually. Require nonzero exit and only the original administrator
after every failure. Test a collision on the last login and confirm the earlier
inserts rolled back. Restore approved synthetic inputs, run once successfully,
then verify a second call fails with unchanged counts.

## Verify the coursework

Immediately after the job, before starting the API, run the read-only probe
from the repository root in the same shell. Require exit zero.

```bash
rehearsal_sql -f - < deploy/database/coursework.sql
```

The teacher owns **Practice writing** and **Practice listening**. Both students
have a historical submission and a grade for **Describe a journey**. Only
`student` joins listening. Keep the peer outside it for access checks. Leave
**Station announcement** unpublished with no audio attachment until the
[private recording check](https://github.com/quan3107/NCE-app/issues/196).

On a separate disposable installation, test rollback by making the last
assignment insert fail with a temporary database constraint before the job.
Require zero fixture users, enrollments, courses, assignments, submissions and
grades after failure. Remove only the test constraint before the positive run.
