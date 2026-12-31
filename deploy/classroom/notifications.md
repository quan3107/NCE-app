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

1. Require separate approval for writes and real delivery. Follow the
   [approved delivery procedure](../auth/classroom.md#approved-rehearsal)
   with the draft checkpoint below before each publication.
   Use Practice listening, where the peer is outside the course.
   Keep all restrictions, schedules and outbound checks intact. Recheck
   recipient eligibility, pending queues and budget before each case.
2. At the publication step save one teacher draft. Before publishing,
   check separate teacher, student and peer profiles against
   `GET /api/v1/courses/{courseId}/announcements`. Only the teacher
   should see the draft. Require zero deliveries. Publish this same
   draft once, then repeat the reads. Require one visible post for
   the teacher and student and no peer access. Complete the approved
   reminder procedure.
   Check both delivered links in the active student's session on a
   physical phone. In the muted case check only the announcement.
   Compare title, course and deadline in the UI to authorized reads
   and scheduled UTC time. Reconcile the active case below before any
   edit or deletion. Check edits are silent and repeat reconciliation.
   Only then delete the announcement. Require it and its notifications
   to disappear from active lists after reload. Sent mail stays in the inbox.
3. For a separate muted case reserve budget for the new announcement,
   possible retries and incidental course notices before any writes.
   Do not change enrollment. Mute course reminders as the student,
   reload and check `GET /api/v1/courses/{courseId}/reminders`. Publish
   a fresh announcement after the same draft checkpoint and schedule
   a distinct assignment as above.
   The announcement must arrive once per channel. Across the reminder
   window check multiple healthy polls, zero reminder deliveries and
   no pending reminder for this learner. Verify the peer still has no
   access. Repeat reconciliation for this muted case before deleting
   any announcement. Restore the preference only after the assignment is no longer
   eligible and the queue is reconciled. Do not advance the clock.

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
