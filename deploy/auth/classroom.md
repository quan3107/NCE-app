<!-- deploy/auth/classroom.md checks real queue decisions separately from approved delivery and scheduler timing. -->
# Verify classroom delivery

Use a clean checkout with locked dependencies, no dotenv files and a
fresh disposable PostgreSQL 17 database prepared as in the
[CI database job](../../.github/workflows/ci.yml). Require loopback
`nce_test`, separate runtime, job and owner URLs, roles, pg-boss and
all migrations. Verify the targets independently before enabling database
tests. Never point these commands at shared or hosted data. From `backend/`
run these tests with no other workers or tests using the database.

```bash
NODE_ENV=test npm run prisma:generate
NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run --no-file-parallelism \
  tests/jobs/classroomMail.database.test.ts tests/jobs/notificationDelivery.test.ts \
  tests/modules/announcements/announcements.database.test.ts tests/modules/submissions/deadlines.database.test.ts
```

The classroom fixture publishes an announcement and moves a deadline
from 25 to 23 hours away in a transaction that rolls back. It invokes the
real queue handlers as the service role with intercepted mail. Repeated
scans must deliver one of each message per channel to the active student.
The muted student gets the announcement only. Both channels must suppress
both messages for a learner removed before delivery. The other tests
cover API authorization, retry behavior and reminder preferences. Manual
handler calls cannot establish scheduler timing or inbox receipt.

## Approved rehearsal

Keep #241 open pending live checks. Require the [edge gate](../edge/README.md),
[mail restrictions](../environments.md) and #243 sender, IP and budget checks
**before** creating any fixtures. All addresses must be controlled. Use a
dedicated class with one approved active student and one teacher. Keep
the approved peer outside the course. Stop if there is other queued work,
uncertain delivery, unapproved enrollment or insufficient headroom for
two intended sends and possible retries. Never enable mail for bulk tests.

1. Confirm both [notification schedules](../../backend/src/jobs/notificationJob.ts)
   and workers are healthy. They poll every minute. Verify the student's
   course reminders are unmuted. As the teacher publish one uniquely
   labelled synthetic announcement. Require one in-app notification and
   one email to the student. Check the title, body and course announcement
   link on the primary frontend. Confirm no teacher or peer copy.
2. Publish a synthetic assignment due just over 24 hours away, allowing
   several polling cycles before the window opens. Record the UTC deadline.
   Require no early reminder. Leave the deadline unchanged. Observe the
   next successful scheduling and delivery cycles within the last 24 hours
   before it is due. Require one in-app and one email reminder, the correct
   UTC deadline and primary frontend assignment link for the same student.
   Do not run jobs manually or advance a hosted clock.
3. Observe further cycles for duplicates. Compare queue outcomes, provider
   events, daily counts and actual inboxes. A sent row alone proves no
   receipt. Stop on missed schedules, early, duplicate or misdirected mail,
   or failed link authorization. Never resend a delivery with an unknown
   outcome. Restrict access and reconcile before any retry.

Record revision, UTC times, synthetic roles, counts and outcomes only.
Exclude addresses, message contents, identifiers, credentials and raw logs.
