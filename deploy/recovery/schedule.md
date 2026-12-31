<!-- deploy/recovery/schedule.md documents an opt-in rehearsal timer and independent retention. -->
# Schedule and retain private recovery points

These units are inert until installed. Use the [capture prerequisites](capture.md).
The sample runs every three hours UTC, with one catch-up after downtime.
That leaves time to detect a failure before the **proposed** six-hour loss
limit. Measure age from the newest independently restored complete point.
Scheduling alone cannot guarantee a recovery objective.

## Before enabling on an approved host

1. Mount storage operated under a separate provider account outside Oracle
   at `/mnt/nce-backups`. Verify the remote identity and mount source
   independently, including after reboot. Use authenticated encrypted
   transport. Create a dedicated database Restic repository at
   `/mnt/nce-backups/database` from the independent host. Escrow its key
   offline. Require a separately administered immutable copy inaccessible
   to the VM, including its delete credentials. A writable mount alone
   does not protect against source compromise.
2. Install the trusted read-only checkout under `/opt/nce/current`, the
   five capture inputs in root-only `/etc/nce/backup.env`, and the three
   reviewed unit files in the system unit directory. Use a private 0700
   `/var/lib/nce` shared with the release controller. Require root ownership,
   local Docker, trusted PATH and no other writers. Confirm the pending
   marker and release lock block scheduled runs. Keep the mount check
   inside the service so an absent mount fails and triggers the alert.
3. Verify units and calendar with the commands below. On a separately
   approved host reload systemd, test the service and failure path, then
   enable only the timer. Verify a receipt and recovery from outside Oracle
   before relying on it. A successful upload appends a timestamp and ID
   privately. Never treat this file as an external heartbeat.
4. Forward journal alerts from `nce-backup` independently of application
   email. Verify receipt at the operator and monitor missing snapshots
   from the independent host. A dead VM cannot report its own failure.
   Escalate any missed interval or failed restore immediately. Keep the
   last verified copies, repair the fault and verify a fresh point.

## Local tests with no timers or live alerts

From the repository root use Bash with an empty temporary environment.
The failure simulation invokes the actual capture with missing configuration,
checks the failure binding and renders only the constant alert to stdout.
Live systemd dispatch and operator delivery require a hosted test.

```bash
set -euo pipefail
cd deploy/recovery
systemd-analyze verify ./nce-backup*.service ./nce-backup.timer
systemd-analyze calendar '*-*-* 00/3:00:00 UTC'
if env -i PATH="$PATH" bash capture.sh > /dev/null 2>&1; then exit 1; fi
grep -Fxq 'OnFailure=nce-backup-alert.service' nce-backup.service
grep -Fxq 'SyslogLevel=alert' nce-backup-alert.service
read -r -a alert < <(sed -n 's/^ExecStart=//p' nce-backup-alert.service)
[[ ${alert[0]} == /usr/bin/echo ]]
"${alert[@]}" |
  grep -Fx 'NCE database backup failed. Check the private recovery ledger.'
bash retention.test.sh
```

## Retention on the independent host

Use a dedicated repository only. The offline test creates 11 distinct
one-MiB captures, forgets all but the latest eight together across staging
paths, prunes, verifies all remaining IDs and data and requires fewer bytes.
Run this policy daily on the backup host only after verifying the current
repository ID, a recent restore and a separate protected known-good point.
Serialize with captures. Preview
`restic forget --host nce-rehearsal --tag database --group-by host --keep-last 8 --dry-run`.
Check every removal against the protected ledger. Stop on an unexpected
host, tag, failed backup, missing protection or an unverified replacement.
With explicit approval remove the dry-run flag, then run
`restic prune --max-unused 0` and `restic check --read-data`. Test the
latest and oldest retained points. Never prune an incident hold.

Eight snapshots after pruning bound count, not bytes. Set an independent
hard storage quota and alerts on physical usage, including retained object
versions, immutable copies, media, the next day's writes and prune scratch
space. Test expiry of old protected generations under an approved policy
that always preserves a verified recovery point. Halt before exhaustion
and investigate unexpected growth. No hosted quota or retention is assumed.
