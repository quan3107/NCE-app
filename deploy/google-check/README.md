<!-- deploy/google-check/README.md covers the running API's OAuth destination. -->

# Verify the Google authorization destination

**Live acceptance is pending.** After hosted preflight, obtain approval for
two sign-in initiation requests to the running rehearsal API. Copy the
registered HTTPS callback from the OAuth client record independently of the
API settings. This check assumes the callback shares the API origin and
uses `/api/v1/auth/google/callback`.

Run from `backend/` with locked dependencies installed in a clean environment
with TLS verification enabled. Do not enable HTTP debug logs or pass cookies.

```bash
./node_modules/.bin/tsx scripts/deployment/probeGoogle.ts "$REGISTERED_CALLBACK"
```

The probe calls `GET /api/v1/auth/google` normally and with conflicting
forwarded host and protocol headers. Both must return HTTP 200 JSON pointing
to the Google authorization endpoint with exactly one matching `redirect_uri`.
The probe never follows an HTTP redirect or visits Google. A proxy can strip
or replace forwarded headers, so also run the direct handler regression below.
A blocked request, wrong destination or missing evidence stops acceptance.
Record only revision, environment label, UTC time and outcome. This does
not test OAuth client ownership, callback completion or an actual login.

```bash
NODE_ENV=test npm run prisma:generate
./node_modules/.bin/vitest run tests/scripts/probeGoogle.test.ts
```
