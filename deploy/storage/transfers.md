<!-- deploy/storage/transfers.md separates offline file authorization from signed R2 acceptance. -->
# Verify private transfers

Run `npm exec --offline -- vitest run tests/modules/files` in `backend/`
with installed dependencies and synthetic test settings. The transfer test
uses the actual file router, application checks and SDK presigner with fake
database results, a reserved endpoint and in-memory transport. The recovery
tests cover concurrent completions and failed database inserts. These checks
cannot prove real bucket permissions, browser CORS or database isolation.

## Approved rehearsal only

Repeat [STU-05 and STU-06](../../docs/e2e-user-stories.md#stu-05--upload-and-submit-files)
using the [previous verification](../../docs/r2-storage-verification.md)
as a checklist. Never reuse its bucket or credentials. Require the gated
site, private rehearsal storage, approved synthetic accounts and explicit
permission for test writes. Stop on any target or access mismatch.

1. Use three fresh, separate sessions for the practice student, peer and
   course teacher. In a shared class use a new approved file assignment
   with both students enrolled. Keep private submission files out of the
   published assignment configuration. Use a small policy-compliant
   synthetic file with known byte count, MIME type and SHA-256.
2. Require anonymous signing to fail. As the student, use the app to
   request `POST /api/v1/files/sign`. Check the target account, jurisdiction
   and bucket, a unique owner-scoped `pending/` path, PUT, Content-Type
   and 15-minute lifetime. Send only the file and prescribed headers to
   the signed target. Never send application credentials or follow redirects.
   Verify actual browser preflight and unsigned object denial.
3. Use a controlled API client to verify the peer cannot complete that
   upload even with the same synthetic intent. Require rejection of a
   mismatched key. Do not share a signed storage URL between accounts.
   Complete the original upload as the owner with unchanged metadata
   and intent via `POST /api/v1/files/complete`. Require 201 and one
   permanent `uploads/` record. A prompt identical retry must return the
   same ID. Confirm a separate expired intent cannot complete.
4. Save and submit the file assignment, reload and compare its persisted
   reference and metadata. For each of `GET /api/v1/files/{id}/download`
   and `GET /api/v1/files/{id}/content`, require 401 anonymously, 403 for
   the peer and 200 for the owner and authorized course teacher. Require
   fresh signed GETs for the accepted key, private no-store responses
   and identical bytes. A teacher without authorized access must be denied.
5. Wait beyond five minutes. Confirm a retained synthetic GET URL is
   refused, then obtain a fresh authorized URL and compare bytes again.
   Treat signed URLs as bearer capabilities until expiry. Refusal of a
   new application request does not invalidate a previously issued URL.

Keep #225 open until live checks pass. Record revision, time, synthetic role,
response status, byte count and comparison results. Do not record keys,
signatures, secrets, tokens, raw HTTP traces or private payloads. Preserve
accepted fixtures for the separate continuity check.
