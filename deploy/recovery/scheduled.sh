#!/bin/bash
# deploy/recovery/scheduled.sh runs under the host release lock. Never create a fallback repository.
set +x
set -euo pipefail
umask 077
cd /opt/nce/current
[[ ! -e /var/lib/nce/release.pending && ! -L /var/lib/nce/release.pending ]]
mountpoint -q /mnt/nce-backups
[[ $RESTIC_REPOSITORY == /mnt/nce-backups/database ]]
[[ $(realpath -e "$RESTIC_REPOSITORY") == "$RESTIC_REPOSITORY" ]]
point=$(bash deploy/recovery/capture.sh)
[[ $point =~ ^[a-f0-9]{64}$ ]]
# This is an upload receipt only. Keep verification evidence on the independent host.
printf '%s %s\n' "$(date -u +%FT%TZ)" "$point" >> /var/lib/nce/backup.receipts
