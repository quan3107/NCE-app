<!-- deploy/rollback/failures.md exercises the failed release boundary offline. -->
# Stop failed releases

From the release root use Node 24 and the local default Docker Engine on a
disposable Linux machine. Have the reviewed PostgreSQL 17 image and an NCE
API image built locally from the trusted backend Dockerfile. Pass its full
local image ID. Never supply remote settings or a production stack.

```bash
set -eu
node deploy/rollback/failures.mjs "${api_image:?Local API image ID required}"
```

Expect two stops, first at paused readiness and then at migration. The
[controller](../release/host.md) runs against fresh private state. The first
case substitutes a loopback HTTP responder in the API image. The real Compose
health command must accept 200 and reject 503 even with a positive JSON body.
The second runs transactionally invalid DDL and DML on a fresh tmpfs cluster.
A duplicate key must abort the migration and leave the original table intact.
The cluster trusts only local socket connections inside its isolated container.
Both drills disable networking, pull nothing and publish no ports. If interrupted,
inspect only this run's containers and remove any surviving test cluster by ID.

The exercise substitutes host hooks, maintenance and backup acknowledgments.
It verifies no resume or reopen call, the previous release pointer, the pending
lockout and the failing stage. It cannot certify Cloudflare, Prisma migration
execution or actual hosted traffic isolation.

During an approved rehearsal hold the release lock. Verify maintenance from
outside, stop writers and preserve the pending record and private logs.
Inspect real migration status and the resulting schema for partial commits.
Never assume failed DDL rolled back. Keep the edge closed on uncertainty.
If any writes resumed, freeze and reconcile those commits before restoring.
Require a compatible pair or a verified post-drain restore and all readiness,
smoke and single-runner gates before clearing the pending state under supervision.
