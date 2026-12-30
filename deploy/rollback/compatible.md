<!-- deploy/rollback/compatible.md verifies a compatible recovery without rewinding PostgreSQL. -->
# Revert a compatible release

Use a private rehearsal with synthetic data. Keep both hosts closed to
normal traffic, mail blocked and the release lock held. Preserve the failed
attempt. Confirm the edge from an independent denied address. Stop the API,
drain jobs and verify no writers before each change. Require the reviewed
[paused Compose activation](https://github.com/quan3107/NCE-app/issues/256)
and [retained release pair](https://github.com/quan3107/NCE-app/issues/264).
Stop if either prerequisite is missing. Never run the normal upgrade
controller backwards or mark a pending release successful.

## Decide whether the previous pair is safe

1. Compare the actual migration ledger, both schema diffs and any partial
   DDL with the approved plan. Review column meanings, constraints, grants,
   queued job formats, assets and the frontend API contract. Require explicit
   approval that the old API, worker and frontend can read **and write** the
   current schema. Verify on a private clone first. Added indexes can be
   compatible. Passing health alone cannot establish compatibility.
2. If uncertain, hold maintenance and use isolated incompatible recovery.
   If writes resumed, freeze again, preserve a new independent backup and
   reconcile all later commits before any restore. Never use an older
   snapshot as the expected final state in that case.
3. Reverify the retained inventory against the independent release record.
   Verify deployment eligibility and archive provenance before extraction.
   Restore the exact previously verified [Pages build](../pages/README.md)
   in a fresh private directory. Pin the original manifest bytes even for
   older builds sorted under a different locale. Never rebuild from current
   sources. Verify the API and owner image identities and labels separately
   from the frontend revision.

## Repeat locally

Use the [private Compose setup](../README.md) with the release overlay only.
Use a fully migrated PostgreSQL 17 stack with [synthetic coursework](../database/fixtures.md)
including the published practice lessons and their exercise recordings.
Require a submitted assignment with a final grade. Start an assigned
practice lesson as the synthetic student and submit a scored exercise.
Confirm its progress, response and score before taking the baseline. Add
a published listening assignment with a section's `audioFileId` pointing to an
active file. Use synthetic metadata offline. Check [actual playback](../database/listening.md)
only during an approved hosted rehearsal. Save the approved cluster ID,
project, volume and previous API image ID independently. Retain the checked
frontend archive, manifest and pinned images. Run Bash from the reviewed
release root in a clean environment. Use the original private settings and
an exclusive 0700 attempt directory as `record`. Keep all evidence private.
Set `revision` to the verified prior backend Git SHA and `previous_api_id` to
the local image ID matching its approved digest and revision label. Keep the
independently recorded `database_id` throughout. Load the activation helpers,
replacing the hosted overlays for this lab only.

```bash
set -euo pipefail
shopt -s inherit_errexit
source deploy/release/compose.sh
source deploy/database/jobs.sh
rehearsal_docker() {
  env -i HOME="$HOME" PATH="$PATH" NCE_RELEASE_IMAGE="${NCE_RELEASE_IMAGE:?}" \
    NCE_WORKERS_PAUSED="${NCE_WORKERS_PAUSED:?}" \
    /bin/bash -c 'source deploy/release/compose.sh; rehearsal_docker "$@"' nce-lab "$@"
}
rehearsal_compose() {
  rehearsal_docker compose --env-file "$d/settings" -p "$project" \
    -f deploy/compose.yaml -f deploy/release/compose.yaml "$@"
}
export NCE_RELEASE_IMAGE="${previous_api_id:?}" NCE_WORKERS_PAUSED=true
test "$(rehearsal_docker context inspect default --format '{{.Endpoints.docker.Host}}')" = unix:///var/run/docker.sock
api_image=$(image_id "$NCE_RELEASE_IMAGE")
[[ $api_image == "$previous_api_id" ]]
no_writers
capture_rows() (
  local tmp
  tmp=$(mktemp "$record/capture.XXXXXXXX") || exit 1
  trap 'rm -f -- "$tmp"' EXIT
  rehearsal_sql < deploy/rollback/evidence.sql >| "$tmp" || exit 1
  test -s "$tmp" || exit 1
  ln -T -- "$tmp" "$record/$1"
)
capture_rows frozen
```

Capture frozen evidence after the original drain, **before** applying the
candidate change. Use a private filesystem supporting hard links. An SQL
failure must leave no named snapshot and a repeated capture must fail
without replacing the original. Never use a temporary file as evidence.
Bind it to the release attempt and post-drain backup. For the disposable
exercise add an approved non-unique index, simulate failed readiness and
leave the index in place. Never change the database back for this path.
Use an empty directory for `restored_build` and the trusted saved `manifest`.
Set `manifest_digest` to the independent `sha256:` value from the retained
Pages release record. Never derive this value from the candidate manifest.
After verifying the archive checksum and safe contents, extract the previous
static build into that directory on the disposable machine. Do not extract
into an existing site or run scripts from the archive.

```bash
no_writers
probes
capture_rows before_restart
cmp -s "$record/frozen" "$record/before_restart"
bash deploy/rollback/verify-build.sh "$restored_build" "$manifest" "$manifest_digest"
start_api
check_api >/dev/null
capture_rows paused
cmp -s "$record/frozen" "$record/paused"
```

The [snapshot](evidence.sql) includes every ID and complete row digest for
assignments, submissions, grades, files, lessons, course links, exercises,
attempts and lesson progress, including media references and deleted rows.
Any difference,
missing fixture, command failure or uncertainty blocks progress. Stop any
started API, keep maintenance and investigate. Changing a grade without
changing the count must fail comparison. On a disposable copy change only
a submitted exercise score and require a changed attempt digest. Restore
the score and require a byte-identical snapshot. Then clear only one
listening section's `audioFileId`, leaving the file intact. Require a changed
assignment digest or refusal if it was the last live audio reference.
With both practice lessons present, remove only the dialogue exercise's
`content.audioKey` and verify that the exercise digest changes. Restore it,
then remove only the corresponding entry in the lesson's `media_json.audio`.
Require a changed lesson digest. Restore both and require an exact match.
Run `node --test deploy/rollback/verify-build.test.mjs` to check legacy
ordering. [Build verification](verify-build.sh) verifies the pinned hash
before sorting both inventories by complete checksum line. Duplicate entries,
changed or extra files and symlinks must fail. Check actual protected bytes and
authorized playback separately.

In a hosted rehearsal switch the stable Pages deployment under the gate.
Require the previous manifest, fresh and cached clients, HTTPS session and
coursework smoke from the approved address, then one verified runner before
reopening. Record the active pair and outcome under the lock. Archive pending
state only after independent verification. Local checks prove neither provider
rollback nor authority to reopen.
