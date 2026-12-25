<!-- deploy/bucket-check/README.md documents the explicit hosted storage release gate. -->

# Verify the private rehearsal bucket

**Live verification is pending.** Run this gate only after hosted preflight
and approval of the rehearsal account, jurisdiction, private bucket and
object operations. A passing health endpoint or local test does not qualify.
Confirm private access policy separately. Never point this at production.

Reserve `release-checks/` exclusively for this probe. Prevent concurrent
writers to that prefix. Inject the approved target's
[storage settings](../environments.md) in a clean, short-lived process
without shell tracing. From `backend/` with locked dependencies installed,
supply three non-secret identifiers from the independent release record.
Use `default` for the default jurisdiction.

```bash
./node_modules/.bin/tsx scripts/deployment/probeBucket.ts \
  "$APPROVED_ACCOUNT_ID" "$APPROVED_JURISDICTION" "$APPROVED_BUCKET"
```

The command checks all three identifiers before sending any request.
It creates one random object with [conditional PUT](https://developers.cloudflare.com/r2/api/s3/api/#implemented-object-level-operations),
reads it back, compares the bytes and ETag, deletes that exact key after a
confirmed create, and requires a subsequent missing-object response before
passing. Cleanup after a read error still leaves the release blocked.

Stop on any nonzero exit or interruption. An ambiguous write, lost response
or failed cleanup can leave a synthetic object. Inspect only the reserved
prefix privately and verify ownership before manual cleanup. Never bulk
delete objects. Record revision, environment label, UTC time and outcome
only. No provider access is needed for the local transport tests.

```bash
./node_modules/.bin/vitest run tests/scripts/probeBucket.test.ts
```
