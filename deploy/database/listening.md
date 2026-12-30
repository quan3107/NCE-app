<!-- deploy/database/listening.md — verify a single authorized rehearsal recording through the application. -->

# Attach the station recording

**Live verification remains open.** Wait for the [synthetic class](https://github.com/quan3107/NCE-app/issues/194),
approved DEP-08 private storage, rehearsal access controls and explicit upload
approval. Verify the selected release, origin, approved private rehearsal bucket
and course before writes. Never use credentials, URLs or objects from the
[earlier storage report](../../docs/r2-storage-verification.md).

Use the existing authenticated application client on the approved frontend
origin. Requests below use the `/api/v1` prefix. Never put bearer tokens,
cookies, signed URLs, upload tokens or raw network captures in the evidence.

1. As the practice teacher, open **Practice listening** and locate the
   **Station announcement** draft. Use
   `GET /courses/{courseId}/assignments/{assignmentId}`. Require the correct
   course, type `listening`, no publication date and only the `station` section
   with a null `audioFileId`. Stop on any mismatch, existing attachment or
   concurrent change. Keep the original draft privately.
2. Use one authorized synthetic speech recording of the section transcript.
   Verify usage rights and keep the original private.
   Check that the file plays locally, matches the transcript, has an allowed
   format and fits the teacher upload policy. Compute its size in bytes and
   lowercase SHA-256 hex digest. No personal recordings.
3. As that teacher, `POST /files/sign` with `fileName`, `mime`, `size` and
   `checksum`. Verify the returned bucket and private upload destination
   against the approved account, jurisdiction and bucket. Never follow a
   redirect when uploading.
   PUT the same bytes to the returned upload URL with the supplied Content-Type
   and **no** application credentials. Require a successful upload. Immediately
   `POST /files/complete` as the same teacher with the returned `bucket`,
   `objectKey` and `uploadToken` plus the original `mime`, `size` and `checksum`.
   Require HTTP 201. Use the completed file's `id` only.
4. Re-read the draft. With exclusive editing access, PATCH the same assignment
   path with only `assignmentConfig`. Send the entire teacher configuration
   with just `sections[0].audioFileId` replaced by that UUID. Re-read and check
   the file ID, original question, answer, transcript and unpublished state.
   Verify teacher playback via `GET /files/{id}/content`. Confirm the student
   cannot obtain the file while it is still a draft.
5. Publish via a second PATCH with only `publishedAt` set to the current UTC
   ISO timestamp. Reload as the enrolled practice student. The recording
   must remain attached and the transcript and answers must be absent.
   Play through the student interface. Require audible speech matching the
   authorized recording, advancing playback time and a successful replay
   after reload. Compare the downloaded bytes with the original digest.
   Verify the peer enrolled only in writing gets HTTP 403 on a fresh
   `GET /files/{id}/content` request. Never share the signed link with the peer.

Stop on any failure. Keep access gated, record the last successful operation
and reconcile existing uploads and attachments before retrying. Do not delete
bucket objects or create a duplicate assignment. Record the revision, target
alias, synthetic roles, byte count, digest comparison, response statuses,
playback result and storage usage without secrets or account identifiers.

## Offline checks

From `backend` run the assignment and file tests with fake storage.

```bash
NODE_ENV=test node_modules/.bin/vitest run tests/modules/assignments/assignments.service.test.ts \
  tests/modules/assignments/assignments.student-content.test.ts tests/modules/files/files.service.test.ts
```

These checks cover the application contracts. Real bucket privacy, CORS,
signed requests, persistence and browser playback still need hosted evidence.
