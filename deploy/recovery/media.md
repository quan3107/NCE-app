<!-- deploy/recovery/media.md binds independent protected copies to the database point. -->
# Recover lesson assets and accepted objects

Use only approved private targets and synthetic data for rehearsal.
Keep workers stopped, email blocked and traffic closed. Freeze all media
and reference changes before database capture. Finish or reject uploads,
block cleanup, retain object versions and keep the freeze through verified
media capture. A database-only point cannot establish media recovery.
For online capture use immutable versions and the exact database snapshot
inventory from an isolated restore. Stop if any required version is missing.

## Pin the database point for each export

Do this twice in separate private Bash sessions. At capture time export
from an isolated restore of the exact approved database snapshot
`NCE_POINT`. At recovery time restore that same snapshot into a second
fresh target and compare its inventory with the encrypted media copy.
Check the full snapshot ID against the independent ledger each time.
Never export from current Compose rows. Start from the release root.

Use the [isolated database restore](restore.md) from the same reviewed
release. Start a new pinned PostgreSQL 17 container with `--network none`,
tmpfs data, only the read-only owner password mount and no published ports.
Restore with `bash deploy/recovery/restore.sh` and require the full
database comparison to pass before starting any application code.
The Compose rollback bridge is a separate procedure. Keep this target
exclusive and isolated even after the database check.
Independently confirm the full target container ID `NCE_TARGET_CONTAINER`
and its new system identifier `NCE_TARGET_CLUSTER` against the private
restore record. Set `NCE_SOURCE_CLUSTER` from the original backup ledger.
Retain those pins through all exports. Use a separate target helper which
checks the identity in the same read-only transaction as the inventory.

```bash
set -euo pipefail
umask 077
restored_media_rows() {
  local id=${NCE_TARGET_CONTAINER:?} target=${NCE_TARGET_CLUSTER:?}
  [[ $id =~ ^[0-9a-f]{64}$ && $target =~ ^[1-9][0-9]{15,19}$ ]] || return 1
  [[ ${NCE_SOURCE_CLUSTER:?} =~ ^[1-9][0-9]{15,19}$ ]] || return 1
  [[ $target != "$NCE_SOURCE_CLUSTER" ]] || return 1
  [[ $(docker --context default inspect -f '{{.HostConfig.NetworkMode}}' "$id") == none ]] || return 1
  {
    printf '%s\n' 'BEGIN READ ONLY;' \
      "SELECT system_identifier::text = :'target' AS verified FROM pg_control_system() \\gset" \
      '\if :verified'
    cat deploy/recovery/media.sql || return 1
    printf '%s\n' '\else' "DO \$\$ BEGIN RAISE EXCEPTION 'Wrong restore target'; END \$\$;" \
      '\endif' 'COMMIT;'
  } | docker --context default exec -i "$id" psql -XqAt -U postgres -d nce \
        -v ON_ERROR_STOP=1 -v target="$target" -f -
}
```

## Independent copy

1. On a trusted collector outside Oracle use new 0700 directories on
   protected storage, umask 077, no tracing and a **separate** Restic
   repository and escrowed key. Verify the repository ID independently.
   Keep the backup account and deletion authority unavailable to the app.
   Record the database snapshot ID, UTC cutoff, asset version, bucket,
   media snapshot ID, inventory digest and repository ID together in the
   independent ledger. Retain media at least as long as any dependent
   database point. Verify retrieval before allowing lifecycle deletion.
2. On the first pinned restore, before remapping or any other changes,
   run `restored_media_rows > "${stage:?}/files.json"`. Check this
   export against the file count and file records verified by the database
   restore. Keep the database point immutable and retire this disposable
   target after verifying the media copy. Include all
   accepted objects and tombstones, never pending uploads. Check the
   published lesson and exercise audio references against the complete
   protected tree. Copy **all** of `NCE_ASSET_ROOT/.` to `$stage/assets`,
   including hidden files. Reject symlinks and special files. Compare
   the sorted relative paths of all directories (including empty ones)
   and every file with its SHA-256 independently against the frozen
   source. Preserve empty regular files such as
   `.keep`. Require nonempty bytes for every referenced recording.
   Keep both inventories private.
3. For each accepted row validate the approved bucket, UUID, owner and
   exact `uploads/<owner>/<id>/<filename>` key before retrieval. Use an
   authorized read-only object client to fetch that exact version privately
   to `$stage/objects/<id>`. Use only a validated UUID as a filename.
   Require the recorded MIME type, length and SHA-256. Never infer accepted
   keys from a bucket listing. Stop on an unsupported legacy row, missing
   file, duplicate or inconsistent metadata. A verified zero-row export
   uses `[]` and an empty objects directory. The loss drill separately
   requires a published recording and at least one accepted object.
4. Set absolute private paths, export the independent Restic configuration
   and set `bucket` to the approved source name. Supply the media repository
   path, separate key file and independently approved repository ID as
   `MEDIA_REPOSITORY`, `MEDIA_PASSWORD_FILE` and `MEDIA_REPOSITORY_ID`.
   Run from the release root in a clean shell without other Restic overrides.
   The comparator checks all staged files, not the completeness of an
   external export. Keep the independent source checks above.

```bash
set -euo pipefail
umask 077
export RESTIC_REPOSITORY="${MEDIA_REPOSITORY:?}"
export RESTIC_PASSWORD_FILE="${MEDIA_PASSWORD_FILE:?}"
[[ ${MEDIA_REPOSITORY_ID:?} =~ ^[a-f0-9]{64}$ ]]
test "$(restic --no-cache cat config | jq -er .id)" = "$MEDIA_REPOSITORY_ID"
digest=$(node deploy/recovery/media.mjs "${stage:?}" "${bucket:?}")
[[ $digest =~ ^[a-f0-9]{64}$ ]]
media=$(cd "$stage" && restic backup --tag media --json . |
  jq -ser 'map(select(.message_type=="summary")) | select(length==1) | .[0].snapshot_id')
[[ $media =~ ^[a-f0-9]{64}$ ]]
```

## Isolated recovery

Use only an empty private target and new directories. Never remove
source objects to simulate loss. In a disposable working copy omit one
lesson file and one accepted object. Require the inventory check to fail
or its digest to differ. Restore independently using the full snapshot ID
and digest from the protected ledger.

Repeat the pinned database restore above using the recorded database
snapshot. Keep the second target exclusive through all readback checks.
Reselect the independent media repository using its three variables from
the media ledger and key store after finishing database recovery. Check
the full snapshot ID and use a new empty recovery directory.

```bash
set -euo pipefail
umask 077
export RESTIC_REPOSITORY="${MEDIA_REPOSITORY:?}"
export RESTIC_PASSWORD_FILE="${MEDIA_PASSWORD_FILE:?}"
[[ ${MEDIA_REPOSITORY_ID:?} =~ ^[a-f0-9]{64}$ ]]
test "$(restic --no-cache cat config | jq -er .id)" = "$MEDIA_REPOSITORY_ID"
[[ ${media:?} =~ ^[a-f0-9]{64}$ ]]
restic --no-cache restore "$media" --target "${recovered:?}" --verify
actual=$(node deploy/recovery/media.mjs "$recovered" "${bucket:?}")
test "$actual" = "${digest:?}"
restored_media_rows | cmp -s - "$recovered/files.json"
```

Compare the new cluster's original file inventory **before** remapping.
Mount the recovered assets read-only. Restore each object to the approved
private target with the exact original key, content type and create-only
writes. Verify an independent readback by size and SHA-256. Reject an
existing conflicting object. Never overwrite a mismatched target.

For the one-object synthetic exercise only, test a wrong basename here,
**before** remapping or signing. Use an empty private `scratch` directory.
The update and export must share a single psql session. A new connection
cannot see uncommitted rows. Roll back before testing the changed digest.

```bash
restored_media_rows | cmp -s - "$recovered/files.json"
mkdir "${scratch:?}/wrong-key"
cp -R "$recovered/assets" "$recovered/objects" "$scratch/wrong-key/"
{
  printf '%s\n' 'BEGIN;' \
    "SELECT system_identifier::text = :'target' AS verified FROM pg_control_system() \\gset" \
    '\if :verified' \
    "UPDATE public.files SET key=replace(key,'/station.ogg','/other.ogg')" \
    " WHERE key='uploads/'||owner_user_id||'/'||id||'/station.ogg';"
  cat deploy/recovery/media.sql
  printf '%s\n' '\else' "DO \$\$ BEGIN RAISE EXCEPTION 'Wrong restore target'; END \$\$;" \
    '\endif' 'ROLLBACK;'
} | docker --context default exec -i "$NCE_TARGET_CONTAINER" \
  psql -XqAt -U postgres -d nce -v ON_ERROR_STOP=1 -v target="$NCE_TARGET_CLUSTER" \
  -f - > "$scratch/wrong-key/files.json"
changed=$(node deploy/recovery/media.mjs "$scratch/wrong-key" "$bucket")
test "$changed" != "$digest"
restored_media_rows | cmp -s - "$recovered/files.json"
```

If the bucket changes, require explicit target approval and an offline
transaction. Lock `public.files`, require every source ID, owner, key,
bucket and checksum to match the authenticated inventory and update only
those IDs from the old bucket to the approved replacement. Check affected
counts including tombstones. Reconcile embedded submission metadata
(`files[].bucket`, object keys and speaking references) against canonical
IDs. Preserve file IDs and keys. Stop and roll back on any key change,
ambiguous mapping or missing reference. Review the exact row changes
before committing. Set the API's storage account, jurisdiction, bucket
and credentials to the verified destination. Export the updated rows into
a separate copy of the readback tree. Require the same digest with the
new approved bucket. The comparator validates the bucket separately and
excludes only its name from the digest. Never edit the backup.

With independently read back objects and assets in a new private directory
and the same pinned target, run the following before issuing URLs.

```bash
restored_media_rows > "${readback:?}/files.json"
actual=$(node deploy/recovery/media.mjs "$readback" "${replacement_bucket:?}")
test "$actual" = "$digest"
```

For attachments and speaking, compare references locally even when the
database container changes. Before remapping, record the restored
submission ID, file position or speaking part, `files[].id` or
`recordings[].fileId` and its unique active inventory row. Require the
original database row comparison to have passed. Repeat from the same
pinned target after remapping. Compare sorted tuples for exact equality
of reference count, submission, slot, file UUID, owner, key, MIME, size
and checksum. Verify embedded bucket fields separately against each
approved bucket. Require every reference to resolve, and compare each
authorized download to the recovered `objects/<id>` by SHA-256 and
length. Stop on missing, ambiguous or changed references. The separate
[API replacement check](../storage/continuity.md) requires the same
database container and bucket and cannot validate this transition.

Before reopening, use fresh synthetic sessions on a fenced test copy.
[Verify protected lesson playback](../database/fixtures.md#check-protected-playback).
Request `GET /api/v1/files/{id}/content` as the enrolled student for the
published listening recording. Require a successful signed GET, exact
bytes, correct MIME and successful audio decoding. Require 403 for the
unenrolled peer and 401 for anonymous metadata requests on both routes.
Require peer denial on any submitted recordings or attachments. Discard
test sessions, keep credentials quarantined and observe the signed-link
expiry gate. Account for reads, writes, storage and retention before
approving any provider check.

## Prepare the offline source before capture

Use a fresh [synthetic class](../database/fixtures.md#verify-the-coursework)
on the isolated disposable source only. Run the coursework checks first.
Use `@example.invalid` logins. Stop the API and workers. Confirm the pinned
cluster, one teacher, zero files and exactly one unpublished **Station
announcement** with one section `station` and null `audioFileId`. Never
use this direct fixture setup on a hosted database.

1. Generate a fresh file UUID. Use the class teacher UUID as owner and
   `offline-rehearsal` as the synthetic bucket. In an empty private local
   directory create the bucket and key `uploads/<owner>/<id>/station.ogg`.
   Copy the verified `dialogue.ogg` there as independent test bytes.
   Verify this copy against the [published hash](../../backend/src/prisma/seeds/assets/README.md).
   This stand-in tests byte recovery only. It does not narrate the question.
2. Over the local PostgreSQL socket in one transaction, lock the draft,
   recheck the conditions above and insert a single `public.files` row
   with that `id`, `owner_user_id`, bucket, key, `audio/ogg`, byte size,
   lowercase SHA-256 checksum and current creation and update timestamps.
   Update only that draft using
   `jsonb_set(assignment_config,'{sections,0,audioFileId}',to_jsonb(:'file_id'::text))`
   and set `published_at` and `"updatedAt"` to `now()`. Require exactly
   one insert and one update. Verify the joined teacher, file, section
   and publication, otherwise roll back.
3. Commit, freeze and capture both the database and media. For step 3
   of the independent copy read the local bucket by its exact key.
   Never contact R2. The restored test uses loopback only. Require the
   student course assignment list to return that published section,
   its audio ID to match the manifest and neither learner to own it.
   [Live upload and classroom checks](../database/listening.md) remain open.

## Offline playback test

Use only the disposable synthetic class in a separate isolated test
database with a published listening assignment and one accepted audio
object. Keep all external networking disabled. Do not use live R2
settings. The [Vitest fixture](../../backend/tests/modules/files/restoredPlayback.test.ts)
replaces the storage configuration only within the test process. The SDK
signs against the test's ephemeral HTTP listener on 127.0.0.1. It serves
only the exact authorized URL. The test rejects other origins and disables
redirects before fetching. The in-memory bucket starts empty. Require 404
on the authorized GET, then copy the recovered bytes to the destination
using the independently verified bucket and original key from the manifest.
Repeat the GET and compare SHA-256 and bytes against the recovered object.

Run the test in a **separate unprivileged client** sharing only the
restored target's isolated network. Keep the server free of test code.
Use the same pinned PostgreSQL 17 image with its entrypoint overridden.
Confirm the target is still offline and size the private tmpfs mounts for
the test bundle. Never share a volume or copy the owner file. Save the
client ID privately for cleanup even on failure.

```bash
test "$(docker --context default inspect -f '{{.HostConfig.NetworkMode}}' "$NCE_TARGET_CONTAINER")" = none
image=$(docker --context default inspect -f '{{.Image}}' "${NCE_TARGET_CONTAINER:?}")
[[ $image =~ ^sha256:[a-f0-9]{64}$ ]]
client=$(docker --context default run -d --pull never \
  --network "container:$NCE_TARGET_CONTAINER" --read-only \
  --user 65534:65534 --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /lab:rw,exec,uid=65534,gid=65534,mode=0700,size=1024m \
  --tmpfs /media:rw,noexec,uid=65534,gid=65534,mode=0700,size=64m \
  --tmpfs /tmp:rw,noexec,mode=1777,size=128m \
  --tmpfs /var/lib/postgresql/data:rw,noexec,size=1m \
  --entrypoint /bin/sleep "$image" 3600)
[[ $client =~ ^[0-9a-f]{64}$ ]]
test "$(docker --context default inspect -f '{{.HostConfig.NetworkMode}} {{len .Mounts}} {{.Config.User}}' "$client")" = "container:$NCE_TARGET_CONTAINER 0 65534:65534"
docker --context default exec "$client" sh -ec '
  test "$(id -u)" = 65534
  test ! -e /run/owner
  test ! -e /var/run/postgresql/.s.PGSQL.5432
'
```

Prepare a clean backend test bundle with matching architecture and libc,
locked dependencies, generated Prisma client, source, tests and configuration.
Exclude environment files, caches, keys, logs and other local data.
Include Node 24 at `bin/node` and the comparator at `deploy/recovery/media.mjs`.
From the verified bundle root copy only these private test inputs with
`tar -cf - bin/node deploy/recovery/media.mjs node_modules src tests package.json tsconfig.json prisma.config.ts vitest.config.ts | docker --context default exec -i -w /lab "$client" tar --no-same-owner -xf -`.
Stream the prepared media and login inputs the same way into `/media` in
the client. Set read-only file permissions after copying. Keep the SQL
helper in the operator shell. No host mounts, published ports or providers.

1. Require the wrong-key check and rollback above to have passed, then
   verify the approved replacement bucket is `restored-offline` with the
   original key unchanged.
2. Inside the offline test environment place a read-only copy of
   `assets/`, `objects/` and the target `files.json` in `/media`. Run
   `restored_media_rows` again, compare its output to this JSON, and require the
   original digest inside the client from `/lab` with
   `bin/node deploy/recovery/media.mjs /media restored-offline`.
   Stop before requesting any URL on mismatch. Keep writers excluded.
3. Supply `/media/course` with the listening course UUID and a private
   `/media/logins.json` containing only `student` and `peer` from the
   [synthetic fixture](../database/fixtures.md). Use disposable credentials
   and no external identities. Point the test runtime and job URLs at
   their restricted roles on the same isolated PostgreSQL loopback.
   Put the fresh disposable hex passwords for `nce_runtime` and
   `nce_job_runner`, one per line in that order, in a private 0600 file
   at `/lab/runtime` owned by client UID 65534. Keep tracing disabled.
   Supply no owner credentials to the test. Discard private copies after the drill.
4. From the operator shell run the following. Require an executed
   passing test, not a skip. Keep diagnostics private.

```bash
docker --context default exec -w /lab "$client" sh -ec '
  export PATH="/lab/bin:$PATH" HOME=/tmp NODE_ENV=test
  export NCE_PLAYBACK_DRILL=true NCE_WORKERS_PAUSED=true NCE_ASSET_ROOT=/media/assets
  export DATABASE_URL="postgresql://nce_runtime:$(head -1 runtime)@127.0.0.1:5432/nce"
  export JOB_DATABASE_URL="postgresql://nce_job_runner:$(tail -1 runtime)@127.0.0.1:5432/nce"
  exec node_modules/.bin/vitest run tests/modules/files/restoredPlayback.test.ts
'
```

Require HTTP 401 when the signed lesson stream lacks its token. After
testing, confirm the saved client ID, remove only that disposable client
with `docker --context default rm -fv "$client"`, discard private staging
copies and retire the disposable target. Do this on failure too.

## Local results

Run `node --test deploy/recovery/media.test.mjs` for loss, corruption,
symlink and bucket controls. On 2026-12-31 the offline drill restored a
missing dictation asset and listening object from a separate encrypted
Restic archive. Both recovered Ogg files decoded with FFmpeg. Against
restored PostgreSQL a wrong basename changed the digest before signing.
After switching to the approved replacement bucket with the original key,
the local store returned 404 before insertion and matching bytes afterward.
The API returned matching bytes through the signed
lesson route and an SDK-signed loopback object URL. The local endpoint
served only the expected URL. The separate client ran as UID 65534
without the owner file or database socket. Removing the stream token
returned 401. Peer and anonymous checks passed. This
does not verify provider signatures, browser playback, physical backup
separation or a live bucket migration.
