<!-- deploy/monitor/background.md keeps recovery and worker alerts independent of HTTP. -->
# Detect stalled workers and missed backups

Run `node --test deploy/monitor/background.test.mjs` with Node 24.
Use two separately scheduled jobs. Never wait for a successful health
probe. For each require exit zero and the exact success line. On any
other outcome page the operator outside the application mail system.
Forward only fixed labels and the environment alias. Keep diagnostics
private. Deduplicate ongoing incidents by label and send independent
heartbeats for both checks. Missing two intervals, pipeline failure,
timeout or malformed evidence must trigger an alert even if the VM dies.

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

- Check both minute schedules for a completion within five minutes and
  daily retention at 03:17 UTC after 30 minutes of grace. Initial startup
  without that evidence remains unverified. Verify the worker pause flag,
  runner connection, scheduler and clock. Keep alerts during maintenance.
- Investigate failed jobs throughout their retention, eligible queue delays
  of five minutes and active leases at expiry or 15 minutes. Inspect
  individual errors privately. Check locks and available workers. A
  completed poll can hide delivery failures and stranded AI rows.
- Check notification and AI state independently. AI finalization can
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
`node deploy/monitor/background.mjs backup` with only UTC epoch seconds

- `checkedAt` records when the independent host last checked the repository.
- `captures` lists objects with `startedAt` and `confirmedAt` for the last eight
  due slots (24 hours), plus any newer captures and the verified point.
  Preserve independently confirmed slot evidence after pruning. Count
  only captures started in the first 30 minutes of their UTC slot
  and independently confirmed complete by the deadline. Include the
  actual times for late completions too. Preserve late starts as additional
  evidence only. A missed slot stays visible despite later successes.
  Treat incomplete history at startup as unverified. Keep incidents
  open until investigated, even after the rolling window moves on.
- `verifiedPointAt` records snapshot start for the newest independently
  restored complete point with matched media, still available in
  independent storage. Require its start time in `captures`. Never use
  the restore time.

Reject stale observations over ten minutes. Alert at 30 minutes past
a missing UTC slot and at five hours of verified data age. The six-hour
objective remains proposed. Preserve the last verified copy, check the
timer, mount, service, capacity and failure alerts, then restore and
compare a new point before clearing. Keep the monitor outside both the
VM and its failure domain. Live scheduling, evidence and delivery remain open.
