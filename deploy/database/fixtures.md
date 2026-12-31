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

## Prepare both practice recordings before the job

The [original synthetic exercises](../../backend/src/prisma/seeds/assets/README.md)
use two short Ogg files. In the same shell, from the approved release root,
prepare the private mount **before** calling `create_rehearsal_class`. Use an
empty rehearsal destination, the same UID and permissions as the private API
and a trusted, non-symlinked audio root. Do not enable the demo seed.

```bash
(
  set -euo pipefail
  set -C
  umask 077
  mkdir -p "$d/audio/nce"
  test ! -L "$d/audio/nce"
  mkdir "$d/audio/nce/rehearsal"
  for name in dialogue dictation; do
    grep -v '^#' "backend/src/prisma/seeds/assets/$name.ogg.base64" |
      base64 --decode > "$d/audio/nce/rehearsal/$name.ogg"
  done
)
```

Do not overwrite existing files. On a retry, verify both checksums against
the provenance record and keep the same mount. The job reads this directory
read-only and checks both hashes before committing. Missing or different bytes
must abort the whole class transaction. Keep the files for API startup,
container replacement and backups. The protected files are separate from R2.

## Run once from the release root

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

## Check protected playback

Use the running private API after the class and coursework checks. During
recovery observe automatic startup. Keep ports closed throughout. Get
the **Practice listening** course ID privately in the rehearsal shell.

```bash
course=$(rehearsal_sql -c "SELECT DISTINCT course_id FROM assignments WHERE type='listening'")
[[ $course =~ ^[0-9a-f-]{36}$ ]] || exit 1
```

Run the requests with Node's `fetch` inside
`rehearsal_compose exec -T api node --input-type=module -e`. Pass the
course ID as the first argument after the script. Use only the container's
`http://127.0.0.1:4000` origin with redirects disabled. Supply the two
approved synthetic logins from private storage over stdin, never in the
script, command arguments or logs. Keep credentials available privately
until the last checkpoint. No frontend or public route is required.

For each of `student` and `peer`, POST its JSON `{email, password}` to
`/api/v1/auth/login` with `Content-Type: application/json`. Require 200
and keep each `accessToken` in memory. Set `Authorization: Bearer <accessToken>`
on that account's authenticated requests. As `student`, fetch
`GET /api/v1/courses/{courseId}/nce-path` and verify both published lessons.
For each assigned exercise:

1. Use the authenticated
   `GET /api/v1/courses/{courseId}/nce-assets/content?key={encodedAudioKey}`
   request for the assigned key. Expect HTTP 200 with a JSON object
   containing `url`, `mime` and `size`. Require `mime` to be `audio/ogg`.
   The keys under `nce/rehearsal/` end in `dialogue.ogg` and `dictation.ogg`.
2. Append the returned relative `url` to the same loopback origin. Fetch
   it without the bearer header while the signature is fresh. Expect HTTP 200,
   `Content-Type: audio/ogg` and the original SHA-256. Request
   `Range: bytes=0-31` and verify HTTP 206 and
   the matching first 32 bytes. Decode the Ogg streams and confirm both play.
3. Repeat the location request as `peer` and anonymously. Expect 403 and
   401 respectively. Also remove the `token` parameter from the audio URL
   and require 401. Never share signed URLs, tokens or raw request logs.

Record only the release, environment, status codes, digest comparisons and
playback results. Browser behavior through the hosted gate remains a separate
DEP-07 and DEP-08 check.
