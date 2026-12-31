<!-- deploy/classroom/grades.md records local coverage and keeps hosted acceptance separate. -->
# Follow an official grade

Use [GRADE-03 and STU-14](../../docs/e2e-user-stories.md#grade-03--post-a-conventional-score)
and the [grade evidence](../../docs/e2e-student-grades-verification.md).
Keep the two actors in independent browser contexts.

## Local reproduction and retest

Use only the [disposable CI browser setup](../../.github/workflows/ci.yml)
in a network namespace with only loopback, a new demo database, no provider credentials,
paused workers and private temporary output and evidence directories.
After seeding and before starting the servers, verify the CI owner
URL (`postgres` on `127.0.0.1:5432/nce_test`) and the actual cluster
independently. From the repository root apply the
[one-shot fixture](../../backend/tests/fixtures/classroom-grades.sql).
It models a historical text assignment with a course rubric.
Current generic authoring only accepts version and maximum score.
Discard this database after the test. Never use a shared database.

```bash
psql -X "$DIRECT_URL" -v ON_ERROR_STOP=1 -f backend/tests/fixtures/classroom-grades.sql
unset DIRECT_URL
```

Check all database targets first. From `frontend/` with the CI test
environment, compiled backend, test password and no owner URL, run
the explicit grading check. Export both CI database URLs for the
respective runtime and job roles on `127.0.0.1:5432/nce_test` and
use default loopback ports and no dotenv files. Without the opt-in
the generic test omits grading. Keep all storage settings unset.
The API binds all interfaces. Confirm no non-loopback interfaces,
forwarded HTTP ports or external routes before running. The startup
guard checks interfaces and both browser contexts restrict requests
to the local app and API, with an empty local font stylesheet.
Grading mode exits before file selection. Set `PLAYWRIGHT_EVIDENCE_DIR`
to a new private temporary directory before running.

```bash
CI=true NODE_ENV=test NCE_WORKERS_PAUSED=true AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS=100 \
  PLAYWRIGHT_BACKEND_COMMAND='npm start' \
  PLAYWRIGHT_CLASSROOM_GRADES=true npm run e2e -- real-backend-generic-assignments.spec.ts --workers=1 --retries=0 --reporter=list --output="${PLAYWRIGHT_EVIDENCE_DIR:?}/results"
npm run test:components -- tests/gradesBatch.component.test.tsx tests/studentOfficialGrades.component.test.tsx tests/teacherDeadlineGrading.component.test.tsx
```

The text fixture has a 75-point maximum. Before #319, PostgreSQL held
60 points and the correct maximum, but the student saw 60/100 and 60%.
With the corrected assignment mapping, Chromium showed 60/75 and 80%
on initial load and reload. The [browser check](../../frontend/e2e/classroom-grades.ts)
compares the post, learner reads and peer denial, including the
feedback label, grader and time on both renders. Held and failed
grade loads blocked posting. The ungraded submission was absent from
the student's batch and page. Negative input sent no write. An
intercepted 503 left the score and feedback intact and no official
grade. Retrying without editing posted both fields once.

The same student's seeded essay showed 7.5 as an IELTS band. A
classmate received 404 for the single read and an empty grade batch
for the posted work. The teacher read back the historical assignment
and course rubric and verified the link and levels before grading.
On five additional disposable submissions, teacher API writes and
learner reads distinguished 15/20 with an 8 + 7 point breakdown,
0/20, feedback without a numeric score, 1,234.56/10,000 and
10,000/10,000.
Chromium showed the matching results after retrying a simulated
batch outage and after reload. Markup in the feedback remained
literal. A separate empty account saw no results and could navigate
to assignments. These checks cover presentation of stored results.
The historical fixture does not exercise new rubric authoring.

**GRADE-03 passed locally after #325.** Before the fix, replacing 8
with an incomplete exponent (`e`) attempted a zero grade and the API
published 76/75. The browser check now fails if incomplete, blank,
over-limit or over-precision input sends a PUT. It requires an inline
error, retained feedback and no grade on the separate link submission.
Direct invalid raw and final scores must return 400. Correcting the
form to 75 must publish once. A rejected edit must preserve the entire
student result. Dispose of artifacts and the database after inspection.
Never use this seed on a hosted system.

Apply [the precision migration](../../backend/src/prisma/migrations/20261231095000_widen_grade_points/migration.sql)
before enabling larger scores. It widens both point columns to
`DECIMAL(7,2)`. In the local PostgreSQL 17 upgrade check all 13
pre-existing rows matched in both directions with `EXCEPT ALL`.
New generic assignment maxima must use at most two decimal places.
Keep historical limits unchanged. For example, a limit of 75.125
allows 75.12 and rejects 75.13. Feedback edits preserve absent scores
and existing rubrics. Correct invalid retained scores or rubric totals
before publishing an edit. The form shows invalid saved rows for correction
and preserves their labels even when a linked rubric loads. Verify that
repairing a row from 8.123 to 8.12 leaves an official 60/75 unchanged.
Only an explicit raw score edit should rescore the work during this repair.
The local browser check simulates the invalid row on read, saves the
correction through the API and checks both scores as the student.
Feedback-only edits of existing IELTS writing and speaking grades
retain the recorded band and breakdown. Rescoring requires all criteria.
When an old adjustment prevents a valid score, correct its value explicitly.
Other adjustments and their reasons stay intact. When editing a score,
check the resulting score with all saved adjustments, including any
offsetting rows. Omitted adjustments remain in effect. The form sends the
reviewed grade's `updatedAt` as `expectedGradeUpdatedAt` on edits.
Two edits of the same revision must produce one success and one HTTP 409.
The form fetches the latest grade and submission. Review the changes before retrying.

The migration leaves historical over-limit grades unchanged. Review those separately. For application rollback
leave the wider columns in place. Narrowing them would reject values
above 999.99.

## Hosted verification pending

Require approved writes on the gated release with the [synthetic class](../database/fixtures.md),
mail restrictions and budget checks. In Practice writing leave historical
work intact. Publish a new 75-point text assignment and obtain a fresh
ungraded submission. Use only controlled recipients.

1. Check that the learner's Grades page excludes ungraded work. As the
   teacher, check that pending and failed grade loads block posting.
   Retest the invalid cases locally first. Block any
   invalid PUT in the hosted browser and use a separate disposable
   submission. Stop on an attempted write or loss of retry state.
   On the original submission post 60 with synthetic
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
