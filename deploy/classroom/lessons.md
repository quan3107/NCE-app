<!-- deploy/classroom/lessons.md records local coverage and keeps hosted acceptance separate. -->
# Verify protected lessons

Use [NCE-06 and NCE-08](../../docs/e2e-user-stories.md#nce-06--use-every-nce-exercise-control-and-protected-media).
Check playback and persisted progress independently.

## Disposable local run

Use the [CI browser job](../../.github/workflows/ci.yml) with locked
dependencies, Chromium, synthetic settings, fresh keys and new loopback
PostgreSQL 17. Confirm the isolated target before migration or seeding.
Include the NCE content seed, compiled API and demo test password.
Before starting servers, verify the owner URL independently, with
the disposable cluster as the only reachable database. From the
repository root apply the [test fixture](../../backend/tests/fixtures/classroom-lessons.sql)
once using the CI owner (`postgres`) on `127.0.0.1:5432/nce_test`.
It assigns the first lesson to a second enrolled course and replaces
the second lesson's single gap with two blanks. Never run this on
shared data.

```bash
psql -X "$DIRECT_URL" -v ON_ERROR_STOP=1 -f backend/tests/fixtures/classroom-lessons.sql
unset DIRECT_URL
```

Set
`PLAYWRIGHT_EVIDENCE_DIR` to a private temporary directory. Unset the
owner URL and any custom origin, credential or base URL overrides.
Explicitly export both CI runtime URLs using port 5432, loopback
`127.0.0.1`, database `nce_test` and roles `nce_runtime` and
`nce_job_runner`. The configuration checks those settings before
startup. Verify the actual disposable cluster independently. Keep
workers paused and external networking disabled. From `frontend/` run

```bash
CI=true NODE_ENV=test NCE_WORKERS_PAUSED=true AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS=100 \
  PLAYWRIGHT_BACKEND_COMMAND='npm start' \
  PLAYWRIGHT_CLASSROOM_LESSON=true npm run e2e -- real-backend-nce-protected-audio.spec.ts --workers=1 --retries=0 --reporter=list --output="${PLAYWRIGHT_EVIDENCE_DIR:?}/results"
npm run test:components -- tests/nceLearning.component.test.tsx
```

This one-shot path changes enrollment and progress. Use a fresh seed
for every run and discard the database and captures afterwards.
[Chromium](../../frontend/e2e/real-backend-nce-protected-audio.spec.ts)
played and refreshed course audio. A simulated 404 showed the
unavailable state.

**NCE-06 failed for a stream error.** Keep the location request
successful but intercept the subsequent signed audio GET with 401.
The browser reported a media error without the app explaining
unavailability. With the failed URL still blocked, selecting Refresh
audio switched the player to the new URL and advanced playback. Retest for an
explanation and successful retry after a fix.

In
`backend/` run `npm exec --offline -- vitest run tests/modules/nce-attempts/nce-attempts.controller.test.ts`.
Advancing only the test clock by 16 minutes rejected the expired
token with 401 before file lookup. Natural expiry during device
playback remains open. All three matching answers survived reload
and agreed with the saved exercise by ID. Early completion failed. All five
attempts submitted, the completed state survived reload, and Next lesson
opened the second lesson. The same first lesson in the second course
had no progress or attempts before or after completion. Two distinct
draft answers in the second lesson survived reload in order and
matched the API by exercise ID. The unrelated student could neither
read the path nor complete the lesson. These results cannot prove
audible output or device compatibility.

## Hosted verification pending

Require permission for the gated release and writes, controlled recipients,
budget checks and the [private rehearsal class](../database/fixtures.md).
Use the actual lesson order in Practice listening. The peer must stay
outside this course. Do not install demo material on the host.

1. Follow the [protected audio checks](../database/fixtures.md#check-protected-playback).
   On desktop and a physical phone play, seek and refresh the location.
   Require advancing time and audible output for both approved files.
   Test expired and unavailable media, recovery and anonymous and peer
   denial. Never retain a signed URL. Confirm the learner payload omits
   keys, teacher notes and private transcripts.
2. Before submitting, require blocked completion and disabled blank
   attempts. Exercise matching, choices, keyed multi-blank responses
   and free text. Where absent, require separate approved classroom
   examples or mark that control blocked. Save, reload and compare by
   stable exercise ID. Submit each required attempt once. Distinguish
   pending review from an official score.
3. Mark the first lesson complete. Compare its course, learner and
   lesson with a fresh authorized `GET /api/v1/courses/{courseId}/nce-path`
   and the corresponding progress record. Require a completion time.
   Verify the peer cannot read the path or post completion. Confirm
   unrelated progress is unchanged. Reload the path, reopen the lesson
   and use Next lesson. Verify the destination and its own status.
   Resume on the phone and check the same progress and touch controls.

Stop on exposure or inconsistency. Record UTC, release, role, OS and
browser, counts, status codes, comparison results, sanitized defect
steps and retest outcomes. Exclude IDs, media, answers, tokens and traces.
