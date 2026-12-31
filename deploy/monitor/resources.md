<!-- deploy/monitor/resources.md covers the private Linux and PostgreSQL operator sample. -->
# Inspect host and database capacity

Use Node 24 on the Linux VM and run `node --test deploy/monitor/resources.test.mjs`
for offline checks. Use the full approved PostgreSQL 17 container ID and
independently verified system identifier from the deployment record.
Keep Docker socket access with the trusted operator. The example uses
the existing local database owner for an audited read-only query. Never
give the external monitor Docker access or database credentials.

Before sampling, confirm the VM identity, Docker context, data volume,
log driver and mounts. Check that each expected filesystem is mounted
at the recorded device and path. Include root, the Docker data root,
PostgreSQL data, assets, log storage and backup staging on this host.
Use the actual absolute paths on the host. Check the separate backup
host and quotas independently. From the reviewed checkout run in Bash

```bash
set -euo pipefail
[[ ${db_id:?} =~ ^[0-9a-f]{64}$ && ${cluster:?} =~ ^[1-9][0-9]{15,19}$ ]]
sample=$(timeout 10s docker --context default exec -i "$db_id" \
  psql -XqAt -U postgres -d nce -v ON_ERROR_STOP=1 -v cluster="$cluster" -f - \
  < deploy/monitor/resources.sql) || exit 1
timeout 15s node deploy/monitor/resources.mjs / "${docker_root:?}" \
  "${pg_volume:?}" "${assets:?}" "${logs:?}" "${staging:?}" <<< "$sample"
```

Sample every minute. Record UTC time and numeric fields privately in
argument order. Discard the entire sample on database command failure,
including a disconnect after JSON output. Only accept exit 2 as pressure
with a complete report containing a nonempty alert list. Any other nonzero result or missing
sample means unknown health. Alert the on-call operator independently on
failure or two minutes of silence. Send only environment and alert labels.
Keep raw errors private. No thresholds have been approved for production.

- Investigate three consecutive one-second samples at 90% CPU or 85%
  memory. CPU counts steal and I/O wait. Check container limits, swapping
  and recent restarts before admitting more work.
- Act immediately at 80% space or inode use on any mount. Check growth,
  allocation and metadata separately for dynamic filesystems such as
  Btrfs where zero inode totals produce a null percentage. Investigate
  unexpected nulls as lost coverage. Check
  logs, WAL, quotas and backup scratch space. Stop optional writes and
  expand capacity before exhaustion. Never delete live data or WAL.
- At 80% of ordinary PostgreSQL slots or a lock-waiting query at least
  30 seconds old, inspect pools and blockers privately. The conservative
  cluster-wide numerator includes the sample itself and reserved users.
  Compare database bytes with prior samples and filesystem headroom.
  Escalate before remaining space falls below planned growth or the next
  backup. Do not kill transactions automatically.

Only local sampling is covered. Confirm mounts, trends, routing and
controlled threshold alerts on the intended host before acceptance.
