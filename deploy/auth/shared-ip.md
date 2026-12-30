<!-- deploy/auth/shared-ip.md records local limiter behavior and separates the hosted capacity gate. -->
# Verify authentication from a shared IP

Use a clean checkout with locked dependencies, no dotenv files and a
fresh disposable PostgreSQL 17 database prepared as in the
[CI database job](../../.github/workflows/ci.yml). Require loopback
`nce_test`, separate runtime, job and owner URLs, roles, pg-boss and
all migrations. Verify the targets independently before enabling database
tests. Never point these commands at shared or hosted data. From `backend/`
run the following with no other users on the database.

```bash
NODE_ENV=test npm run prisma:generate
NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run --no-file-parallelism \
  tests/modules/auth/auth.shared-ip.database.test.ts tests/modules/auth/auth.rate-limit.test.ts \
  tests/modules/auth/auth.routes.rate-limit.test.ts tests/app.connector.test.ts
```

## Local result

One API process used its production defaults, one loopback address,
100 synthetic students and two teachers. The active set comprised 48
students and both teachers with separate rotating cookies. The HTTP
test made sequential requests with a controlled limiter clock.

- All 50 valid password logins succeeded. A successful login clears its
  account failure counter, while the IP failure counter persists.
- In one refresh window 30 succeeded and 20 returned HTTP 429 with
  `AUTH_RATE_LIMITED` and a 60-second wait. All 20 recovered with the
  unconsumed cookies at the next window.
- With a fresh window and 2.4 seconds between rotations (25 per minute),
  all 50 succeeded. This leaves only five refresh requests per minute
  for other tabs, users or retries on that address.
- Five failed password attempts across five synthetic accounts caused a
  valid login for a sixth account to return 429 with a 900-second wait.
  The valid login succeeded after the simulated 15-minute lockout.

**Shared-IP throttling can interrupt legitimate sessions.** Do not
weaken protection or treat the staggered case as evidence that browsers
will naturally stagger. The counters are process-local. The test uses
low-cost fixture hashes and no actual simultaneous traffic, TLS proxy,
browser token expiry or hosting resources. The original
[X-07 load script](../../docs/performance/x07/load.mjs) uses separate
client addresses. Neither result establishes hosted capacity.

## Hosted acceptance

Leave #242 open. Require separate approval for an isolated synthetic
window, the [gated hosts](../edge/README.md) and a verified
[client address chain](../tunnel/client-ip.md). Suppress all bulk email
including retries. Never test lockouts on an address shared with real
users. Do not manufacture forwarding headers, restart the API to clear
state, bypass the gate or change limits to pass.

Verify valid login, reload, refresh rotation and logout for controlled
accounts sharing a known egress, with a separate approved control address.
Compare the API and edge results. Record only revision, UTC window,
address labels, active counts, aggregate statuses, retry delays, recovery
and unexpected sign-outs. Exclude cookies, credentials, IPs and identities.
Stop on cross-user data, lost sessions or unexplained denial. Respect
retry delays. Leave simultaneous bursts, full-duration refreshes and
throughput measurement to the approved DEP-16 workload.
