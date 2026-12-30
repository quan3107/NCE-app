<!-- deploy/rollback/failures.md exercises the failed release boundary offline. -->
# Stop failed releases

Use Node 24, Bash, OpenSSL and a local default Linux Docker Engine with
Compose and a reviewed local PostgreSQL 17 image. From a clean checkout of
the reviewed commit, build both images with the locked dependencies. Use only
a disposable machine. Do not use credentials, production settings or a remote
Docker daemon. Only synthetic keys and audio are readable by the image's
non-root user across UID mappings. Their enclosing directory remains 0700.
The preflight tests those mounts without networking. Never reuse these keys.

```bash
set -euo pipefail
api_image=$(docker --context default build --quiet -f backend/Dockerfile backend)
owner_image=$(docker --context default build --quiet -f backend/owner.Dockerfile backend)
node deploy/rollback/failures.mjs "$api_image" "$owner_image"
```

The builds need dependency access. The [drill](failures.mjs) itself pulls
nothing. Its [local helpers](failure-lab.sh) create a fresh private Compose
project and volume, synthetic settings, restricted roles, pg-boss schema,
baseline migrations and reference data. The production API must first become
healthy. The internal bridge publishes no ports. Each release attempt uses
separate controller records. Expect two stops.

1. At the controller's paused stage the built API must fail IELTS readiness
   check and exit 1 without starting a runner after the active version is
   disabled. Verify the specific startup logs privately, then restore the
   active version for the migration case. The healthy baseline runs workers
   on the internal network. In the negative case IELTS blocks startup before
   worker registration. This drill does not supply a pause switch. Verify
   paused startup separately under [worker drain](https://github.com/quan3107/NCE-app/issues/254).
2. At migration the local owner runs Prisma against that cluster over
   loopback. A temporary read-only copy of the tracked migrations includes
   one extra statement that divides by zero. Require deployment failure,
   its unfinished and unresolved ledger row, nonzero migration status naming
   that migration and the previously active IELTS version intact.

The [controller](../release/host.md) must leave the previous release record,
pending lockout and failed stage intact without calling resume or reopen.
The migration failure must also skip probes and startup. Host hooks, drain
and backup responses are simulated. Hosted traffic denial, provider effects
and real host adapter acceptance remain separate. The script tears down its
test project and volume on normal exit or test failure. After interruption,
inspect and remove only the confirmed test project and private directory.

During an approved rehearsal hold the release lock. Verify maintenance from
outside, stop writers and preserve pending state and private logs. Compare
the failed Prisma ledger entry, actual schema and data with the approved
plan. Never assume a failed migration rolled back or mark it applied just to
clear the error. Require owner review before resolving the ledger and retrying.
If writes resumed, freeze and reconcile all later commits before any restore.
Require a compatible pair or a verified post-drain restore, readiness,
approved smoke and one verified runner before reopening under supervision.
