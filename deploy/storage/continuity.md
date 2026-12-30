<!-- deploy/storage/continuity.md checks file references and bytes around an approved API replacement. -->
# Check storage after API replacement

Run `node --test deploy/storage/continuity.test.mjs` from the release root
for a simulated comparison. Leave #227 open for real replacement evidence.

## Preconditions

Use an approved disposable rehearsal and synthetic data only. Require
verified backups, deployment gates, release, database identity and volume,
private bucket and read-only audio mount. Use the full storage-enabled
`hosted_compose` function from #223 throughout. Retain the same project,
images, settings, JWT keys, credentials and mounts. Quiesce writes, drain
jobs and finish active uploads. Do not migrate, rebuild or reboot.

Use the file submission, three speaking parts and published listening
section from #225 and #226 plus the two [protected exercises](../database/fixtures.md#check-protected-playback).
Prepare independent empty directories named `before` and `after` inside
a new private temporary directory outside Git. Set the Bash variables
`before` and `after` to their absolute paths. Use umask 077, trusted paths
and no tracing. Keep all identifiers and bytes private.

## Collect each snapshot independently

1. Record full 64-digit lowercase container IDs from
   `hosted_compose ps -q api` and `hosted_compose ps -q postgres` as
   `api` and `postgres` in that directory's `snapshot.json`. Verify
   database identity and volume separately.
2. Read the current submission and listening references from `files[].id`,
   `recordings[].fileId` by part and the section's `audioFileId`.
   In a read-only session verify five distinct active `public.files`
   rows with expected owners and checksums matching the original files.
3. Set `files` in the manifest to an object with keys `attachment`,
   `part1`, `part2`, `part3` and `listening`. Each value is an object
   with `referenceId` from the application and the matching row's `id`,
   `owner_user_id` as `ownerId`, `bucket`, `key` as `objectKey`, `mime`,
   integer `size` and `checksum`. Never store signed URLs or credentials.
4. Reauthenticate as the authorized student, acquire fresh signed GETs
   and save the downloaded bytes as `<slot>.bin` using those five keys.
   Require HTTP 200 and no caching. Verify teacher access to submissions
   and continued peer denial.
5. Verify the running API mount is read-only. As the API user read
   `$NCE_ASSET_ROOT/nce/rehearsal/dialogue.ogg` and its sibling
   `dictation.ogg`. Save the bytes as `dialogue-mounted.ogg` and
   `dictation-mounted.ogg` with binary-safe non-TTY reads. Save separate
   full signed HTTP responses as `dialogue-played.ogg` and
   `dictation-played.ogg`. Verify range responses, playback, anonymous
   and peer denial. Check application health and worker operation.

## Replace only the API

After confirming the baseline, require explicit approval for one API
recreation. Expect a brief interruption. From the same private Bash session
with the known current API image already available locally run

```bash
set -euo pipefail
hosted_compose config --quiet
hosted_compose up -d --no-deps --force-recreate --no-build --pull never --wait api
```

Repeat collection into `after` without copying prior evidence. From the
same release run the comparison with the independently approved bucket.

```bash
node deploy/storage/continuity.mjs "${APPROVED_BUCKET:?}" "${before:?}" "${after:?}"
```

The comparator checks container IDs, file references, metadata, byte counts,
SHA-256 and canonical Ogg bytes. The operator must verify evidence sources,
volume identity and access controls. On failure keep access restricted,
preserve evidence privately and use approved recovery procedures. Never
delete the database volume or overwrite missing objects to pass a check.
After success remove temporary snapshots according to the retention policy.
Record only revision, UTC time, synthetic labels and outcomes.
