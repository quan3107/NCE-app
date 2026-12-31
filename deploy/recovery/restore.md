<!-- deploy/recovery/restore.md describes validation on a disposable PostgreSQL 17 target. -->
# Verify a database recovery point

Use only a trusted [capture](capture.md) from an independently authenticated
ledger. A malicious archive can execute SQL as owner. Reject a missing
source identity, disputed custody, unknown point, version mismatch or
clock skew. Use the same reviewed revision and PostgreSQL 17 image as
the source. Keep all evidence private. Never overwrite a database.

## Prepare an empty target

Use the local default Docker engine, a dedicated private host and a new
0700 directory outside the checkout. Generate fresh rehearsal passwords
using the [private settings procedure](../README.md#prepare-the-host).
Set `NCE_TARGET_PRIVATE` to that directory containing `settings` and
`postgres_password`. Start only a fresh PostgreSQL 17 container with a
new empty tmpfs data directory, `--network none`, no published ports, no shared
sockets and no external storage connections. Set `POSTGRES_DB=nce` and
mount only the new owner password file read-only at `/run/owner`.
Set `POSTGRES_PASSWORD_FILE=/run/owner`. Use
`--tmpfs /var/lib/postgresql/data:rw,size=1200m` for a small synthetic
fixture. Size it for the full restore and indexes with sufficient memory.
Require a trusted image, default private namespaces, disabled restart,
0600 credentials and no swap or encrypted swap. Use the default data
directory and inline WAL. The checker rejects extra mounts and verifies
the running server's resolved data and WAL directories are on tmpfs.
This target loses data when stopped. Never promote it,
mount source data or provide any provider keys.

Do not install roles, migrate or seed. Wait for TCP readiness inside the
container. Record the full container ID as `NCE_TARGET_CONTAINER` and
obtain its system identifier privately from
`SELECT system_identifier FROM pg_control_system()`. Independently
confirm the target and set `NCE_TARGET_CLUSTER` to the approved value.
Exclude other operators and writers throughout. The isolation checks reject
other client sessions and prepared transactions in **any** database because
roles and memberships are shared across the cluster. The checks sample
activity and cannot replace exclusive control. No API, application workers
or outbound mail may run. Keep `NCE_WORKERS_PAUSED=true` for any subsequent
private API checks and maintain network isolation.

## Verify

Use the same Restic input names and protected tmpfs as capture. Set
`NCE_SOURCE_CLUSTER` and the **full** snapshot ID `NCE_POINT` from the
independent record. Supply a positive `NCE_MAX_AGE_SECONDS` for this
drill. Do not assume the proposed six-hour production objective is approved.
Export these variables. Run `bash deploy/recovery/restore.sh` from the
reviewed checkout. Stop unless it exits zero and reports the age.

Before creating roles and again after restoring objects, the script
compares the archived and target database definitions using PostgreSQL
17 tools. Require identical encoding, locale provider, collation,
character classification and database owner. Use the same image and
locale libraries because an identical name alone cannot prove identical
sorting behavior across library versions.

The script verifies the archive, creates the restricted roles and request
roles **before** object restore and compares memberships, grantors and
database privileges. It retains normal owner and ACL restoration and
compares the schema's ACL blocks, including default privileges. It checks
the rehearsal marker, both DEP-04 boundary and governance probes and the
self-hosted probe. It compares every account, assignment, submission,
grade and file row with the snapshot, including keys, checksums, counts
and tombstones. Treat an unsupported role or ACL difference as a failure.
Preserve failures privately and retry only on a new empty cluster.

Record the measured age from source snapshot start to successful
comparison. At an incident calculate data loss from that timestamp to the
last possible write. Count only points with matching, independently
verified media. Before reopening, reconcile later commits, quarantine
restored credentials and mail, verify protected playback and obtain
explicit approval for handoff. This database-only result cannot release
traffic or satisfy the deployment controller by itself.

## Local evidence

On 2026-12-31 a synthetic PostgreSQL 17.12 target passed at **311 seconds**
of snapshot age. Four accounts, two assignments, two submissions, two
grades and one accepted file matched. A one-second limit, the source
identity as target, an incorrect target pin, an unknown snapshot and
reuse of the populated target all failed. A transaction-local change to
the listening draft produced a mismatch and rollback restored equality.
The stricter mount check rejected a fresh target with an extra read-only
bind before creating roles. A new tmpfs-only data target with just the
approved password bind passed at 605 seconds of snapshot age. Pointing
PGDATA elsewhere failed before role creation. The final data and WAL
checks passed on a fresh restore at 730 seconds of snapshot age. Both an
active client and a prepared transaction in `postgres` blocked the drill
before role creation. A separate clean target passed the cluster-wide
checks at a snapshot age of 939 seconds. A fresh UTF-8 target with
`C` instead of `en_US.utf8` failed before role creation. A matching
target passed at a snapshot age of 1,087 seconds. No application
or sender ran during the restore. Hosted recovery remains open.
