<!-- deploy/monitor/background.md keeps recovery and worker alerts independent of HTTP. -->
# Detect stalled workers and missed backups

Run `node --test deploy/monitor/background.test.mjs` with Node 24.
Use two separately scheduled jobs. Never wait for a successful health
probe. For each require exit zero and the exact success line. On any
other outcome page the operator outside the application mail system.
Forward only fixed labels and the environment alias. Keep diagnostics
private. Never suppress a category just because it was seen before. Send independent
heartbeats for both checks. Page on collection failure, timeout, malformed
evidence or two missed intervals even if the VM dies. Apply the earlier
independent backup deadline below even if the heartbeat is still current.

## Worker sample every minute

On the approved host independently verify the full database container ID,
volume and cluster ID. Run from the reviewed checkout with local operator
access, never application credentials. Use a separate scheduled command.

```bash
set -euo pipefail
[[ ${db_id:?} =~ ^[0-9a-f]{64}$ && ${cluster:?} =~ ^[1-9][0-9]{15,19}$ ]]
sample=$(timeout 15s docker --context default exec -i "$db_id" \
  psql -XqAt -U postgres -d nce -v ON_ERROR_STOP=1 -v cluster="$cluster" -f - \
  < deploy/monitor/jobs.sql) || exit 1
timeout 20s node deploy/monitor/background.mjs jobs <<< "$sample"
```

The checker always reports every active category. Keep the SQL sample
private. On the trusted monitoring host use each `faults` value as the
acknowledgement watermark for that target and category. It fingerprints
the sorted incident set including status and time. Save it only after
explicit acknowledgement. Page again on **any** change, including a
replacement at the same count. Clear the watermark on recovery, missing
evidence or target change. Never include it in the outgoing page. If the
pager cannot compare private watermarks, page on every failing check.
Keep schedule and backup alarms independent and repeat while unresolved.

- Check both minute schedules for a completion within five minutes and
  daily retention at 03:17 UTC after 30 minutes of grace. Initial startup
  without that evidence remains unverified. Verify the worker pause flag,
  runner connection, scheduler and clock. Keep alerts during maintenance.
- Investigate failed jobs throughout their retention, eligible queue delays
  of five minutes and active leases at expiry or 15 minutes. Inspect
  individual errors privately. Check locks and available workers. A
  completed poll can hide delivery failures and stranded AI rows.
- Check notification and AI state independently. A read receipt changes
  the general modification time. Measure first sends from creation and
  retries from their next eligibility. This release stores an immediate
  eligibility timestamp for manual resends in `nextAttemptAt`. The admin
  delivery view can display that time. Older resends with no timestamp
  fall back to creation and may warn early. Reconcile these at rollout.
  Run the [SQL timing regression](notification-age.test.sh) only against
  a disposable schema with the same verified pins using
  `db_id="$db_id" cluster="$cluster" bash deploy/monitor/notification-age.test.sh`.
  It substitutes synthetic notification rows in a read-only query.
  AI finalization can
  mark a row failed while scheduling another attempt. Alert immediately
  for an exhausted failure and after five minutes overdue for a retry.
  Reconcile uncertain
  delivery with [provider evidence](../recovery/mail.md). Preserve failed
  rows for review. Never retry, clear queues or send automatically in
  response to these alerts. Short-lived failures between samples may need
  separate log review. Require fresh completions before clearing incidents.

## Backup check every five minutes outside Oracle

From the independently administered recovery host verify repository ID,
source cluster, expected host and database tag against the protected
ledger. Read fresh metadata from the actual [three-hour backup repository](../recovery/schedule.md).
Check snapshots against the expected UTC slots and compare captured
timestamps with the protected ledger. Require completed captures with
verified hashes and no gaps. Investigate any missing scheduled run even
after a catch-up. Block on clock skew or missing evidence. Do not rely on
the VM's receipt file, file modification times or API heartbeat.

Supply a private JSON object on stdin to
`node deploy/monitor/background.mjs backup`. Use UTC epoch seconds for all times.

- `checkedAt` records when the independent host last checked the repository.
- `captures` lists objects with `slot`, `dispatchedAt`, `startedAt` and
  `completedAt` for the last eight
  due slots (24 hours), plus any newer captures and the verified point.
  Preserve independently confirmed slot evidence after pruning. Count
  only successful scheduled captures that finish within 30 minutes of
  service launch and by minute 31 of their UTC slot. The [timer](../recovery/nce-backup.timer)
  permits one minute of jitter before the [service](../recovery/nce-backup.service)
  starts. Verify dispatch within that minute and successful service exit
  independently. Use the attested service launch as `dispatchedAt`,
  snapshot start as `startedAt` and successful service finish as
  `completedAt`. Preparation consumes part of the 30-minute limit.
  Set `slot` to the scheduled UTC
  boundary only when independent protected records tie that timer
  invocation to that exact repository and snapshot. Host, tag and time
  alone cannot establish provenance. Use null for both `slot` and
  `dispatchedAt` on manual, unverified or
  ambiguous runs. They cannot satisfy cadence. Require authenticated
  completion time from the backup host, separate from poll time. Include the
  actual times for late completions too. Preserve late starts as additional
  evidence only. A missed slot stays visible despite later successes.
  Treat incomplete history at startup as unverified. Keep incidents
  open until investigated, even after the rolling window moves on.
- `verifiedPointAt` records snapshot start for the newest independently
  restored complete point with matched media, still available in
  independent storage. Require its start time in `captures`. Never use
  the restore time.

Reject observations over five minutes old. Evaluate a UTC slot on the
first fresh observation at least 31 minutes after its boundary. Allow at
most one five-minute polling interval for observation, then page even on
missing evidence. A 03:29 completion observed at 03:32 counts for 03:00.

On a separate watchdog outside the observer and VM, pre-schedule a
deadline for **each UTC slot plus 36 minutes**. Require authenticated
evidence of a passing check for that target and slot with `checkedAt`
at or after slot plus 31 minutes and received by the deadline. Keep
the receipt private. Reject future times and replays from earlier slots.
Page at the deadline on a missing receipt even if a regular heartbeat
arrived recently. Never wait for the observer to resume or extend this
deadline on restart. A 03:29 observation followed by silence must page
at 03:36. Confirm the watchdog's own schedule and delivery independently.

At that deadline run `node deploy/monitor/background.mjs watchdog "${expected_slot:?}"`
on the independent receiver. Supply the scheduled UTC boundary in epoch
seconds from the trusted scheduler, independently of the receipt. Record
each expected slot durably before its deadline. Never derive this argument
from incoming data. Supply one private JSON object on stdin with
`slot` from the authenticated receipt, `receivedAt` from the trusted
receiver clock and `report` containing the original backup check input.
Authenticate and match the target independently before accepting it.
Use JSON null for silence. Page on any failure including late arrival,
wrong slot or a nonpassing report. Never wait for a missing input file.
After restarting, check every outstanding deadline separately using its
original expected slot and recorded receipt time. For example, a restart
at 06:40 must still accept a passing 03:00 receipt received at 03:35
for that earlier slot alone. Alert on skipped watchdog invocations
separately from missed backup receipts. Test restart, silence, timely
receipt and late receipt before activation.

Alert at five hours of verified data age independently. The six-hour
objective remains proposed. Preserve the last verified copy, check the
timer, mount, service, capacity and failure alerts, then restore and
compare a new point before clearing. Keep the monitor outside both the
VM and its failure domain. Live scheduling, evidence and delivery remain open.
