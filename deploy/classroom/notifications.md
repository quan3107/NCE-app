<!-- deploy/classroom/notifications.md records local coverage and keeps hosted acceptance separate. -->
# Check classroom delivery

Use the [confirmed announcement](../../docs/e2e-announcements-verification.md)
and [reminder](../../docs/e2e-deadlines-reminders-verification.md)
requirements for DG-05 and DG-06.

## Local evidence

Run the [classroom database checks](../auth/classroom.md) with a fresh
isolated CI database and no workers. The handlers scan across accounts,
so never use a populated demo database. The [rolled-back fixture](../../backend/tests/jobs/classroomMail.database.test.ts)
calls the real handlers twice, intercepts mail in memory and compares
both channels against PostgreSQL. The active learner received both
messages. The muted learner received only the announcement. The removed
learner's queued messages were suppressed and the teacher got neither.
No mail left the test. The complementary API tests cover access denial,
duplicate publication, queue failures and preference changes.

In `frontend/` run `npm run test:components -- tests/announcements.component.test.tsx tests/studentNotifications.component.test.tsx`.
These six checks use simulated responses for retry, duplicate submission
and rendering. They cannot confirm browser delivery from a real worker.

## Hosted evidence pending

Require separate approval for each case, including writes, read-only
server counts and real delivery. Use Practice listening, where the
peer is outside the course. Apply the [delivery safeguards](../auth/classroom.md#approved-rehearsal)
throughout. Before each case check eligibility, pending queues,
healthy minute schedules and budget for intended sends, retries
and incidental notices. Keep enrollment fixed and clocks unchanged.

### Draft checkpoint for both cases

At each publication step save one new teacher draft. Compare separate
teacher, student and peer profiles with
`GET /api/v1/courses/{courseId}/announcements`. Only the teacher
should see the draft. Require zero deliveries and confirm by approved
read-only inspection that **zero** notification rows exist for this
announcement ID across all recipients, statuses and both channels.
Stop if the counts are unavailable or nonzero. Publish that same
draft once, then repeat the reads. Require one visible post for the
teacher and student, no peer access and one student announcement per
channel. Check the delivered link in the student's physical phone
browser and compare content and course with the published post.

### Active case only

Run steps 1–3 of the linked procedure with reminders unmuted and
the draft checkpoint above. Check the delivered assignment link on
the phone and compare title, course and deadline with authorized
reads and scheduled UTC time. Reconcile below before any edit.
Check edits are silent and repeat reconciliation. Only then delete
the announcement. Require it and its notifications to disappear from
active lists after reload. Sent mail stays in the inbox.

### Separate muted case

Keep the linked safeguards but do not repeat the active steps.
As the student mute reminders, reload and verify the preference via
`GET /api/v1/courses/{courseId}/reminders`. Run the draft checkpoint
with a new announcement. Publish a distinct assignment due just over
24 hours away. Record its UTC deadline and leave it unchanged.
Observe several successful polls before the window, through the final
24 hours and after the deadline. Require zero reminder rows and zero
reminder deliveries throughout. Reconcile below before deleting the
announcement and repeat the deletion checks. Restore the preference
only after the assignment is past due and the queue is reconciled.
Confirm restoration after reload.

## Reconcile each case before deletion

For every actor compare the browser list, authorized notifications
API, channel and status counts, provider events and actual inbox.
For each case obtain approved read-only server counts before cleanup.
Filter notifications for each synthetic recipient and either the
fixture announcement ID or `due_soon` with the fixture's
`payload.assignmentId` and exact `payload.dueAt`. Group by type,
channel and status. Expect one sent row per intended channel and
no other rows, including zero muted reminder rows. Repeat after
further successful polls. Stop if counts are unavailable or any
delivery is pending, failed or unexplained.

Open the assignment URL from the teacher's fixture in the peer
profile in both cases and require access denial. This check does
not require a reminder. For each visible student notification confirm the
student can read `GET /api/v1/notifications/{notificationId}` and the
same request as the peer returns 404.
Require one copy per expected channel and zero unintended deliveries.
Stop on any mismatch, failed schedule or uncertain send. Never retry
an unknown outcome. Reconcile before proceeding.

Record revision, UTC windows, synthetic role, device, expected and
observed counts by channel, status, sanitized defect steps and retest
result. Exclude IDs, addresses, content, links, tokens and raw logs.
