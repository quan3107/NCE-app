<!-- deploy/classroom/files.md records local coverage and keeps hosted acceptance separate. -->
# Reconcile a file submission

For STU-05 and STU-06, use the [acceptance catalog](../../docs/e2e-user-stories.md)
and the [private transfer procedure](../storage/transfers.md).

## Local result

With the [disposable CI setup](../../.github/workflows/ci.yml) and no R2
settings, the [real browser case](../../frontend/e2e/real-backend-generic-assignments.spec.ts)
checks an empty selection, a 503 on signing, recovery after removal,
server rejection of an uncompleted file ID and an empty submissions
read. Use the browser job's synthetic seed, API command, password and
rate allowance on loopback only. Set `PLAYWRIGHT_EVIDENCE_DIR` to an
empty private temporary directory. Remove artifacts after inspection.

```bash
(cd frontend && CI=true AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS=100 npm run e2e -- real-backend-generic-assignments.spec.ts --workers=1 --retries=0 --reporter=list)
(cd frontend && npm run test:components -- tests/fileUploader*.component.test.tsx tests/genericAssignmentWorkflows.component.test.tsx)
(cd backend && NODE_ENV=test npm exec --offline -- vitest run tests/modules/files tests/modules/submissions/submissions.generic-files.test.ts)
```

For successful local transport, use Node 24.22 with the compiled backend
and no dotenv files. Require an isolated network namespace with only
loopback, no existing servers and a disposable CI database. Unset
`DIRECT_URL`, all R2 settings and `PLAYWRIGHT_R2_ENABLED`. In `frontend/`
with the same CI browser fixtures run the following separately.

```bash
NODE_ENV=test CI=true AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS=100 PLAYWRIGHT_STORAGE_FIXTURE=true \
  PLAYWRIGHT_BACKEND_COMMAND='node --experimental-test-module-mocks tests/fixtures/classroom-storage.mjs' \
  npm run e2e -- real-backend-generic-assignments.spec.ts --workers=1 --retries=0 --reporter=list
```

The [loopback fixture](../../backend/tests/fixtures/classroom-storage.mjs)
replaces the storage endpoint only. Chromium exercised upload, promotion,
PostgreSQL readback, a failed second PUT and successful retry after removal.
The first file remained ready throughout. After removing the retry, only
the first file persisted in the submission. Both owner popups and the
teacher popup fetched identical bytes from their issued locations.
Both routes rejected an enrolled classmate.
Its in-memory HTTP service does not authenticate signatures or simulate
expiry. Dispose of the entire test database and evidence after the run.

The uploader component checks use simulated requests. The backend uses synthetic
file records and in-memory storage for promotion, canonical metadata,
retries and denial of both peer reads. The separate restore-only case
needs its own fixture. The real bucket success branch did not run.

## Hosted acceptance pending

Require explicit approval for the gated release, [synthetic class](../database/fixtures.md),
mail recipients, budget and private bucket writes. Keep the peer in
Practice writing and outside Practice listening. Use the application
with a new file assignment in writing. Never run demo fixtures on this host.

1. Follow the transfer procedure. Also exercise the configured count,
   per-file and combined size limits, wrong MIME and extension, removal,
   retry and a failed second transfer. Require specific errors and no
   new completed record for rejected files. A good first file must remain
   available. Confirm busy and empty states cannot submit work.
2. Submit one known synthetic file. Compare the submitted reference after
   reload with fresh student and course teacher reads from
   `GET /api/v1/assignments/{assignmentId}/submissions`. Require one
   matching active submission, correct owner, status, timestamp and
   version. Privately compare the canonical file ID, basename, size,
   MIME and checksum to the completed record. The peer's list must omit
   this submission. The peer cannot submit another learner's reference.
3. Check both read endpoints, blocked popups, sanitized names and URL
   expiry as in the transfer procedure. Compare owner and authorized
   teacher downloads with the original bytes. Repeat selection, upload
   and retrieval on a physical phone with a separate fresh assignment.
   Confirm touch controls, progress, retry and downloaded bytes.

Record release, UTC, role, device, counts, HTTP statuses and comparison
outcomes. Stop on exposure or mismatched state. Log sanitized steps,
expected and actual results and retest outcome for defects. Exclude
files, identifiers, URLs, signatures, personal details and traces.
