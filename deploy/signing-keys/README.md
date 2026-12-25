<!-- deploy/signing-keys/README.md covers recovery and single-pair rotation without exposing keys. -->

# Recover or rotate the API signing keys

Keep a separate RSA pair for each environment. Generate at least 2048 bits in
a private directory outside Git and all build contexts with `umask 077`.
Store the unencrypted PKCS#8 private PEM and SPKI public PEM together as a
versioned secret. Restrict the directory to the operator and grant only the
API identity read access to its mounted copy. Keep an encrypted backup off
the host with separate restricted recovery access. Record the environment,
version and public fingerprint in the release record. Never print the private
key, refresh cookie, tokens or signed URLs.

## Release and recovery

1. Keep the same secret version across application updates and rollbacks.
   On loss, restore that environment's pair from backup to a new protected
   directory. If exposure is possible, use rotation instead.
2. From that directory, compare both SHA-256 fingerprints with the trusted
   release record. Stop on any command failure or mismatch.

   ```bash
   set -eo pipefail
   openssl pkey -in jwt_private.pem -pubout -outform DER | openssl dgst -sha256
   openssl pkey -pubin -in jwt_public.pem -pubout -outform DER | openssl dgst -sha256
   ```

3. Mount both files read-only at `JWT_PRIVATE_KEY_PATH` and
   `JWT_PUBLIC_KEY_PATH`. Leave inline overrides unset. Recreate the API with
   both mounts together. The process caches keys at startup.
4. With a controlled student session, verify a still-valid access token and
   signed audio URL work before and after recovery. Check a fresh login and
   audio request. Record only outcomes and the public fingerprint.

## Deliberate replacement

Drain traffic and stop all old API processes. Prepare and back up a fresh
pair, verify its fingerprint and start every instance with the new version.
There is no overlap. Existing access tokens and signed audio URLs normally
last 15 minutes. Both stop verifying immediately on the new pair. Keep
traffic closed until the old tokens fail and renewal succeeds.

For routine rotation, submit the existing valid refresh cookie to
`POST /api/v1/auth/refresh`. Use the new access token to request
`GET /api/v1/courses/{courseId}/nce-assets/content?key=...` and play the new
URL. Reauthenticate if refresh is unavailable. After suspected compromise,
revoke affected sessions separately, require a fresh login and never restore
a suspect pair, even during application rollback. Session revocation alone
does not invalidate a signed audio URL.

Run the isolated regression from `backend/` with dependencies and Prisma
client generated. It exercises the real signing, verification, refresh and
audio location services using temporary files and simulated database records.
It cannot verify host permissions, the encrypted backup or live browser cookies.

```bash
npx vitest run tests/modules/auth/signingRecovery.test.ts
```
