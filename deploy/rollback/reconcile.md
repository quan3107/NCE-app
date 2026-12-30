<!-- deploy/rollback/reconcile.md proves acknowledged rehearsal writes survive an isolated replay. -->
# Freeze a second time before restoring

Use only a disposable private rehearsal with synthetic coursework and no
outbound delivery. Require the [ordered coursework snapshot](https://github.com/quan3107/NCE-app/issues/266)
and [isolated restore procedure](https://github.com/quan3107/NCE-app/issues/267).
This test covers append-only submissions with one revision each. It never
authorizes a restore or reopening.

## Plan while the source still exists

1. Preserve the original post-drain point and ordered evidence as `before`.
   Retain independent test-client receipts for **all** acknowledged submissions
   including the baseline scored exercise attempt. Use only submitted rows,
   no drafts or reused IDs. Keep the lesson and attempt fixed throughout.
   For this drill use exactly one submitted assignment
   and one more existing assignment without a submission. Record the first
   submission UUID and the submitted attempt UUID on commit. Retain the
   acknowledged payloads separately. After simulated activation, commit a new file,
   second submission referencing it and related grade in one transaction.
   Save its UUID on commit separately from database evidence. Use one lowercase
   UUID per line with a final newline. Real edits, multiple acknowledgments
   per ID, uncertain delivery or missing receipts need manual reconciliation.
2. Hold the release lock and maintenance again. Verify traffic denial, drain
   requests and jobs, stop the API and other writers and confirm no writers
   remain. Keep workers, email and external access disabled. Preserve the
   entire later state independently, including a new authenticated backup,
   role evidence, assets and object versions. Obtain the second ordered
   snapshot as `frozen`. Keep both points, receipts and logs private.
3. Before **any** restore, run from the reviewed checkout using Bash and Node.
   Set `plan` to a new file path inside a fresh private directory.
   Bind all inputs to the failed
   release, source cluster and both freeze times. Keep originals immutable.

```bash
set -euo pipefail
umask 077
(
  pending=$(mktemp -- "$plan.XXXXXXXX")
  trap 'rm -f -- "$pending"' EXIT
  node deploy/rollback/reconcile.mjs plan "$before" "$frozen" "$receipts" >| "$pending"
  test -s "$pending"
  ln -T -- "$pending" "$plan"
)
```

Inspect every proposed kind, ID and row digest. Expect exactly one new file,
submission and grade in this example. Review their actual contents and
relationships, ownership, parent keys, schema compatibility and protected
bytes independently. Export those exact rows with their original IDs and
timestamps from the stopped synthetic source, using PostgreSQL COPY in text
format with an explicit reviewed column order. Verify the complete export
against the plan. Require a second operator to authenticate the plan and
exports for real recovery. If any old row changed or disappeared, any receipt
is missing, or any other related state changed, stop. Preserve both versions,
resolve each conflict with the owner and create a separately reviewed replay
for that incident. Never discard later writes, guess from timestamps or use
an unconditional upsert.

## Prove the stale restore cannot pass

Restore the earlier point on an isolated new target as in the incompatible
drill. Verify the original rows, keep the API stopped and save the target
snapshot as `recovered`. Require the check below to fail for this stale
copy. Never proceed on unexpected success. Confirm that the only differences
are the planned additions.

```bash
verify_replay() {
  node deploy/rollback/reconcile.mjs verify "$before" "$frozen" "$receipts" "$plan" "$recovered"
}
cmp -s "$before" "$recovered"
node deploy/rollback/reconcile.mjs plan "$recovered" "$frozen" "$receipts" | cmp -s "$plan" -
if verify_replay; then
  echo 'Unexpected acceptance of stale records' >&2
  exit 1
fi
```

Replay only the reviewed additions in a single transaction on the isolated
target using COPY into files, submissions and grades in that order. Keep
constraints and triggers active. Require a rollback on any error or duplicate.
Capture **new** evidence, set `recovered` to it and run `verify_replay` alone.
Require success. Recheck all database probes, previous paused API readiness
and the same evidence again. Verify both assignment submission IDs, the
exercise attempt ID and their actual payloads against the independent
record. Drain the test API and confirm no
writers remain. Keep the original source closed and preserved.

The [checker](reconcile.mjs) requires unchanged assignments, lessons,
course links, exercises, media references, attempts and progress.
It requires one new grade and file per added submission and the complete
receipt ID list for this drill. It cannot authenticate its inputs, model
edits, prove file playback or reconcile other tables. For real recovery
require the full DEP-13 account, media, session and notification checks,
reviewed release pair, external smoke, single runner and supervised handoff.
