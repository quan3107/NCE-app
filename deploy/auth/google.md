<!-- deploy/auth/google.md verifies gated Google sign-in and intentional linking without changing identity policy. -->
# Verify Google sign-in and linking

Use a clean checkout with locked dependencies, no dotenv files and a
fresh disposable PostgreSQL 17 database prepared as in the
[CI database job](../../.github/workflows/ci.yml). Require loopback
`nce_test`, separate runtime, job and owner URLs, roles, pg-boss and
all migrations. Verify the targets independently before enabling database
tests. Never point these commands at shared or hosted data. From `backend/`
run the following.

```bash
NODE_ENV=test npm run prisma:generate
NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run --no-file-parallelism \
  tests/modules/auth/auth.google.rehearsal.database.test.ts \
  tests/modules/auth/auth.google.link.database.test.ts \
  tests/modules/auth/auth.google.token-verification.test.ts tests/scripts/probeGoogle.test.ts
```

A local HTTP client holds the state, verifier and challenge cookies.
The rehearsal test substitutes a verified profile at the provider boundary.
It checks the authorization destination, link challenge, explicit consent,
new sign-in and restored student identity. It does not navigate to Google
or prove HTTPS cookie delivery, token exchange or the external gate.

## Approved browser check

1. Require approval for Google sign-in and the persistent link on a
   disposable password account. Use a dedicated rehearsal OAuth client,
   approved Google test user with the same verified address and an active
   synthetic student. Confirm [recipient restrictions](../environments.md)
   before creating fixtures. Never use production accounts. Record the
   original student identity and assignments privately.
2. Verify the [edge gate](../edge/README.md) on both hosts, including
   denial from outside the approved networks. Keep the tester on its
   approved egress IP. The callback is a browser navigation. Do not
   exempt it from the gate. Confirm the provider fixture is disabled.
3. Independently compare the [Google client registration](https://developers.google.com/identity/protocols/oauth2/web-server),
   configured URI and [running API probe](../google-check/README.md).
   Require exactly the approved HTTPS API origin followed by
   `/api/v1/auth/google/callback`, with no query, fragment or trailing
   slash. Keep #171 open until its own checks pass.
4. In a clean browser on the gated app choose Google sign-in. Confirm
   the provider, callback and return to the approved app's `/auth/oauth`.
   Require a link prompt for the matching address and no signed-in
   session. Cancel and check no identity was linked. Start again in the
   same profile, verify the account and enter the existing password only
   in the application link dialog. Confirm consent within five minutes.
5. Require a successful link without automatic login. Start a new Google
   sign-in. Verify the original student, role and assignments after refresh,
   a single linked identity and no duplicate user. Log out. In a fresh
   session verify the original password still works for that student.

Stop on any mismatch or throttle. Keep #238 and #216 open for their hosted
evidence. Record only revision, UTC time, role, approved origin labels,
status codes and outcomes. Never retain URLs with queries, state, codes,
tokens, challenge data, mailboxes, passwords or browser traces.
