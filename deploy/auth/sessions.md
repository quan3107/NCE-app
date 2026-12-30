<!-- deploy/auth/sessions.md separates local session checks from gated browser acceptance. -->
# Verify password sessions over HTTPS

Use a clean checkout with locked dependencies, no dotenv files and a
fresh disposable PostgreSQL 17 database prepared as in the
[CI database job](../../.github/workflows/ci.yml). Require loopback
`nce_test`, separate runtime, job and owner URLs, roles, pg-boss and
all migrations. Verify the targets independently before enabling database
tests. Never point these commands at shared or hosted data. From `backend/`
run with OpenSSL available.

```bash
NODE_ENV=test npm run prisma:generate
NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run --no-file-parallelism \
  tests/modules/auth/auth.https.database.test.ts \
  tests/modules/auth/auth.family.database.test.ts tests/modules/auth/auth.cookies.test.ts
```

The API test trusts an ephemeral loopback certificate only for its own
requests. It uses production cookie settings, a synthetic allowed origin,
test signing keys and real PostgreSQL sessions. It forwards the scoped
cookie explicitly, simulating loss of in-memory state. The separate
[bundled browser test](../pages/browser.md) reloads the real SPA with
intercepted responses. Run both. Neither establishes hosted acceptance.

## Approved rehearsal

Keep #237 open until the [edge checks](../edge/README.md) and the hosted
browser steps pass. Use a clean profile, synthetic active student, the
approved HTTPS sibling hosts and valid certificates. No TLS overrides,
HAR files, debug logs or screen recording.

1. Sign in with the password. Require a successful login from the exact
   frontend origin, credentialed CORS and a private, non-cacheable response.
   Inspect cookie attributes in memory. Require a host-only, Secure,
   HttpOnly, SameSite=Lax `refreshToken` scoped to `/api/v1/auth` on the API
   and removal of any legacy root cookie. No refresh token in the JSON.
2. Hard reload a protected assignment with cache disabled. Require a
   successful credentialed refresh with the scoped cookie, a different
   replacement value with the same attributes and the same student and
   assignment. Confirm the browser omits the cookie from `/api/v1/me`.
   Never copy or replay the old cookie. Reuse revokes the session family.
3. Log out. Require HTTP 204 and both cookie paths cleared. Reload the
   assignment and check that the student must sign in again. Verify no
   private data returns. Stop on a wrong identity, stale session, unexpected
   redirect, network denial or throttle. Keep the gate closed. Record only
   revision, UTC time, role, route templates, status codes and outcomes.
