<!-- deploy/classroom/grades.md records local coverage and keeps hosted acceptance separate. -->
# Follow an official grade

Use [GRADE-03 and STU-14](../../docs/e2e-user-stories.md#grade-03--post-a-conventional-score)
and the [grade evidence](../../docs/e2e-student-grades-verification.md).
Keep the two actors in independent browser contexts.

## Local reproduction and retest

Use only the [disposable CI browser setup](../../.github/workflows/ci.yml)
on isolated loopback with a new demo database, no provider credentials,
paused workers and private temporary output and evidence directories.
Check all database targets first. From `frontend/` with the CI test
environment, backend command and password and no owner URL, run

```bash
CI=true npm run e2e -- real-backend-generic-assignments.spec.ts --workers=1 --retries=0 --reporter=list
npm run test:components -- tests/gradesBatch.component.test.tsx tests/studentOfficialGrades.component.test.tsx tests/teacherDeadlineGrading.component.test.tsx
```

The text fixture has a 75-point maximum. Before #319, PostgreSQL held
60 points and the correct maximum, but the student saw 60/100 and 60%.
With the corrected assignment mapping, Chromium showed 60/75 and 80%
on initial load and reload. The [browser check](../../frontend/e2e/classroom-grades.ts)
compares the post, learner reads and peer denial. Dispose of artifacts
and database after inspection. Never use this seed on a hosted system.

## Hosted verification pending

Require approved writes on the gated release with the [synthetic class](../database/fixtures.md),
mail restrictions and budget checks. In Practice writing leave historical
work intact. Publish a new 75-point text assignment and obtain a fresh
ungraded submission. Use only controlled recipients.

1. Check that the learner's Grades page excludes ungraded work. As the
   teacher, check that pending and failed grade loads block posting.
   Try negative, nonnumeric and excessive scores. Record an unexpected
   write or loss of retry state as a failure. Post 60 with synthetic
   feedback once after loading succeeds.
2. Compare the successful PUT and independent learner GET at
   `/api/v1/submissions/{submissionId}/grade`. Confirm exactly one
   active grade for this version, the right grader and feedback, and
   status graded in the submission read. Reconcile with the published
   assignment maximum, active grade and timestamp by authorized
   read-only inspection. The other enrolled student's GET must return
   404 with no feedback or grade. Check their list too.
3. Verify the learner's grade card after reload on desktop and a physical
   phone. Compare score, percentage, safe feedback, label, grader and time.
   Check a rubric example and an IELTS band separately. Distinguish
   official zero from unavailable and provisional results. Check empty
   and failed loads with separate fixtures and local browser request
   blocking. Do not disrupt the service to simulate an outage.

Stop on incorrect results, lost work, unexpected mail or exposure.
Record release, UTC, roles, device, expected and actual synthetic scores,
HTTP outcomes, sanitized defect steps and retest result. Keep identities,
feedback text, links, credentials and raw traces out of the record.
