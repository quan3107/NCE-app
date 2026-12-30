<!-- deploy/storage/media.md connects the local media regressions to the gated classroom rehearsal. -->
# Verify rehearsal recordings

Use synthetic material only. Keep #226 and the [listening attachment
gate](https://github.com/quan3107/NCE-app/issues/196) open until real
private storage, authorized playback and submission have been checked.

## Offline checks

With the locked dependencies and Playwright Chromium installed, run from
the repository root in Bash.

```bash
set -euo pipefail
node --test frontend/e2e/rehearsal-playback.mjs
(
  cd frontend
  npm run test:components -- tests/speakingConcurrentUploads.component.test.tsx \
    tests/listeningAudioValidation.component.test.tsx \
    tests/listeningPartialUpload.component.test.tsx tests/listeningSaveLock.component.test.tsx
  node_modules/.bin/tsx --test --import ./tests/setup-node.ts tests/studentIeltsAttempt.*.test.ts
)
(
  cd backend
  NODE_ENV=test npm run prisma:generate
  NODE_ENV=test node_modules/.bin/vitest run tests/app.cache.test.ts \
    tests/modules/nce-attempts/nce-attempts.controller.test.ts \
    tests/modules/submissions/submissions.recording-metadata.test.ts \
    tests/modules/submissions/submissions.speaking.test.ts \
    tests/modules/submissions/submissions.side-effects.test.ts
)
```

The component test uses mocked upload completions and server metadata,
a JSON draft round trip, a fresh editor and the final payload builder.
The service test uses matching UUIDs and exercises validation, draft
persistence, metadata lookup, readback and submission in memory.
Chromium checks both [original recordings](../../backend/src/prisma/seeds/assets/README.md)
against their hashes and plays the bytes locally. These checks do not
establish database persistence, signed streaming or audible output.

## Approved classroom check

Require the gated rehearsal, verified private bucket, browser CORS,
test accounts and separate authorization for writes. Do not reuse any
historical credentials or objects. Compare with the [storage record](../../docs/r2-storage-verification.md).

1. **STU-10** — Use a fresh speaking assignment with all three parts and
   approved synthetic recordings. Check the configured upload limits.
   Check missing-recording validation before adding any files. Start
   all three uploads before any finishes, edit one duration and verify
   Save Draft and Submit stay unavailable until all settle. Remove Part 2
   and replace it without submitting. Even one recording can satisfy the
   content check. Verify Parts 1 and 3 remain intact. Compare all file references,
   names, sizes, MIME types, durations and original checksums privately.
2. Save the draft, reload without cache and reopen the same attempt in a
   fresh authenticated session. Verify three distinct references and
   matching metadata. Play each recording and compare downloaded bytes.
   Submit once. As the teacher verify one submitted attempt with the same
   three references and no stale Part 2. Verify the peer cannot obtain
   the recordings. A successful PUT alone cannot establish submission.
3. **STU-09** — Follow the [private listening procedure](../database/listening.md)
   for Station announcement. Require advancing playback and peer denial.
   Answer the single question with `9:15`, save the draft and reload.
   Check the saved answer and replay, submit and verify the correct
   objective result. Leave this fixture unchanged. It has no enforced
   timer or play limit. Play-limit text is display-only. For timing
   rejection use a separate approved assignment with `timing.enabled`
   and `timing.enforce` true, positive `durationMinutes` and `autoSubmit`
   false.
4. **NCE-06** — Follow the [protected lesson procedure](../database/fixtures.md#check-protected-playback).
   For dialogue and dictation, check full and range bytes, play and seek
   in the browser, request a fresh location and verify anonymous and peer
   denial. Repeat playback after the API replacement drill.

Stop on any mismatch or access failure. Keep the fixture private for
continuity checks. Record revision, UTC time, role, part counts, playback
outcomes, HTTP statuses and comparison results only. Never retain raw
HTTP traces, signed links, user data or recordings in the evidence.
