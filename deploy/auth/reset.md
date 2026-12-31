<!-- deploy/auth/reset.md separates intercepted password recovery from controlled delivery. -->
# Check password recovery

Use a clean checkout with locked dependencies, no dotenv files and a
fresh disposable PostgreSQL 17 database prepared as in the
[CI database job](../../.github/workflows/ci.yml). Require loopback
`nce_test`, separate runtime, job and owner URLs, roles, pg-boss and
all migrations. Verify the targets independently before enabling database
tests. Never point these commands at shared or hosted data. From `backend/`
run these checks.

```bash
NODE_ENV=test npm run prisma:generate
NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run --no-file-parallelism \
  tests/modules/auth/auth.reset-mail.database.test.ts tests/modules/auth/auth.recovery.database.test.ts \
  tests/modules/auth/auth.recovery.test.ts tests/utils/rehearsalMail.test.ts
```

The local test intercepts Brevo requests, checks the recipient and primary
HTTPS destination, compares the mailed token with its stored hash and
verifies a 30-minute lifetime. It consumes the first link twice and ages
only the second link's synthetic database row. The companion tests cover
session revocation and concurrent use. No real inbox is involved.

## Approved inbox check

Keep #240 open until the gated browser and actual inbox checks succeed.
Require the [edge gate](../edge/README.md), [mail restrictions](../environments.md)
and #243 sender, outbound IP and budget checks before any fixtures.
Reserve two intended sends plus headroom for an unexpected send.
Use only an approved, disposable active
password account with an operator-controlled mailbox. Disable click
tracking and link rewriting for recovery mail. Never forward the email
or paste the link into tools. Use disposable browser profiles without
history sync, traces, screenshots or request logging.

1. Obtain explicit approval for an additional operator-controlled
   mailbox with no account. Confirm absence by approved read-only
   inspection. Verify both exact addresses pass the effective
   recipient policy under existing approval before making requests.
   If either would be blocked or cannot be verified, mark the control
   blocked. Do not widen the allowlist. From a signed-out
   profile request recovery once for that address. Require generic 200,
   zero provider events and no mail in that inbox. Reconcile again at
   the end of the approved observation window. Stop on an unexpected
   send, ambiguous outcome or rate limit.

   Establish the required signed-in sessions for the existing account.
   From a separate signed-out profile
   request recovery once at `/forgot-password`. Require a generic HTTP 200
   with the same body and browser message as the unknown-account request,
   and one delivery to the intended mailbox. Verify the approved sender.
   Compare provider and inbox evidence. A 200 alone cannot prove delivery.
2. Require a direct link on the primary HTTPS frontend at `/reset-password`
   with the token only in the fragment. Use it before expiry. Require a
   successful reset, removal of the fragment from the address bar and
   rejection of existing sessions. Reopen the original email link and try
   another reset. Require HTTP 400 and no change. Verify the original
   password fails and the new one succeeds.
3. After at least a minute request another link. Confirm one new delivery.
   Leave it unused for over 30 minutes from receipt without further
   requests, account changes or clock adjustments. Submit a different
   password through this link. Require HTTP 400, an invalid or expired
   link message and successful login with the last valid password.

Stop on a mismatch, unexpected recipient, missing delivery, rate limit
or inconclusive result. Reconcile the provider count before considering
another request. Retain only release, UTC times, synthetic role, counts,
status codes and outcomes. Remove sensitive mail and local profiles per
the approved retention policy.
