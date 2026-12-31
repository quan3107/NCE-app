<!-- deploy/recovery/accounts.md gates access after an isolated rehearsal restore. -->
# Quarantine and reconcile restored accounts

Keep every public route, sign-up, password reset, Google callback and
email path closed. Stop all API instances, workers and direct writers.
Require a new private PostgreSQL 17 rehearsal restore and completed
pre-change comparisons. Preserve the verified encrypted point separately.
**This operation removes all restored passwords and suspends every account,
including administrators.** It deliberately prevents an old password or
provider identity from silently restoring access. Never run it on the source.

Confirm the new target cluster identifier independently against the
approved target record. Verify the source identifier against the backup.
Use the target-only private shell from the [restore procedure](../rollback/incompatible.md#on-an-independent-target)
before any API startup. Run from the reviewed release root.

```bash
set -euo pipefail
test "$(private_database_id)" = "${database_id:?}"
rehearsal_sql -v source_cluster="${source_cluster:?}" -v target_cluster="${target_cluster:?}" \
  -f - < deploy/recovery/accounts.sql
```

Require a successful commit and no active sessions, pending reset hashes,
reset expiry times or Google link challenges. The transaction revokes all
14-day refresh families, including replaced rows. Stop on any unexpected
count or other connection. Keep the owner login separate from the app.

## Reconcile before reopening

1. Compare the immutable source inventory with independent post-snapshot
   change records through the final write cutoff. Check each user ID,
   email ownership, deletions, Google issuer and subject, role, enrollment,
   password changes, suspensions and pending approvals. Include users added
   after capture. Replay verified restrictions first. Preserve later
   deletions and suspensions. Never import old session, link or reset rows.
2. With explicit owner approval and out-of-band identity proof, reconcile
   one administrator first through the private database owner. Require
   exactly the approved ID and current role. Remove obsolete login bindings
   and restore only verified current permissions. Issue a fresh credential
   using the current password hashing policy through a protected channel.
   Recheck before activating each verified account. Keep unverifiable
   accounts suspended, including staff. Do not rerun first-admin setup.
   Keep public registration and Google provisioning closed if unresolved
   email or identity changes could recreate restricted accounts.
3. Signed NCE audio URLs have **no session ID**. Enforce a complete traffic
   block until more than 15 minutes plus clock skew after the last possible
   signing by any old or test instance. Confirm clocks and the deployed
   [token TTL](../../backend/src/modules/auth/auth.tokens.ts). If that bound
   cannot be established, obtain and record explicit owner approval for
   [signing pair rotation](../signing-keys/README.md) on all instances.
   Keep access closed until expiry is established or the approved rotation
   is complete. In either case verify old URLs fail before reopening. Check separate
   object-store link expiry and require the sender handoff independently.

## Synthetic replay check

Use a network-isolated disposable pair with identical temporary signing
keys, workers stopped and no provider credentials. Sign in as the synthetic
student. Confirm the bearer works at `GET /api/v1/me`. Create a pending
reset through a test transport or seed its SHA-256 digest and future expiry
privately. Include a Google link challenge. Capture while all three are live.
Consume the link on the source with a new password and confirm the old
session fails. Restore that earlier point on the fresh target.

Confirm the stale records exist before quarantine. Reject equal cluster
IDs. Apply quarantine twice. Require zero usable credentials, then test
with the same keys before the original tokens expire. Verify the old JWT
signature still validates but `GET /api/v1/me` returns 401. Require 401 on
refresh, 400 for the consumed reset token with a valid new password and
rejection of the old password. Reactivate only the verified test student
with a fresh password and repeat. Keep the other accounts suspended.
Never include tokens, passwords or recipient details in the evidence.
