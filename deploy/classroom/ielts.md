<!-- deploy/classroom/ielts.md records local coverage and keeps hosted acceptance separate. -->
# Verify IELTS attempts

Use [STU-07 through STU-10](../../docs/e2e-user-stories.md#stu-07--save-and-submit-ielts-writing).
Keep each skill's evidence separate. A working audio player cannot prove
that answers or recordings survived submission.

## Local checks

Use the [CI database job](../../.github/workflows/ci.yml) with disposable
loopback PostgreSQL 17, migrated roles, synthetic settings, test keys and
no workers, mail transport or provider access. Never use shared data.
After checking every database URL, run in `backend/` with the client generated.

```bash
NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run --no-file-parallelism tests/modules/submissions/deadlines.database.test.ts
```

The on-time case saves and reads each draft through the API, submits
changed work once and checks student, teacher, peer and PostgreSQL results. Each
objective fixture has one question. The listening section has no audio.
The three speaking file rows represent completed uploads without bytes.
Run the [offline recording checks](../storage/media.md) too. Local results
cover component behavior, scoring, metadata and playback separately.
From `frontend/` run `npm run e2e:mocked -- classroom-workflow.spec.ts`
on isolated loopback. Chromium played the original dialogue through
the learner's actual listening controls with a simulated file response.
This checks the visible limit label and playback progress only.

## Hosted checks pending

Require the [private rehearsal](../database/fixtures.md), explicit approval
for writes and media, gated HTTPS, controlled recipients and enough mail
and storage budget. Keep AI disabled. Use fresh published assignments and
approved synthetic material. Preserve historical grades.

1. **Writing** — Set both tasks. Check empty work validation. Save distinct
   responses, close and reopen, compare each response and submit once.
   Require the first attempt with no official grade until manual review.
2. **Reading** — Use a keyed set covering boolean, choice, completion,
   matching and labels. Mix correct and incorrect responses. Save and
   reload. Check stable question IDs, withheld keys and independently
   calculated raw points, band and feedback after submission.
3. **Listening** — Follow the private listening and separate timed cases
   in the recording guide. Check signed playback, navigation, saved
   answers, hidden transcript, scoring and rejection past the enforced
   window. Use a separate finite-limit case. Try replay after exhausting
   the allowance and again after reload. The current form displays the
   limit without enforcing it. Keep the catalog replay requirement open
   and record any successful excess play as a defect.
4. **Speaking** — Follow the three-part recording check. Include cue-card
   timing, concurrent uploads, remove and replace, draft recovery, byte
   comparison and pending manual grade. Test missing parts separately.
   Record the current single-recording content check as a limitation.

For every skill compare the reloaded UI with fresh learner and teacher
reads of `GET /api/v1/assignments/{assignmentId}/submissions`. Reconcile
owner, version, submitted time, payload and status with the active
submission and any official grade via approved read-only inspection.
A classmate's list must exclude the work. Check peer recording denial.
Repeat representative drafting, playback and recording selection on a
physical phone, including background and resume.

Record release, UTC interval, skill, roles, device, counts, expected and
actual outcomes, sanitized defect steps and retest result. Exclude IDs,
answers, media, signed locations and raw traces. Stop on lost work,
exposure or discrepancies and keep the affected case open.
