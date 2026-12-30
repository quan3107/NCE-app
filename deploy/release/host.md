<!-- deploy/release/host.md specifies the trusted host controller and provider adapters. -->
# Rehearsal controller

The Compose adapter and worker changes are separate prerequisites. Install
the reviewed `run` (0755), `host.mjs`, `retain.mjs`, `compose.sh` (0755) and
`hooks/` in /opt/nce/release. Use Node 24, util-linux flock and a persistent
/var/lib/nce (0700). Require root ownership and no other writers throughout.
Only the fixed entry point may invoke the controller. Keep credentials
outside the installation and all provider output private.

Every release takes downtime, even with no pending SQL. This avoids having
two paths with different recovery guarantees. The nonblocking host lock
covers the entire operation. A separate exclusive pending marker survives
a lost connection, process death or reboot. Do not run any other deployments,
maintenance changes, direct writers or owner jobs during a release.

## Provision before enabling

Send exactly 202 ASCII bytes to the entry point on stdin, without a newline,
then close the pipe within five seconds. Require GNU coreutils head at
/usr/bin/head. Use `release rehearsal REVISION API_DIGEST OWNER_DIGEST`
with a 40-character commit and two distinct sha256-prefixed digests.
Require a local filesystem with durable fsync and atomic rename. Only
install regular executable adapters without symlinks or group/other writes.

The controller requires executable adapters for the actual approved environment.
There are no fallback successes. Each receives the revision, API and owner
index digests and unique attempt ID as separate arguments. Require exit zero
and empty stdout except for the exact one-line receipts below (include LF).
Use finite timeouts, fail on uncertainty and keep credentials out of argv.
The local Compose adapter additionally takes the stage name first. Install
it separately before enabling the controller. It handles `preflight`,
`drain`, `no-writers`, `migrate`, `probes`, `paused`, `resume` and `runner`.
The numbered release.stage record distinguishes repeated checks.

- `approve` must independently verify a fresh protected approval of this exact
  main revision and both image digests, reject replays and confirm the target,
  migration and lock review, provider access and recovery readiness. Return
  `release rehearsal REVISION API_DIGEST OWNER_DIGEST` only on success.
  Never echo an unverified request. Use a trusted approval service independent
  of the SSH account. This first check must be read-only.
- `stage` is the second part of the approval adapter. After the pending
  marker is durable, atomically consume the fresh approval exactly once
  and prepare the matching reviewed sources and plan before preflight.
  Freeze both release channels and [retain the verified pair](retention.md).
  The controller checks the archived release before allowing preflight.
- `maintenance-on` durably block normal traffic at the edge, including writes.
  Keep only the approved read-only smoke path. `maintenance-check` must verify
  effective denial from an otherwise allowed non-exempt client. No timed
  auto-reopen. Maintain this policy through failures and restarts.
- `capture` and `verify` take a fifth argument, a fresh post-drain challenge.
  Capture a new consistent DEP-13 recovery point, bind the snapshot identity,
  target and attempt to that challenge in private storage and return
  `captured CHALLENGE`. Independently verify that exact recovery point,
  including integrity and isolated restore checks, then return
  `verified CHALLENGE`. An old backup or a successful upload alone cannot pass.
- `smoke` must run HTTPS checks from a separate approved DEP-07 address.
  Verify TLS, target identity and fresh noncached health and read-only API
  results. Deny writes. Never allow shared workflow runner addresses.
- `maintenance-off` restores and verifies the normal restricted rehearsal
  policy only after the single active runner passes verification.

## Interrupted releases

Inspect release.pending, release.stage, release.current and private provider
records. Reconcile actual edge, database and container state before action.
A failure at the final edge transition or a missing SSH acknowledgment can
mean traffic already resumed. Account for subsequent writes. Never automatically
restore, reopen, or clear a pending marker. Recover under DEP-11 with operator
approval and the same lock. Keep acceptance open until the real adapters,
interruption handling and recovery have been demonstrated.
