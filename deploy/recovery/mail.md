<!-- deploy/recovery/mail.md covers the sender handoff after a private restore. -->
# Reconcile restored mail before starting a worker

Keep ingress closed, the API and workers stopped and external email
blocked at the network and provider. Require evidence the old VM, any
standby and outstanding jobs cannot send or restart. Fence old credentials
independently if a host is lost. Keep the block if proof is missing.

1. Preserve the immutable point and privately inventory email IDs, event
   and reminder keys, recipient, status, attempt history and provider events
   through the outage. Include work committed after the point. Freeze
   direct writers and migrations. Verify the fresh target's identity
   independently of the source record and retain exclusive access.
2. With the private target's `rehearsal_sql` helper, pass the system
   identifiers as decimal strings. Stop on error. Require zero remaining
   queued or sending email before proceeding.

```bash
set -euo pipefail
rehearsal_sql -v source_cluster="${source_cluster:?}" -v target_cluster="${target_cluster:?}" \
  -f - < deploy/recovery/hold-mail.sql
test "$(rehearsal_sql -c "SELECT count(*) FROM notifications
  WHERE channel='email' AND status IN ('queued','sending')")" = 0
```

3. Require an independently recorded one-to-one link between the row and
   provider transaction, with matching recipient and attempt window. The
   current transport does not record a provider ID against the row. For
   legacy mail accept only an independently retained, trusted dispatch
   trace linking that exact notification ID to a provider receipt. A
   matching recipient, subject or timestamp alone is insufficient.
   Establish the full attempt history independently, including changes
   after the snapshot. Require a distinct matching receipt for every
   possible attempt. A later rejection cannot rule out earlier delivery.
   If the attempt count is uncertain or any evidence is missing, duplicated
   or conflicting, leave the message held. An example synthetic
   ledger maps an accepted queued grade to **do not send**, a sending
   reminder without confirmation to **hold**, and a definitively rejected
   announcement to **review for replacement**. A missing event alone never
   proves rejection. Keep all three out of the queue. Preserve deduplication
   keys. Record accepted and unresolved outcomes privately. Only authorize
   a fresh replacement after proving non-delivery across all attempts and
   verifying continuing eligibility,
   preferences and budget. Never blindly reset a held row.
4. Reconcile later inserts and replayed events before polling. Inspect
   pg-boss active, pending and retry work, reminder schedules and external
   mail (including password resets) separately. Reapply the hold after any
   replay and repeat the zero-count check. Block release if a pending job
   could regenerate a duplicate or the evidence is incomplete.
5. Require a release enforcing the `restore_delivery_unverified` admin
   resend guard. Check a held grade returns 409 and remains unchanged in
   isolation. On an older release disable the resend route for all clients
   and verify denial before any handoff. Keep access closed if neither is
   possible. After account and media checks, confirm the old sender remains fenced,
   issue credentials to one approved replacement only, verify its target,
   allowlist and paused state, then authorize that single sender. Lift the
   outbound block only for that replacement. Observe the first controlled
   delivery end to end and reconcile the totals. On doubt block outbound
   traffic again, stop the replacement and retain the evidence.

The rehearsal uses synthetic records and no provider. Verify real fencing,
provider history and the one-sender handoff separately before reopening.

## Disposable ledger check

In a fresh synthetic restore, run the hold twice with one queued, one
sending and one uncertain email, plus a sent email and queued in-app
control. Require three held rows with no retry time and intact controls.
Then run the separate [receipt matching test](mail-ledger.test.sql)
with `rehearsal_sql -f - < deploy/recovery/mail-ledger.test.sql`.
Its fixed synthetic notification and provider IDs exercise accepted,
rejected, missing, conflicting, reused and mismatched evidence. Require
success, zero queued or sending emails and no external sends. This test
uses no real identity or provider data and cannot release a message.
