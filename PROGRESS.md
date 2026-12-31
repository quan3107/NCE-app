<!--
File: PROGRESS.md
Purpose: Track current high-level progress for the English education app by project area.
Why: A concise live log keeps recent backend and frontend status easy to review.
-->

# Progress Log

Earlier entries are archived by area in
[`docs/progress/backend-before-review-fixes-2026-07-24.md`](docs/progress/backend-before-review-fixes-2026-07-24.md)
and
[`docs/progress/frontend-before-review-fixes-2026-07-24.md`](docs/progress/frontend-before-review-fixes-2026-07-24.md).

## Backend

- **2026-12-31 Local DEP-16 results (UTC).** [Both windows](deploy/workload/results.md) kept 50 users active each minute with zero unexpected errors. The hour included 70,101 requests and 200 rotations. The five-minute API p95 exceeded both October measurements. Hosted checks and target approval remain open.

- **2026-12-31 Burst checks.** Added [isolated file, CSV and deadline waves](deploy/workload/burst.md) with dedicated storage approval, grade checks and file reconciliation. All 39 local tests passed. Keep live R2 and external measurements open.

- **2026-12-31 Shared address.** Added [bounded refresh and login recovery checks](deploy/workload/shared.md) using a dedicated synthetic address, normal limits and real waits. The local suite passed 37 checks. Hosted verification remains open.

- **2026-12-31 Paced workload.** Added [separate comparison and soak runs](deploy/workload/paced.md) with X-07 pacing, staggered renewal, per-minute participation and private Linux resource sampling. Thirty local checks passed. Record measured results separately and keep hosted acceptance open.

- **2026-12-31 Workload sessions.** Checked all 50 synthetic identities over isolated HTTPS, two rotations each for a student and teacher and denials for a classmate and unrelated teacher. See [runner preflight](deploy/workload/sessions.md). Hosted address and TLS evidence remains open.

- **2026-12-31 Workload fixture.** [DEP-16 host checks](deploy/workload/README.md) use a disposable X-07 fixture, independent credentials and separate host reconciliation. PostgreSQL 17 matched all 87 migrations, 4,800 historical submissions and 3,400 grades. Worker delivery stayed paused. Hosted evidence remains open.

- **2026-12-31 [Classroom access](deploy/classroom/README.md).** Verified one Google session family per role locally. Chromium checked intercepted recovery, refresh rejection, reuse denial and replacement login. All 11 recovery database cases passed, including expired links and revocation of two rotated sessions and one unrotated session. Hosted Google and inbox checks remain open.

- **2026-12-31 Encrypted capture.** The [PostgreSQL 17 drill](deploy/recovery/capture.md) uses a shared snapshot for the dump, cluster role evidence and row fingerprints. Restic restored the synthetic bundle locally. Hosted custody remains open.

- **2026-12-31 External readiness.** The [offline probe tests](deploy/monitor/readiness.md) cover challenges, stale readiness, timeout and denial. External IP and alert delivery remain open.

- **2026-12-31 [Official grades](deploy/classroom/grades.md).** #325 checks the locked assignment maximum before writing conventional grades. PostgreSQL 17 preserved all 13 existing test grades through the precision migration. Direct over-limit requests failed, including an edit to a valid grade. Verified 60/75, 1,234.56 and 10,000 points, rubric feedback, explicit zero and missing scores. The peer got 404 and an empty batch. Hosted verification remains open.

- **2026-12-31 termination signals** Both SIGINT and SIGTERM passed [shutdown sequencing](backend/tests/server.test.ts) with HTTP, job drain and Prisma completion held separately. The existing pg-boss drain checks also passed. Hosted checks remain open.

- **2026-12-30 release CI** Verified the [manual rehearsal gate](.github/workflows/rehearsal.yml) against main push results and simulated failures. Hosted dispatch and approval remain open.

- **2026-12-30 HTTPS sessions** Verified [password session rotation and logout](deploy/auth/sessions.md) with local TLS and disposable PostgreSQL. Gated browser acceptance remains open.

- **2026-12-31 [Submission files](deploy/classroom/files.md).** 24 synthetic backend checks passed. The separate restore fixture was skipped. Real bucket transfers and byte comparisons remain open.

- **2026-12-30 private storage** Added [opt-in R2 mounts](deploy/storage/README.md) for the API. The offline and tunnel-only configurations still omit storage credentials. Local configuration and transport checks passed. Real bucket isolation and access remain pending.

- **2026-12-31 [Lesson progress](deploy/classroom/lessons.md).** Local PostgreSQL recorded five submissions, one draft and two progress rows. The same lesson in a second course stayed untouched. Early completion and outsider access failed. The controller rejected expired playback before file lookup with a simulated clock. Hosted verification remains open.

- **2026-12-30 release images** Tested [commit-based publication](deploy/release/images.md) and dual-platform verification with registry doubles. Live pulls remain open.

- **2026-12-31 Resource monitoring.** Three [resource tests](deploy/monitor/resources.md) passed. The local Linux and disposable PostgreSQL 17 sample emitted only aggregate metrics and fixed labels. Wrong cluster and simulated post-output database failure were rejected. Reserved blocks were excluded and a real lock wait cleared after release. Hosted sizing, installation and alert delivery remain open.

- **2026-12-31 [IELTS attempts](deploy/classroom/ielts.md).** PostgreSQL and API checks passed for all four drafts, submissions, objective scores and peer isolation. Speaking used file rows without bytes. Hosted evidence remains open.

- **2026-12-31 Backup schedule.** Verified [systemd configuration and retention](deploy/recovery/schedule.md) locally. A failed capture produced the fixed alert in simulation. Restic retained the latest 8 of 11 snapshots and pruned 11,560,462 bytes to 8,405,469. Timer activation, operator delivery and independent off-account storage remain open. The six-hour objective awaits approval.

- **2026-12-31 deadline retries** The [scheduler interruption test](backend/tests/jobs/deadlineRecovery.database.test.ts) stopped after the first assignment committed both channels. Two retries preserved its IDs and produced four unique queue entries across two assignments on PostgreSQL 17. Hosted checks remain open.

- **2026-12-30 private API responses** Applied `private, no-store` across `/api/v1`, including parser errors, authenticated JSON and signed audio. Local HTTP tests verified full and partial playback and denied repeats. Edge cache checks remain open.

- **2026-12-31 [Classroom delivery](deploy/classroom/notifications.md).** 23 checks passed in the isolated delivery suite. The muted learner received only the announcement. The removed learner's queued messages were suppressed. Live scheduler and inbox checks remain open.

- **2026-12-30 Google sign-in** Verified [explicit linking and a fresh login](deploy/auth/google.md) with a synthetic profile and disposable PostgreSQL. Provider and gate checks remain open.

- **2026-12-30 release SSH** Exercised the [restricted command](deploy/release/transport.md) with local doubles. Hosted Access, key and tunnel checks remain open.

- **2026-12-31 Background monitoring.** [Local checks](deploy/monitor/background.md) flagged missing schedules, overdue retries, expired leases, failed jobs and stranded mail and AI work on disposable PostgreSQL 17 with the installed pg-boss schema and synthetic application tables. Future retries stayed quiet. Synthetic backup age and stale evidence tests passed. Six SQL checks verified read receipts leave stall timing intact and a manual resend starts a new five-minute interval. Hosted evidence and alerting remain open.

- **2026-12-30 Google returns** Restricted [application redirects](deploy/auth/google.md) to the configured frontend callback path. Verified local rejection and successful, linking and error returns. Hosted checks remain open.

- **2026-12-31 Isolated database restore.** The [PostgreSQL 17 rehearsal](deploy/recovery/restore.md) passed at snapshot age 730 seconds with data and WAL on tmpfs. Roles, grantors, settings, ACLs, all three probes and all five record groups matched. Stale points, extra mounts, misplaced PGDATA, wrong pins and populated targets failed. Hosted recovery remains open.

- **2026-12-31 retention recovery** The [interrupted cleanup test](backend/tests/jobs/retentionRecovery.database.test.ts) preserved the first committed deletion, completed the remaining session and notification work on retry, and left both recent rows unchanged. Hosted checks remain open.

- **2026-12-30 protected practice audio** Both [rehearsal lessons](deploy/database/fixtures.md#check-protected-playback) returned byte-identical Ogg audio and HTTP 206 ranges for an enrolled student. Both streams decoded. The peer received 403 and anonymous requests received 401. Missing and mismatched recordings rolled back initialization.

- **2026-12-30 worker drain** Tested paused HTTP startup, disconnected requests, interrupted gzip bodies, password reset cleanup and worker startup. On isolated PostgreSQL 17 a blocked pg-boss fetch spanned SIGTERM. The runner finished the newly visible job, exited zero and left no writers. Hosted drain evidence remains open.

- **2026-12-31 Provider monitoring.** [Synthetic budget tests](deploy/monitor/budget.md) verified 80% warnings for current and next-period R2 storage, both operation classes and daily mail. A 12 GB recovery copy on day 30 triggered the next-period warning. Live usage and Oracle notice delivery remain open.

- **2026-12-30 proxy trust** Verified the actual registration limiter with an isolated connector address, conflicting forwarding claims, two clients and an untrusted peer. [Live client checks](deploy/tunnel/client-ip.md) remain pending.

- **2026-12-30 recovery mail** Verified [intercepted reset mail](deploy/auth/reset.md), token lifetime, single use and expiry against disposable PostgreSQL. Real inbox checks remain open.

- **2026-12-31 Restored credentials.** The [isolated account drill](deploy/recovery/accounts.md) suspended four accounts and cleared all live sessions, reset credentials and Google challenges. With unchanged signing keys, old bearer and refresh requests returned 401 and reset replay returned 400, even after one synthetic readmission. Hosted identity reconciliation and signed URL expiry or rotation remain open.

- **2026-12-31 Interrupted email recovery.** The [database test](backend/tests/jobs/sendingRecovery.database.test.ts) holds the first send through lease expiry and verifies repeated passes and a late response leave the message for [manual reconciliation](deploy/auth/brevo.md#interrupted-notification-delivery). No provider contacted. Hosted verification remains open.

- **2026-12-30 release sequencing** Simulated [host operations](deploy/release/host.md) and interruptions at every stage. Provider hooks and live recovery remain open.

- **2026-12-31 Host maintenance.** [Local checks](deploy/monitor/maintenance.md) exercised synthetic Docker log rollover, rendered limits and application redaction. Ubuntu updates, external logs and live rotation remain unverified.

- **2026-12-30 private transfers** Verified the file router and SDK presigner with synthetic bytes, mocked data access and in-memory object operations. [Real transfers and access checks](deploy/storage/transfers.md) remain pending.

- **2026-12-30 release activation** Ran [Compose release stages](deploy/release/compose.md) on isolated PostgreSQL 17, including an upgrade from 83 to 86 migrations, clean drain, all probes, paused readiness and fresh job completion. Hosted activation remains open.

- **2026-12-30 rehearsal coursework** The [class fixture](deploy/database/fixtures.md#verify-the-coursework) adds two courses, five enrollments, a listening draft and two graded submissions. A forced failure on the final assignment rolled back the entire class on isolated PostgreSQL 17.11.

- **2026-12-31 Restored mail.** In the [PostgreSQL 17 rehearsal](deploy/recovery/mail.md), equal source and target IDs failed. Two passes held three emails without retries or sends and preserved sent and in-app controls. The held grade resend test returned 409. Fifteen receipt cases passed. An empty queue allowed two duplicate reminders until both missing keys were restored. Live provider evidence and old-sender fencing remain open.

- **2026-12-31 Crash and reboot rehearsal.** The [expanded Ubuntu run](deploy/README.md#crash-and-reboot-with-committed-coursework) on `c610b108` recovered automatically after an API crash and one approved guest reboot. All eight table hashes, including the listening draft’s instructions, the committed marker and both protected audio files matched at every checkpoint. Two fresh notification jobs completed within 69 seconds of the crash and 47 seconds of the reboot request. Hosted Tunnel and object checks remain open.

- **2026-12-30 classroom mail** Verified [announcement and reminder delivery](deploy/auth/classroom.md) through the local queue with intercepted mail, including suppression after removal. Live scheduling and delivery remain open.

- **2026-12-30 rehearsal workflow** Passed the [offline release handoff](deploy/release/README.md), including smoke failure. Protected approvals, publication and hosted activation remain open.

- **2026-12-30 speaking persistence** Verified three recording UUIDs through draft creation, metadata lookup, reload and submission with [in-memory storage](deploy/storage/media.md). Hosted persistence remains open.

- **2026-12-30 rollback inventory** Verified [release retention](deploy/release/retention.md) against missing, mismatched and damaged synthetic archives. Provider retention remains open.

- **2026-12-31 Media recovery.** The [isolated exercise](deploy/recovery/media.md) restored a missing lesson and accepted listening object from a separate encrypted copy. Both decoded. A wrong key changed the digest before signing. After a local bucket change, authorized downloads matched and peer and anonymous lookups failed. Live R2, browser playback and independent off-account custody remain open.

- **2026-12-31 Node 20 shutdown coverage.** The [signal](backend/tests/server.test.ts) and worker drain tests now use a [portable promise helper](backend/tests/setup/deferred.ts) on both Node 20 and 24. Runtime behavior is unchanged.

- **2026-12-30 application logs** Pino emits approved event labels, methods and operational counters. Synthetic markers in HTTP requests, parser errors, nested errors and direct messages stayed out of captured output. Connector and edge logs need separate checks.

- **2026-12-30 release failures** Exercised [two isolated failure cases](deploy/rollback/failures.md) with the built API, Prisma owner image and PostgreSQL 17. Require failed IELTS startup and a failed migration ledger entry, pending state and no resume or reopen. Hosted evidence remains open.

- **2026-12-30 shared-IP authentication** [Observed throttling](deploy/auth/shared-ip.md) for 20 of 50 same-window refreshes and a valid login after five failures. All staggered refreshes passed locally. Hosted timing remains open.

- **2026-12-30 edge access checks** The [synthetic rule check](deploy/edge/README.md) covered both hosts, two approved IPs, the monitor exception and outside traffic. Live rule enforcement, privacy, cache and load evidence remain pending.

- **2026-12-30 compatible recovery** Verified [compatible rollback](deploy/rollback/compatible.md) with 112 restored static files and a pinned paused API after adding an index. All three probes passed. A changed exercise score or missing audio link failed comparison. Verified legacy manifest ordering against the retained digest. Hosted checks remain open.

- **2026-12-30 storage continuity** Added an [API replacement comparison](deploy/storage/continuity.md) for five R2 references and both lesson recordings. Synthetic snapshots caught changed, missing and mismatched evidence. Actual replacement remains open.

- **2026-12-30 synthetic accounts** The [guarded rehearsal job](deploy/database/fixtures.md) created one teacher and two students on isolated PostgreSQL 17.11. Mismatched targets, an unapproved list, administrator password reuse, a last-account collision and replay failed without partial inserts. Hosted use still requires DEP-09 controls.

- **2026-12-30 isolated recovery** Verified [a post-drain restore](deploy/rollback/incompatible.md) to a fresh PostgreSQL 17 project. Changing only a submitted exercise score or renaming a grade column failed comparison. Restored roles, coursework and recording references matched. Three probes and paused API readiness passed. DEP-13 and hosted recovery remain open.

- **2026-12-30 mail approval** Verified the [sender, recipient and daily budget check](deploy/auth/brevo.md) offline. Provider verification and outbound IP acceptance remain open before fixtures.

- **2026-12-30 later commits** The [isolated replay](deploy/rollback/reconcile.md) rejected a stale restore and duplicate replay. Both assignment receipts, the scored exercise receipt, grades, files and progress matched after replay and paused startup. Real promotion remains open.

- **2026-12-30 initial administrator** The [one-time owner job](deploy/database/administrator.md) rejected the wrong cluster and repeat attempts on private PostgreSQL 17.11. Two simultaneous runs created one active administrator. Self-registration remains limited to students and teachers.

- **2026-12-30 hosted CORS** The [offline preflight](deploy/preflight/README.md) now requires the approved origins as its sixth argument. Verified grant and denial headers and primary-origin email links locally. Live browser verification remains open.

- **2026-12-30 staging lifecycle** Verified the [two-day pending rule](deploy/storage/lifecycle.md) against the generated staging and permanent keys and upload lifetimes. No bucket changes. Actual expiration and accepted-file survival remain open.

- **2026-12-29 private database initialization** Replayed [86 migrations](deploy/database/migrate.md) on isolated PostgreSQL 17.11 with the separate Node 24 owner image. Exact history, both schema diffs and all three database probes passed. [Reference replay](deploy/database/reference.md) preserved 22 table snapshots and customized CMS, navigation and IELTS values. Runtime readiness failed with IELTS disabled and passed after seeding. No database port was published. Hosted firewall and external reachability checks remain open.

- **2026-12-30 tunnel overlay** Rendered the [opt-in connector](deploy/tunnel/README.md) with synthetic settings. The private baseline remains offline. The hosted overlay pins the connector address and keeps PostgreSQL internal. Connection, firewall, log and reboot checks remain open.

- **2026-12-30 R2 usage** Added an [offline Standard allowance report](deploy/storage/usage.md) with synthetic threshold and incomplete-period checks. Actual account measurements remain open.

- **2026-12-25 hosted settings** Added the [offline preflight](deploy/preflight/README.md) for production mode, owner isolation, database identities, RSA files, audio access, Google registration and private R2 settings. Synthetic checks do not establish hosted readiness. Live storage and Google verification remain open.

- **2026-12-30 rehearsal email** The shared password reset and notification transport now checks [approved recipients](deploy/environments.md#before-creating-rehearsal-accounts) before sending. The offline tests used a fake provider. Hosted sender, IP and delivery checks remain open.

- **2026-12-25 environment isolation** Documented [configuration ownership](deploy/environments.md) for local, offline and hosted use. Git now ignores environment overrides and the local JWT key directory while retaining both backend example files.

- **2026-12-30 listening verification** The [recording procedure](deploy/database/listening.md) covers the private upload, teacher attachment and student playback checks. Local API tests with a synthetic file ID confirmed draft isolation, persistence, hidden answer keys and peer denial. Live R2 and browser playback remain open.

- **2026-12-25 private Compose rehearsal** Tested [startup and recovery](deploy/README.md) at `05a61d35` on a fresh Ubuntu 24.04 AMD64 guest with PostgreSQL 17.12 and Node.js 24.24.0. Missing active IELTS configuration blocked startup. Both containers recovered automatically within 16 seconds of a supervised guest reboot. HTTP health, new pg-boss completions, private database access, the SQL marker and read-only audio checksum passed. Formal acceptance still requires environment and owner bootstrap verification.

- **2026-12-25 backend image platforms** At `1edefeac3032f8c2946364df4c9b469ec324fa2d`, `node backend/scripts/verifyImagePlatforms.mjs` built and verified native `linux/amd64` (`x64`) and emulated `linux/arm64` (`arm64`) on Linux x64. Both passed image metadata and history checks. Offline runs verified Node.js 24.24.0, non-root execution, runtime files and exclusions, generated Prisma, native bcrypt, pg-boss import and exit 1 on missing configuration. Database readiness, worker execution and publishing remain out of scope.

- **2026-12-25 production image** Built the Node.js 24 API image locally on Linux AMD64. Offline checks verified non-root execution, Prisma and bcrypt, API and pg-boss imports, and rejection of missing configuration. ARM64, database readiness and worker execution remain separate checks.

- **2026-12-24 deployment planning** Updated the [deployment stories](docs/deployment-user-stories.md) with self-hosted PostgreSQL prerequisites, worker shutdown, rollback and restore checks, and a hosted X-07 test plan. Production starts with a fresh database. No runtime changes or deployments.

- **2026-12-24 CI runtime** Removed 23 redundant checks, including assertions about workflow and test source. Each supplemental demo fixture still exercises the npm and direct entrypoints. Review restored four focused unit checks for owner commands, seed shutdown, transaction locking and migration modes, plus a rollback-only PostgreSQL check for NCE lesson replay. The owner launcher test now checks that the child receives no implicit demo confirmation. The two suites now build the server and migrate PostgreSQL on independent runners. Database test files still run serially to avoid lock conflicts. Each suite caches the dependencies it installs. PostgreSQL startup failures retain logs through diagnosis. All 86 migrations, both schema comparisons, role and integrity probes, lint and build passed. Updating the mysql2 override to 3.25.0 cleared the high-severity audit gate with Prisma unchanged at 7.9.0.

- **2026-12-15** Removed README assertions from database tests. The role, migration, seed and runbook checks remain. All 1,221 backend tests passed across local runs without the READMEs. The environment defaults ran separately and two database test files passed when rerun serially after parallel timeouts.

- **2026-12-11 CI dependency advisory repair:** Updated locked backend dependencies `body-parser` (2.3.0 -> 2.4.0), `cross-spawn` (7.0.6 -> 7.1.2), `vite` (8.0.16 -> 8.4.2), `zod` (4.4.3 -> 4.6.7), and added an `effect` override (`3.22.6`, from `3.20.0`) in `backend/package.json` to keep Prisma at `7.9.0` while clearing the `effect` ReDoS advisory. Clean locked install, `npm audit --audit-level=high` (0 high/critical; 12 moderate remain), lint, build, `prisma:validate`, OpenAPI validation, and 1,132 available tests (90 skipped) pass.

- **2026-10-21 measured performance baseline:** Fresh isolated production API/PostgreSQL rehearsal at 100 students/50 paced accounts: 5,886 requests, 2,727 activities in five minutes, zero unexpected errors, request p95/p99 37.4/54.5 ms and draft-save p95 45.5 ms. All 48 drafts, 3,400 grades, complete pagination and four Reading configs verified; 86 deployed migrations and runtime/schema probes pass. Historical container/user edits preserved; new services stopped with database/evidence retained. Current comparison and environment differences: `docs/performance/x07/baseline-20261021/README.md`. No application change or release SLO/PASS claim.

- **2026-10-21 current-state assessment:** Added `docs/project-state-report-2026-10-21.md`. Fresh lint/build, OpenAPI, 86-migration Git-history verification and 1,132 available tests pass (90 skipped). Current npm audit reports one high/four moderate backend dependency entries; broad formatting reports 746 files. No database/provider operations or backend implementation changes; existing local edits are preserved.

- **2026-10-06 dependency advisory repair:** Updated only locked proxy-addr 2.0.7 → 2.0.8 and source-map-js 1.2.1 → 1.2.2 within existing dependency ranges. Reproduced the old mapped-subnet trust bypass and acceptance of oversized indexed-map offsets; patched boundary checks reject malicious subnets, invalid/nested offsets and preserve legitimate proxy forwarding/source maps. Added ten regression cases. Clean locked install, installed dependency-tree verification, high-threshold audit (zero high/critical; four moderate remain), lint, type/build and 1,132 available tests pass (90 database/environment-gated skips). Proxy configuration and legitimate request/rate-limit contracts are preserved. PR CI is verified on the pushed head separately; unrelated local edits are preserved.

- **2026-10-05 CI audit repair:** Updated the brace-expansion override/lock to 5.0.12 and removed unused nodemon, eliminating its unpatched braces/chokidar dependency path while preserving the existing `tsx watch` development command. Clean locked install, high-threshold audit (zero high/critical; four moderate remain), lint, type/build and 1,122 available tests pass (90 database/environment-gated skips). Patched brace expansion handles two published nested-pattern attack shapes and normal glob expansion. GitGuardian incident #37870331 matches the `X07-$` source template in runtime-random disposable credential generation, not a credential value; classified through its supported “Not a secret (false positive)” incident action, with scanning/history preserved and no harness code change. PR checks verify the published head separately. Existing documentation/root-lockfile edits are preserved.

- **2026-10-05 pagination review:** Fixed assignment-summary omission when a page-boundary assignment is soft-deleted: authorize the anchor within an accessible active course, retain native timestamp/ID cursor ordering, exclude only the boundary ID and keep totals independent of the cursor. Real PostgreSQL regressions reproduced the old omission for owner/co-teacher and now verify complete continuation, no duplicates, microsecond/equal-timestamp ordering, active anchors and foreign/missing/revoked-access rejection; admin course scope is retained. Twelve focused tests pass, including four database tests; backend lint, type/build, formatting, OpenAPI and 1,122 available suite tests pass (90 environment-gated skips, including the four database cases separately executed). Fixtures roll back; retained launch data and pre-existing edits are preserved. No performance rerun, commit or push; see `docs/e2e-x07-performance-fixes.md`.

- **2026-10-05:** At the user's request, adopted the verified October 1 X-07 production API workload as the current comparison baseline: 100-student fixture, 50 paced accounts, request p95/p99 34.9/51.9 ms, zero unexpected errors, draft-save p95 40.3 ms and teacher dashboard activity p95 68.9 ms. Retained raw summaries and original measurement provenance; no new run or API change. Approved targets and required device/storage evidence still gate full acceptance. See `docs/e2e-x07-performance-fixes.md`.

- **2026-10-01:** Completed authorized X-07 staff aggregate counts, bounded assignment/submission summaries and direct full-detail reads, preserving course scopes and complete counts. Grade lists use up to 100 IDs per batch with existing official/provisional visibility rules. Real disposable API/PostgreSQL checks verify every teacher/admin record, count/detail parity, learner privacy, batch/individual grade parity and graded-cursor continuity. Fixed the demonstrated skip when a pending cursor row is graded between requests. No schema/dependency change. OpenAPI and focused regressions pass; final 100-student/50-session workload evidence is recorded separately in `docs/e2e-x07-performance-fixes.md`. Existing uncommitted work and DG-07 docs are preserved; full X-07 acceptance remains blocked on approved targets/device/storage evidence.

- **2026-10-01 verification:** Final production API rehearsal with the retained 100-student fixture and 50 paced accounts completed 5,874 requests/2,722 activities in five minutes, zero unexpected errors, request p95/p99 34.9/51.9 ms, draft-save p95 40.3 ms and teacher dashboard activity p95 68.9 ms (baseline 803.1 ms). Transfer fell from 227.1 MB to 114.8 MB. All 48 drafts, grades/config integrity and complete record pagination pass; local storage remains unconfigured. Evidence and shared-machine/sample-size limits: `docs/e2e-x07-performance-fixes.md`.

- **2026-10-01 checks:** Backend lint, production build and 1,120 tests pass (86 environment-gated skips), along with focused formatting and OpenAPI validation. Cleanup preserves task evidence/database and the separate DG-07 rehearsal.

- **2026-09-26:** Measured X-07 with the actual compiled production API and disposable PostgreSQL 17/86 migrations using the normal runtime role and ten-connection pool. The launch fixture has 100 students, four courses, 120 assignments and 4,800 historical submissions plus 48 drafts. Fifty distinct paced accounts completed a 30-second ramp, 60-second warmup and five-minute workload: 6,274 requests, 20.913 requests/s, p50/p95/p99 42.8/95.5/128.8 ms, zero unexpected errors; draft-save p95 was 126.3 ms and teacher dashboard activity p95 803.1 ms. Populated scoped pages, disjoint 100-row cursor pages, 48 persisted drafts and unchanged Reading configs were verified. Local signing correctly returned 503 with no stored files; hosted storage transfer was excluded. Both builds passed, no application/schema changes or hosted load. Measurements and proposed targets do not establish release PASS: `docs/e2e-x07-performance-verification.md`.

- **2026-09-23:** Added role-scoped, 100-row cursor pages for accessible assignments and submissions, preserving learner answer/sample filtering and speaking recording metadata. All 1,108 backend tests pass (86 environment-gated skips), plus lint, build, and OpenAPI validation. Browser verification used controlled local API fixtures because the configured database is hosted.

- **2026-09-22:** Fixed Google issuer compatibility for existing identities and linking proofs: normalize only Google's two trusted spellings, canonicalize new writes, and check both aliases for email conflicts. Both-direction regressions, untrusted issuer/ownership denials, 1,100 backend tests, 22 PostgreSQL linking tests, lint, and build pass. Fresh real Google OAuth verified legacy stored-issuer login. Evidence: `docs/e2e-google-account-linking-verification.md`.

- **2026-09-22:** Implemented DG-03 password-confirmed Google linking with expiring browser-bound proofs, atomic consumption, shared password rate limits, and account/identity conflict checks. Real Google OAuth plus Browser/API/PostgreSQL verified linking, data preservation, both login methods, cancellation, incorrect password, expiry, status denial, and conflicts. Backend checks and 29 database auth tests pass; 84 migrations, schema governance, and OpenAPI pass. Evidence: `docs/e2e-google-account-linking-verification.md`.

- **2026-09-22:** DG-03 account linking approved: a matching verified Google email may link to the existing password account only after explicit consent and verification of that account's password. Preserve account data and existing status restrictions. Ready for implementation; verification pending. DG-02 and DG-07 remain decision-gated.

- **2026-09-22:** Implemented DG-06 deadlines, grade-preserving replacements, dual-channel reminders and course muting. Review fixes require the reviewed version under lock, reject stale AI decisions, and recover scoring/notification failures on identical retries with durable deduplication. Real API/PostgreSQL checks (8), 82 migration history/replay/schema checks, governance, OpenAPI, lint/build, and 1,092 tests pass. Controlled email receipt confirmed. Evidence: `docs/e2e-deadlines-reminders-verification.md`.

- **2026-09-22:** Fixed the announcement database test's CI-only role assumption: inspect effective Data API privileges instead of switching to `authenticated`, which the restricted migration owner cannot assume. PostgreSQL 17 verification reproduced CI's `SET FALSE` membership, confirmed denial, and detected a deliberately granted privilege; focused lint/formatting pass. Runtime permissions remain unchanged.

- **2026-09-22:** Implemented DG-05 course announcement persistence, owner/co-teacher authorization, admin deletion, idempotent publication, and atomic in-app/email fan-out to current students. Revocation checks and uncertain-email quarantine prevent unauthorized reads and blind duplicate delivery. Real PostgreSQL/API checks, all 80 migration replay/history/schema checks, OpenAPI, lint/build, and delivery regressions pass. Brevo accepted the controlled retry; the recipient confirmed inbox delivery with a screenshot. Evidence: `docs/e2e-announcements-verification.md`.

- **2026-09-22:** DG-05 audience and delivery confirmed: all currently enrolled students receive both in-app and email notifications. Together with the confirmed teacher/admin permissions, the story is ready for implementation; verification is pending.

- **2026-09-22:** Recorded DG-05 permissions: teachers may create/edit/delete announcements for their respective courses; admins may delete any announcement. Audience and notification delivery decisions, implementation, and verification remain pending.

- **2026-09-22:** Recorded the user's decision to defer DG-04 general course quizzes from the current release. No backend implementation changes; five stories still await product decisions.

- **2026-09-21:** Verified the recovery navigation follow-up against the actual API and disposable PostgreSQL. An account row lock held the reset pending until Browser navigation completed; releasing it produced HTTP 200, a changed password, and a consumed token. No backend application change or acceptance-response mock was used.

- **2026-09-21:** Implemented DG-01 using Brevo, hashed single-use 30-minute reset tokens, generic responses, recipient/IP limits, and atomic password/token/all-session changes. Real HTTP and 13 PostgreSQL recovery/session tests verify expiry, reuse, password policy, old/new login, rollback, and concurrent login/refresh revocation. Backend lint/build, 1,090 tests, all 79 migration replay/history/schema checks, and OpenAPI pass. After API-key reactivation and sending-IP authorization, Brevo accepted the real Browser retry and the controlled recipient confirmed email receipt. The user completed the emailed-link reset; real API checks confirmed token consumption, old-password rejection, emailed-token reuse rejection, and revocation of both still-unexpired saved access/refresh sessions. DG-01 passes. All implementation-head PR checks passed. Evidence: `docs/e2e-password-recovery-verification.md`.

- **2026-09-21:** Recorded DG-01 password recovery decisions: reuse Brevo, expire reset links after 30 minutes, and revoke all existing sessions after a successful reset. Implementation and verification remain pending.

- **2026-09-21:** No backend changes for the teacher dashboard grading-link fix.

- **2026-09-21:** Reverified review fixes using real API/PostgreSQL/R2: explicit audio/image removal saved null media IDs after partial success, delayed assignment completion preserved the returned local draft, and keyboard Reading reorder persisted 2/1/3. Removed review triggers and two exact storage fixtures; no backend application changes.

- **2026-09-21:** Verified X-03 against the real local API, disposable PostgreSQL and real R2. Controlled delays covered registration/contact/assignment/submission/grade/preferences/CMS/settings; SQL confirmed single results and revoked late-registration sessions. Concurrent file completion returned one ID; an induced assignment failure retained uploaded audio for retry. No backend application changes. Evidence: `docs/e2e-mutation-accessibility-verification.md`.

- **2026-09-21:** Fixed inconsistent official-grade demo submission statuses and added an idempotent migration repairing active historical records. Real PostgreSQL/HTTP verified seed status, atomic teacher posts, server-calculated IELTS bands, ownership/deleted-record boundaries and migration replay. 1,085 standard tests plus the enabled migration regression pass; lint/build pass. STU-14 PASS; evidence: `docs/e2e-student-grades-verification.md`.

- **2026-09-21:** Completed OPS-05/07/08/10/15/16 with real PostgreSQL/API verification: added admin-only paginated delivery metadata, mapped duplicate user creation to 409, and made homepage aggregates exclude deleted rows and avoid invented empty averages. Verified actual worker delivery, recipient privacy, role denials, equal-value settings CAS/audit semantics, all audit filters, and atomic aggregation failure. All 77 migrations applied locally; 1,085 backend tests pass (40 existing skips), lint/build and OpenAPI validation pass. Evidence: `docs/e2e-operations-verification.md`.

- **2026-09-21:** Filter private listening transcripts and objective answer keys from student assignment list/detail responses, preserving teacher data, scoring, and Writing sample-release rules. Real API checks confirm privacy before/after submission, correct raw scoring, and intended sample visibility. All 95 assignment/submission/scoring tests, TypeScript, and focused lint pass. ASG-09 PASS; evidence: `docs/e2e-listening-audio-verification.md`.

- **2026-09-20:** Stabilized the settings-read UUID index regression by isolating the actor predicate from competing authorization filters; the concurrent-demotion test still exercises authorization. Both focused database tests, lint and formatting pass. A broader local run passed 1,107 tests but hit five environment/bootstrap failures; the environment-default suite passes separately with its expected database defaults. GitHub CI remains the clean-run verification.

- **2026-09-20:** Exposed only the fixed, credential-free R2 configuration error so missing storage returns an actionable 503 instead of a generic internal error. Verified through the real API/browser missing-storage path; other server errors retain their existing disclosure policy.

- **2026-09-20:** Deferred R2 staging cleanup until file persistence succeeds, made final writes conditional, and recovered overlapping completion races from the committed owned record. Database-failure/retry, overlap and tampered-byte regressions pass; 48 file/submission tests, TypeScript and focused lint pass. Real R2 insert-failure injection recovered via two overlapping 201 retries and an exact-byte download.

- **2026-09-20:** Resolved speaking recording metadata from owned file records in authorized submission responses, including legacy ID-only drafts. Batched lookup, ownership regression, 27 submission tests and TypeScript/lint pass. Real R2 submission persisted three recordings and zero grades.

- **2026-09-20:** Connected the pending R2 adapter and verified real private-bucket uploads/downloads. Nine live API/storage assertions passed, including checksum and ownership rejection. Speaking persisted as submitted with three recordings; local credentials remain ignored. Details: `docs/r2-storage-verification.md`.

- **2026-09-20:** Verified speaking draft persistence and bounded audit queries against a disposable PostgreSQL 17 database with all 77 migrations and documented seeds; 19 audit regressions pass. Real recording completion is blocked by the existing storage.mock implementation. No backend application contract changed. Evidence: `docs/e2e-speaking-performance-verification.md`.

- **2026-09-20:** Reverified generic draft recovery against a real submissions-read failure in the disposable database. Restored SELECT grants without changing domain data; no backend application changes. Evidence: `docs/e2e-route-state-verification.md`.
- **2026-09-20:** Extended real-API acceptance across 33 protected routes using reversible read failures, empty fixtures, and database locks in the separate disposable database, then reran affected cases after frontend fixes. Restored domain data/grants and released all test locks; no backend application changes. X-02 PASS for the documented route-state matrix. Evidence: `docs/e2e-route-state-verification.md`.
- **2026-09-20:** Verified public CMS and session behavior against the actual API and a separate disposable PostgreSQL database. Real transport failure, database-lock failure, published-only reads, empty course data, and restoration were checked; no backend application changes. SHELL-04 passes. Evidence: `docs/e2e-public-recovery-verification.md`.
- **2026-09-20:** Cleared the PR backend high-severity audit gate by updating fast-uri to 3.1.8 and overriding Prisma's mysql2 dependency to 3.24.4, retaining Prisma 7.9.0. Locked install, high-threshold audit, lint, build, and 1,068 tests pass (40 existing skips); the npm entrypoint suite passed after supplying npm_execpath. Four moderate audit findings remain.
- **2026-09-20:** Verified PUB-06 against the real public course API using a disposable PostgreSQL 17 database with all 77 migrations and documented demo/reference/NCE seeds. No backend application changes were needed; no API responses were mocked.
- **2026-08-28:** Reconciled the 125-story E2E catalog after the completed authentication, AI feedback, generic assignment, NCE educator, and protected-audio reruns. The current inventory is 103 PASS, 15 FAIL, 0 BLOCKED, and 7 DECISION-GATED; no backend application files changed for this documentation-only status update.
- **2026-08-28:** Provisioned original deterministic protected Ogg demo audio create-if-absent with hash verification, preserving operator-owned files and failing genuine asset writes before NCE database references commit. Signed streams now support separately hosted learner UIs without weakening other resource policy, refreshes are unique and short-lived, and learner mappings omit only clearly private/educator/answer fields while preserving public transcripts. Clean PostgreSQL 17 migration/seed replay, exact migration history, bidirectional schema diff, governance probe, OpenAPI validation, lint, build, 1,068 backend tests, focused seed/token/access regressions, and real-backend Chromium authorization/playback coverage pass.
- **2026-08-28:** Made the seeded NCE course usable by the documented teacher owner; added owner/admin-only active co-teacher candidate selection, strict server-side delegation boundaries, publish/unpublish audit contracts, ordered-path date validation, course-ownership metadata, and revoked summary regressions. A clean PostgreSQL 17 migration/seed replay plus real-backend Chromium flow verified COURSE-06 and NCE-02/03/04/09; all 1,064 backend tests, lint, typecheck/build, and focused new-file formatting pass.

- **2026-08-28:** Added strict generic assignment and submission contracts for text, HTTPS link, and completed owned files; canonicalized file metadata from persisted upload records; retained course-scoped download authorization; rejected unsupported quiz authoring; and documented the OpenAPI shapes. All 1,060 backend tests, lint, build, and OpenAPI validation pass. The repository-wide Prettier check still reports 713 pre-existing generated/source style violations.

- **2026-08-18:** Added admin-only active-user suspension, reactivation, and soft deletion with atomic live-session revocation, protected admin/self invariants, strict audit contracts, route guards, OpenAPI documentation, and service/router/audit regressions. A disposable real-PostgreSQL student was managed through the rendered admin flow and cleaned up afterward; all 1,049 backend tests, lint, build, and OpenAPI validation pass.

- **2026-08-18:** Added an explicit disabled-by-default, production-forbidden, loopback-only Google OAuth fixture for deterministic one-use PKCE/state success and failure paths without provider credentials. Production Google behavior remains unchanged; the full 1,041-test backend suite, six real-PostgreSQL profile tests, lint, build, OpenAPI validation, and focused new-file formatting pass.

- **2026-08-18:** Cleared the upstream backend audit failure by overriding Prisma's vulnerable `deepmerge-ts` transitive dependency to 8.0.1. The high-severity audit now reports zero vulnerabilities, and Prisma generation, lint, build, and focused AI regressions pass with the override.

- **2026-08-18:** Made the first two seeded Matching Headings true/false questions explicitly align with their authoritative passage evidence so both queue source-backed student explanations instead of deterministic `insufficient_source_evidence` rejections. Added service and seed regressions for Q1/Q2; focused backend tests, lint, build, OpenAPI validation, and a disposable PostgreSQL replay pass.

- **2026-08-16:** Followed the PR #131 live rerun with test-first objective contract hardening: prompt v3 sends a strict structured-output schema whose `result` enum is fixed to the server-computed score, retains parser rejection of incompatible results, and invalidates prior v2 terminal cache rows without changing Luna routing or score authority. Full backend tests pass with 1,033 tests and 40 skipped; lint, focused formatting, and the production build pass.

- **2026-08-16:** Recreated the isolated PR #131 E2E database and reran the AI feedback stories against live `gpt-5.6-luna` routes without API mocks. Seeded objective requests now pass payload validation and queue, writing drafts complete, unsafe output remains safely rejected, and persisted draft/grade decisions match Browser results; objective explanations remain unavailable because source-backed responses attempt to override deterministic scoring.

- **2026-08-16:** Fixed the live AI-feedback E2E root causes with test-first coverage: seeded Reading/Listening submissions now contain valid objective answers; malformed legacy payloads fail with a safe eligibility conflict; GPT-5.6 Luna keeps medium/high routing with a 60-second provider timeout and a bounded 4,096-token output budget; empty completions retain only safe refusal, response-shape, and token-exhaustion diagnostics; and deterministic review, rejection, regeneration, approval, finalization, and student-visibility workflows remain covered. Full backend tests, lint, focused formatting, OpenAPI validation, and the production build pass; the repository-wide Prettier check remains unusable because it includes 717 pre-existing generated/build formatting violations.

- **2026-08-16:** Executed the 125-story E2E inventory against a confirmed disposable PostgreSQL 17 database, then health-checked and live-tested the enabled `gpt-5.6-luna` medium/high AI routes without exposing credentials; verified API/server/database effects and cleanup and documented final totals of 84 PASS, 30 FAIL, 4 BLOCKED, and 7 DECISION-GATED in `docs/e2e-user-stories.md`.

- **2026-08-15:** Documented backend-facing E2E user stories for authentication, authorization, courses, assignments, submissions, grading, AI feedback, notifications, files, NCE learning, CMS, analytics, settings, and audit behavior.

- **2026-08-13:** Revalidated and rehashed effective queued writing prompts after regeneration tier overrides so draft and fixture audit metadata matches provider input.

- **2026-08-13:** Propagated writing regeneration tier overrides into queued provider prompts and synchronized finalized draft reasoning effort with image- or health-selected routes.

- **2026-08-13:** Migrated both AI feedback routes to GPT-5.6 Luna, made automatic IELTS writing feedback prefer premium/high reasoning while preserving objective medium routing, explicit tiers, image capability, health fallback, and the disabled-by-default provider gate.

- **2026-08-13:** Added a revision-0-only compatibility phase for already-loaded unversioned profile clients, retained optimistic concurrency for revision-aware clients, and bounded expected revisions to PostgreSQL `INTEGER` in runtime and OpenAPI contracts.

- **2026-08-13:** No backend files changed for the OAuth callback invalidation scheduling correction.

- **2026-08-13:** Executed PostgreSQL session-family advisory locks as raw commands so Prisma does not deserialize the lock function's `void` result, preserving refresh/logout serialization in live database tests.

- **2026-08-13:** Serialized refresh rotation, logout, and reuse revocation through one PostgreSQL session-family lock; committed reuse/claim revocation before returning 401; and added monotonic, conditional profile revisions across Prisma, migration, service, OpenAPI, unit, and database concurrency coverage.

- **2026-08-10:** No backend files changed while making frontend cancellation preserve server-side refresh rotation ordering; the seeded backend verified all eight live-browser auth and mutation scenarios.

- **2026-08-10:** Bound access tokens to revocable refresh-session families, revoked the full originating family on logout, and made request authority validate the current server-side user role/status so storage-denied clients cannot retain stale access.

- **2026-08-10:** No backend files changed while preventing obsolete queued frontend refreshes from revoking a newer login session.

- **2026-08-10:** No backend files changed while fixing frontend role-scope profile ownership and the local required-auth error contract.

- **2026-08-10:** No backend files changed while closing frontend auth release gaps; real-backend scenarios were migrated to the existing server cookie and `/me` contracts.

- **2026-08-10:** No backend files changed for the frontend auth/session architecture correction; existing API and HttpOnly refresh-cookie contracts remain unchanged.

- **2026-08-10:** No backend files changed while extracting the frontend authentication restoration baseline and profile-save lifecycle into focused modules for file-size compliance.

- **2026-08-10:** Refreshed dependency resolutions for patched brace expansion, URI parsing, and Nano ID releases after newly published high-severity advisories failed the backend audit gate.

- **2026-08-10:** No backend files changed while correcting frontend reload identity fencing and profile write/reconciliation lifecycle reporting.

- **2026-08-03:** No backend files changed while assigning OAuth lease cleanup to exactly one frontend cancellation path and making peers consume ordered logout tombstones from failed-persistence snapshot removals.

- **2026-08-03:** No backend files changed while extending the live-backend browser gate to restore profile and upload-policy mutations after authoritative round-trip checks.

- **2026-08-03:** No backend files changed while namespacing fallback profile publication IDs with stable per-tab entropy.

- **2026-08-03:** No backend files changed while making profile invalidation dual-publish across BroadcastChannel and localStorage with deduplicated peer consumption.

- **2026-08-03:** No backend files changed while disabling automatic browser launches for frontend development servers.

- **2026-08-03:** No backend files changed while compensating rejected browser auth persistence and replacing client-ordered profile propagation with authoritative refetches.

- **2026-08-02:** Added a follow-up upload-policy migration that validates extension arrays by dimension, nullability, and individual canonical tokens, with live PostgreSQL regressions for comma-packed, null, and multidimensional inputs.

- **2026-08-02:** Removed a redundant raw-token duplicate from the upload-policy migration fixture so the live database regression reaches canonical valid-winner repair without failing the preexisting unique constraint.

- **2026-08-02:** Preserved valid upload-type winners during canonical duplicate repair, aligned normalized display-name OpenAPI inputs with runtime trimming, and enforced audit registry/document inventory parity including strict upload-limit settings events.

- **2026-08-02:** No backend files changed while making unavailable-storage authority reductions locally authoritative and removing superseded stronger browser snapshots.

- **2026-08-02:** No backend files changed while separating rejected live-session publication from unavailable-storage logout and role-reduction fencing.

- **2026-08-02:** Matched portable display-name patterns exactly to runtime Unicode control validation and added exhaustive all-scalar contract parity coverage.

- **2026-08-02:** Rejected blank upload MIME requests and malformed normalized allow-list rows, added a repair-and-constraint migration for persisted type data, made display-name OpenAPI patterns portable to default JavaScript regex consumers, and documented strict profile-update audits.

- **2026-08-01:** Moved equal-value upload-limit CAS locking into the security-definer database function so the least-privilege runtime role needs no direct UPDATE grant.

- **2026-08-01:** Enforced optimistic concurrency for equal-value upload-limit submissions with a locked expected-value read, and corrected the documented live-browser CORS allowlist.

- **2026-08-01:** Kept backend behavior unchanged while isolating the real `/me` response asserted by the frontend cross-tab logout ordering regression from concurrent app-owned profile requests.

- **2026-08-01:** No backend files changed while stabilizing the frontend cookie-queue deadline regression under coverage instrumentation.

- **2026-08-01:** No backend files changed while replacing the frontend initials fallback with complete Unicode grapheme segmentation.

- **2026-08-01:** Kept backend runtime behavior unchanged while making the cross-tab logout browser regression obtain and assert its triggering 401 from the real authenticated `/me` boundary.

- **2026-08-01:** Raised the authentication route-attempt allowance only for the seeded live-browser CI server so concurrent cookie restoration and rotation checks do not exhaust the three-attempt test default; runtime defaults remain unchanged.

- **2026-08-01:** Made settings reads lock and authorize administrators in one transaction, restored UUID primary-key actor lookups, quarantined unsafe historical identity names during upgrade, and added PostgreSQL concurrency, plan, role-state, and migration probes.

- **2026-08-01:** Removed fabricated upload-policy limits and file types; absent policy rows or empty allowed-type sets now stop configuration and signing flows with an internal configuration error.

- **2026-07-31:** Preserved persisted upload byte/count limits when type rows are corrupt, allowed the real-browser origin under repository defaults, and added seeded live-backend browser coverage to CI.

- **2026-07-31:** No backend files changed while making the default browser suite require a live backend and dedicated active test accounts.

- **2026-07-31:** Required active persisted users on `/me` reads and active persisted administrators on every settings read/write, locking the settings actor through no-op checks, writes, and audit creation.

- **2026-07-31:** Made upload-policy database actors supply Prisma-managed UUID and update timestamps during raw-SQL fixture creation.

- **2026-07-31:** Corrected upload-policy administrator authorization and its database fixtures to use the quoted physical `users."deletedAt"` column.

- **2026-07-31:** Locked upload-policy writes to the active, non-deleted database administrator row and made display-name responses tolerate legacy stored values while retaining canonical write contracts.

- **2026-07-31:** No backend files changed for the OAuth reservation ownership fallback correction.

- **2026-07-31:** No backend files changed for the IndexedDB-backed OAuth reservation correction.

- **2026-07-31:** No backend files changed for the consistent cross-tab authentication lock-boundary correction.

- **2026-07-31:** Added machine-checkable OpenAPI constraints for whitespace-normalized display-name inputs, including Unicode scalar, control-character, and post-trim length boundaries.

- **2026-07-30:** Required an active database user inside the atomic profile-write transaction and separated whitespace-normalized display-name request contracts from canonical responses and profile PATCH inputs.

- **2026-07-29:** Added an idempotent migration for existing admin Profile navigation, renamed upload-limit API units to MiB, and documented explicit settings runtime failures.

- **2026-07-29:** Routed Google-provisioned display names and email-derived fallbacks through the shared persistence-safe name policy before creating OAuth users.

- **2026-07-29:** No backend files changed for the frontend profile-cache test isolation correction.

- **2026-07-29:** Repaired and constrained upload-policy storage through a forward migration, and unified profile, registration, creation, and invitation display names behind PostgreSQL-safe printable Unicode validation.

- **2026-07-29:** Required a complete unique upload-limit role set, rejected noncanonical stored byte values, enforced exact whole-MiB database writes, and documented inactive-user 403 profile responses.

- **2026-07-29:** Reused the shared PostgreSQL-safe Unicode boundary for profile names, rejecting NUL and unpaired surrogates before persistence while documenting the exact OpenAPI scalar-value contract.

- **2026-07-29:** Secured runtime upload-policy writes behind an admin-checked database function with optimistic concurrency, made profile updates and audits atomic, aligned name validation with Unicode code-point OpenAPI rules, and bootstrapped admin profile navigation.

- **2026-07-29:** Added authenticated profile-name persistence with bounded audit markers, plus admin-only per-role upload-limit settings backed by the runtime file-upload policy table and documented in OpenAPI.

- **2026-07-29:** Made the bounded contact rate-limit capacity purge scan every tracked expiry, preserving admission after backward wall-clock adjustments reorder expiration times.

- **2026-07-28:** Translated the verified Prisma raw-query envelope for contact idempotency payload mismatches into an exposed HTTP 409, documented the response, and added service and route regressions.

- **2026-07-28:** Validated honeypot type and Unicode-character bounds before spam masking, retained 202 responses for valid nonempty traps, and added real-route regressions for invalid JSON trap values.

- **2026-07-28:** Bound contact idempotency keys to canonical persisted fields with a forward migration, rejected NUL and unpaired-surrogate text before node-postgres encoding, and added real PostgreSQL conflict and Unicode round-trip coverage.

- **2026-07-28:** No backend files changed for the frontend test-runner memory correction.

- **2026-07-28:** No backend files changed for the mobile focus, contact retry identity, field-error persistence, and router-entry lifecycle fixes.

- **2026-07-27:** Kept active contact rate-limit counters stable under identity churn, failed closed at capacity until expiry, and restricted contact triage updates to status timestamps rather than submitted payloads.

- **2026-07-27:** Corrected the contact database boundary to connect as the runtime login before assuming request and service roles, and cast the execute-only function's void result to an adapter-supported type.

- **2026-07-27:** Hardened contact submissions with an execute-only security-definer write, idempotent retries, bounded abuse counters, indistinguishable honeypot outcomes, canonical validation, and a database-boundary regression.

- **2026-07-27:** Added validated, rate-limited, honeypot-protected public contact persistence with request metadata, least-privilege database access, route tests, and an OpenAPI contract.

- **2026-07-27:** Closed OpenAPI review gaps for arbitrary course JSON, objective conflicts, middleware/global errors, invite normalization and validation-safe examples, enabled tab filtering, and the CI validation gate with focused runtime-boundary regressions.

- **2026-07-27:** Synchronized OpenAPI with every mounted backend route, documented security-sensitive cookie, ownership, pagination, metric, and server-derived identity behavior, and added deterministic spec validation.

- **2026-07-27:** Locked and re-read grades inside AI approval/finalization transactions before deriving semantic feedback audit markers, preventing stale concurrent baselines.

- **2026-07-27:** Preserved grade attribution on semantic no-ops and made AI approval/finalization emit grade-feedback audit events only when committed feedback actually changes.

- **2026-07-26:** Restored the typed `AuditLogWriteInput` contract on failure-safe audit writes while retaining runtime handling for cast or untyped malformed values.

- **2026-07-26:** Removed canonical question IDs from AI explanation audit data and made failure-safe audit writes swallow malformed inputs while logging only static validation or persistence codes.

- **2026-07-26:** Split CMS semantic audit-marker regressions into a focused suite so the general CMS admin test remains below the 300-line repository limit.

- **2026-07-26:** Trusted only the configured AI provider model, separated canonical question and audit entity identity schemas from display/reference bounds, and derived course, grade, submission, and CMS audit markers from locked committed before/after values with no-op suppression.

- **2026-07-26:** Made assignment update audit baselines concurrency-safe by locking the scoped assignment row before reading, validating, updating, and deriving semantic markers.

- **2026-07-25:** Derived assignment and AI-policy audit markers from normalized committed before/after values, preventing full-form payloads and materialized defaults from producing false change flags.

- **2026-07-25:** Closed the remaining provider-response audit boundary by accepting only bounded model metadata and falling back to the validated configured model for unauditable provider labels.

- **2026-07-25:** Closed audit review gaps by aligning AI producer bounds with audit contracts, recording only committed retry states, recognizing rubric and adjustment grade mutations, and validating seed audit events against retained grade records.

- **2026-07-25:** Replaced heuristic audit redaction with strict versioned event contracts, migrated every audit producer to identifier/enum/count/marker-only data, removed AI and generic payload escape hatches, and added the intentional preproduction audit-history reset migration plus boundary regressions.

- **2026-07-25:** Refreshed Prisma, ESLint, PostCSS, brace-expansion, and Prisma tooling dependency resolutions after newly published npm advisories caused the upstream dependency-audit gate to fail.

- **2026-07-24:** Closed five database review findings by matching destructive demo seeds to the URL authority port, preflighting `service_role` grant authority, separating reference-lock wait and work budgets, extending standalone CMS seed transactions, and neutralizing ambient PostgreSQL startup options in administrative tests. Added focused policy, documentation, timeout, concurrency, and pool regressions, then clarified that the migration validates a pre-provisioned SET-only runtime grant.

- **2026-07-24:** Closed database-bootstrap review findings by stripping sensitive owner-child environment names case-insensitively, requiring raw demo confirmation, closing the CMS external pool, and making database-test cleanup failure-safe. Added spawned-child and lifecycle regressions, split runbook assertions, and archived older progress entries.

- **Archived milestone:** PR-40 introduced the NCE content schema and `seed:nce-content`; full details remain in the backend archive.

## Frontend

- **2026-12-31 Empty writing drafts.** #330 starts the editor blank when a draft has no saved edits or generated text. Teacher feedback stays separate. Synthetic component tests and Chromium checked private edits, deliberate clearing, explicit copying and switching to another draft without provider requests.

- **2026-12-31 Writing draft recovery.** #328 keeps private edits in memory for the same submission version and draft during interrupted reads. Local tests simulated failed grade and submission reads after approval and finalization conflicts. Both editors kept their own text, and another decision required explicit grade review.

- **2026-12-31 Queued writing feedback.** #327 keeps the draft editor separate. Posting and retrying a queued decision use Teacher feedback. Local component checks covered approval and finalization. A synthetic Chromium run recorded one grade save and a decision-only retry with revised feedback.

- **2026-12-31 Homepage restoration.** Session restoration used to clear a pending homepage query. Public content now stays available across account changes while featured courses wait for the correct credentials. On isolated loopback all 12 combinations of role, visit and response order displayed the heading with a single CMS request per visit. Anonymous access also passed.

- **2026-12-31 Grade scale.** The grade list now maps server results with current assignment metadata. Two delayed-load tests reproduced the stale 100-point scale. Local Chromium showed 60/75 and 80% on initial load and reload after the fix. No stored grade changed.

- **2026-12-30 bucket CORS** Local Chromium sent a preflight and one direct upload, read the object and headers, and blocked unapproved origins, headers and methods. [Real bucket checks](deploy/storage/cors.md) remain open.

- **2026-12-31 [Classroom access](deploy/classroom/README.md).** All six foreign dashboard and API combinations were denied. Initial and restored headers matched the API identity. Seven local OAuth cases passed. For AUTH-11 each role showed its own profile while the profile request was pending, on both fresh tab and reload. After #324 all 12 AUTH-12 home checks passed with one content request each. The NCE button also worked for every role. DG-01 showed reset confirmation and returned to login via Back to sign in. Recheck on the host and phone. For #309 both student grade checks remain open. Each student must see their own grade and receive 404 for the other's submission.

- **2026-12-30 deployment failure** The [local drill](deploy/pages/failure.md) rejected the wrong API without emitting a candidate. The baseline tree digest and HTTP responses stayed identical. A real failed Pages deployment still needs hosted evidence.

- **2026-12-31 [Official grades](deploy/classroom/grades.md).** Confirmed 60/75 and 80% after #319. For #325 Chromium blocked incomplete, blank, negative, over-limit and over-precision scores without a grade request. Correction to 75 retained feedback and posted once. A stale correction returned 409. The form fetched the latest grade, required review and preserved the feedback draft. Repairing 8.123 to 8.12 preserved both scores at 60/75. Component tests also covered repairs with a linked rubric. Confirmed band 7.5, linked rubric points, zero, unavailable, empty and failed list recovery. Physical phone verification remains open.

- **2026-12-30 frontend build target** Vite requires an independently approved HTTPS API base, ignores dotenv files and rejects extra public settings. Checked the synthetic production bundle and isolated loopback benchmark output. Local development still loads its own configuration.

- **2026-12-31 [Submission files](deploy/classroom/files.md).** Seven component checks passed. Chromium verified failed signing and a loopback upload, persisted metadata, matching owner bytes, teacher authorization and classmate denial. Live R2 and phone checks remain open.

- **2026-12-30 media checks** Verified a simulated three-part speaking draft round trip and final payload. Chromium played both synthetic Ogg recordings to completion. [Hosted submission and playback](deploy/storage/media.md) remain open.

- **2026-12-31 [Lesson progress](deploy/classroom/lessons.md).** Chromium submitted five exercises, restored three matches and two blanks and continued after reload. The lookup error was visible. NCE-06 failed when the signed stream returned a simulated 401 without an app explanation. Refresh restored advancing playback. 21 component checks passed. Natural expiry, phone and audible output remain open.

- **2026-12-25 hosted settings** The browser still receives only the public API base. Verified a synthetic Vite build with its public URL and checked that the private test marker stayed out of the bundle. No frontend behavior changed.

- **2026-12-30 bundled routes** Offline Chromium verified the login form, student assignment deep link, uncached reload and synthetic private marker check. [Hosted browser acceptance](deploy/pages/browser.md) still needs the gated site.

- **2026-12-31 [IELTS attempts](deploy/classroom/ielts.md).** 13 component and 12 attempt checks passed. Chromium decoded both local recordings. Physical playback, real uploads and the finite replay requirement remain open.

- **2026-12-24 deployment planning** Updated the [deployment stories](docs/deployment-user-stories.md) with same-site HTTPS requirements, Pages preview restrictions, API URL validation and browser upload checks. These remain planned acceptance criteria.

- **2026-12-31 [Classroom delivery](deploy/classroom/notifications.md).** Six component checks passed for announcement and notification behavior. Hosted browser, physical phone and inbox verification remain open.

- **2026-12-30 Pages publication** Added the [manual rehearsal procedure](deploy/pages/README.md) for sibling hosts, alias restrictions and an approved static upload. Checked the local bundle layout. DEP-07 enforcement, DNS, certificates and real access checks remain open.

- **2026-12-24 CI runtime** Removed 29 redundant checks and consolidated five small suites. Review added a rendered loading announcement check and assertions for empty exercise answers. ESLint now checks browser auth and legacy storage access. The OpenAPI test compares the complete operation lists directly. The component job keeps two isolated workers. The workflow runs all three dependency audits alongside the test jobs. Updating parse5 to 8.1.1 cleared the frontend high-severity audit gate. The initial split at ec3624d7 took 84, 104 and 263 seconds on GitHub Actions (104-second median, 150.3-second mean, 216-second baseline median). The PR run spent 190 seconds downloading Ubuntu packages. Both browser jobs now install system packages only if the headless shell cannot launch. The target remains 108 seconds.

- **2026-12-15** The real-backend browser step now uses the public demo password directly. All 14 focused workflow and script tests and 11 seeded browser tests passed without the READMEs.

- **2026-12-11 CI dependency advisory repair:** Updated locked frontend dependencies `cross-spawn` (7.0.6 -> 7.1.2), `dompurify` (3.4.13 -> 3.5.1), `markdown-it` (14.2.0 -> 14.3.3), `undici` (7.29.1 -> 7.30.5), `vite` (8.0.16 -> 8.4.2), `@playwright/test` (`1.60.0` -> `1.66.0` for Ubuntu 26.04 GitHub Actions runners), and upgraded `react-router-dom` (`^6.30.0` -> `^7.18.7`, locking `react-router` / `react-router-dom` at `7.18.7`) to clear the React Router 6.x high-severity advisories. Clean locked install, `npm audit --audit-level=high` (0 high/critical; 14 moderate remain), lint, typecheck, build, unit tests with coverage, 275 component tests (with `--no-experimental-webstorage` on Node 26), 2 mocked browser workflows, and 21 synthetic auth tests pass.

- **2026-10-21 measured performance baseline:** Current production build/Chromium 154 completed 12 cold/unthrottled route samples and 20 interaction checks. Under 4× CPU/150 ms/1.6 Mbps down/750 Kbps up, median public LCP is 2.228 s, teacher ready 2.669 s, student ready 3.676 s; queue ready 0.534 s and grades ready 0.890 s. Screenshots inspected; queue/audit pagination and grade batching verified. Native file selection has no observed long task and checksum parity passes. New dated evidence preserves the October 1 reference; physical-device/hosted-transfer targets remain outstanding. No frontend implementation changes.

- **2026-10-21 current-state assessment:** Report reconciles historical acceptance to 122 PASS, one BLOCKED, one DECISION-GATED and one DEFERRED. Fresh lint/types/build and 271 Node tests pass; all 275 components, coverage, two mocked browser workflows and 21 synthetic auth checks pass on Node 24. Six default Node 26 component failures reproduce the documented storage conflict. Desktop profile screenshot inspected. Current npm audit reports two high/31 moderate/one low dependency entries. No frontend implementation changes; performance and legal-content acceptance remain open.

- **2026-10-06 dependency advisory repair:** Updated only locked source-map-js 1.2.1 → 1.2.2, prosemirror-view 1.41.8 → 1.42.3 and its required compatible model patch 1.25.7 → 1.25.8. The old view accepts malformed clipboard-context attributes; the fixed view rejects array/object attributes while preserving valid context. Added two component regressions, including actual TipTap bold/link/plain-text paste. Real Chromium preserves formatting/editing and excludes hostile image handlers/unsafe URLs; screenshot inspected. Clean locked install/tree verification, high-threshold audit (zero high/critical; 32 moderate/one low remain), lint, TypeScript, production build, 271 unit tests, 275 component tests and both mocked browser workflows pass. Node 26 component tests use the existing web-storage flag; CI uses Node 24. No manifest override, forced major upgrade, audit suppression or performance-baseline change; unrelated local edits are preserved.

- **2026-10-05 CI classroom fixture:** Updated the mocked classroom API for bounded staff summaries, overview/detail reads, authorized assignment opens and batched grade reads introduced by the performance changes. CI had failed immediately after publishing because the fixture returned 404 for assignment summaries. Both mocked browser workflows now pass locally, including publish, submit, grade and learner feedback; trace screenshots were inspected. Frontend lint and TypeScript pass. This changes test data only; backend checks already passed on the dependency-repair head. Unrelated documentation/root-lockfile edits remain uncommitted.

- **2026-10-05 CI audit repair:** Updated brace-expansion to 5.0.12 and the existing jsdom/isomorphic-dompurify Undici lock entry from 7.29.0 to compatible patch 7.29.1. Clean locked install, high-threshold audit (zero high/critical; 32 moderate/one low remain), lint, TypeScript, production build, 271 unit tests and 273 component tests pass. Patched brace expansion handles nested-pattern attack shapes and normal globs. Component tests retain the documented Node 26 web-storage flag; CI uses Node 24. No major upgrade, runtime-contract change, audit suppression or scanner configuration change. PR checks verify the published head separately; X-07 baseline and its acceptance limits remain unchanged.

- **2026-10-05 pagination review:** Assignment summary pages now continue without omissions after the boundary assignment is deleted, through a backend-only cursor correction. Existing Previous/Next controls and 50-row rendering are unchanged; foreign/missing/revoked-access cursors receive the documented 404 response. No frontend implementation or new browser measurement; the adopted October 1 performance baseline and outstanding X-07 acceptance limits remain unchanged. Real Prisma/PostgreSQL pagination regressions and verification are recorded in `docs/e2e-x07-performance-fixes.md`.

- **2026-10-05:** At the user's request, adopted the verified October 1 X-07 browser results as the current comparison baseline: teacher ready median 2.669 s, public LCP median 2.308 s and queue ready 0.531 s under the documented 4× CPU/150 ms/1.6 Mbps down/750 Kbps up conditions. Reading action samples and native-path upload attribution remain evidence with their existing limits. Retained the September 26 historical comparison; no new measurement or frontend change. Full acceptance remains blocked on targets/device/storage evidence. See `docs/e2e-x07-performance-fixes.md`.

- **2026-10-01:** Completed authorized X-07 bounded staff pages and dashboard aggregates, responsive WebP hero delivery, bounded grade batches and Reading question memoization/pagination. Same production-browser throttles give teacher ready median 2.669 s (was 37.468 s), public LCP 2.308 s (was 10.212 s), 50-row queue 0.531 s (was 36.285 s), and one grade batch (was 48 GETs). Complete record/answer access, draft preservation and screenshots are verified. Profile evidence attributes the upload stall to Playwright buffer injection; native path selection has no observed long task and matches exact-byte SHA-256, so checksum/storage code is preserved. Reading typing/switch events fall to 40/88 ms; residual mount tasks and device/storage limits are documented in `docs/e2e-x07-performance-fixes.md`. No commit/push/worktree/subagent.

- **2026-10-01 checks:** Frontend lint, TypeScript, production build, 271 unit tests and 273 component tests pass, including >100-grade batching, page restoration and Reading draft preservation. Component tests disable Node 26's experimental native web storage to use jsdom storage. Screenshots inspected; blocked external-font and physical-device/storage limits are retained in the evidence.

- **2026-09-26:** Reopened X-07 for 100 total students/50 simultaneous users and measured the production frontend against the real disposable API/PostgreSQL with Chromium at 4× CPU slowdown, 150 ms latency, 1.6 Mbps down/750 Kbps up. Three cold samples gave median LCP public 10.212 s, student 2.320 s, teacher 37.420 s; teacher data-ready was 37.468 s while draining 25 submission pages/~6 MB. The 700-row queue took 36.285 s, 2 MiB file preparation caused a 1,002 ms long task, and Reading interactions reached 400 ms. Analytics, audit paging, large-form editing, upload failure/recovery and rendered screenshots were checked. X-07 remains BLOCKED for full acceptance: targets are proposals and physical-device/hosted-transfer evidence is outstanding. Build passed; no frontend application changes. Reproduction and ranked findings: `docs/e2e-x07-performance-verification.md`.

- **2026-09-23:** Replaced per-course assignment and per-assignment submission requests with paged collection reads and actor-scoped query keys. A local @Browser fixture rendered 120 assignments and submissions across three courses using two requests per collection; the assignment list retained all 120. Updated the classroom workflow fixture for the new endpoints; both mocked browser tests pass. All 271 frontend unit and 269 component tests pass, plus lint, typecheck, and build.

- **2026-09-22:** Reverified the existing linking dialog and success flow with real Google OAuth after the issuer compatibility fix. Google and password sign-in both reached the original disposable account's dashboard; screenshots inspected. No frontend source changes. Live provider emitted the HTTPS issuer; reverse incoming spelling is covered deterministically.

- **2026-09-22:** Completed DG-03 consent/password dialog, cancellation and expired-proof recovery, and post-link Google/password sign-in choices. Real Google OAuth and the actual API verified both login methods on the preserved account; screenshots inspected. Frontend lint, types, build, 270 unit tests, and 267 component tests pass. DG-03 passes; evidence: `docs/e2e-google-account-linking-verification.md`.

- **2026-09-22:** DG-03 account-linking UX approved: matching-email Google sign-in shows a confirmation popup with an existing-account password prompt. Cancellation or a wrong password must leave accounts unlinked. Implementation and Browser verification pending.

- **2026-09-22:** Completed DG-06 cutoff/replacement UI and course reminders. Review fixes remove the remaining automatic late deduction and bind teacher feedback to the reviewed version. Real Browser/API/PostgreSQL verified late 80 stays 80, stale-form rejection, and successful scoring-failure retry without a replacement. Historical adjustments remain intact; screenshots inspected. All 270 unit and 262 component tests, lint, typecheck, and build pass. Evidence: `docs/e2e-deadlines-reminders-verification.md`.

- **2026-09-22:** Replaced announcement examples with accessible draft/publish/edit/delete controls and added student reading/notification navigation plus admin moderation. Real Browser/API/PostgreSQL verifies persistence, role boundaries, both notification channels, deletion, error/retry, and pending-save navigation; screenshots inspected. All 270 unit and 256 component tests, lint, typecheck, and build pass. DG-05 passes; evidence: `docs/e2e-announcements-verification.md`.

- **2026-09-22:** Marked DG-05 ready for implementation after audience and both notification channels were confirmed. Catalog now has four decision-gated stories and one ready for implementation; no runtime changes.

- **2026-09-22:** Recorded course announcement management permissions in the story catalog. No announcement UI changes yet; audience and notification delivery remain undecided.

- **2026-09-22:** DG-04 is deferred; general Quiz authoring remains unavailable and existing IELTS question flows are unaffected. Updated catalog totals to 118 PASS, 0 FAIL, 1 BLOCKED, 5 DECISION-GATED, and 1 DEFERRED.

- **2026-09-21:** Fenced password-recovery success/error/finally effects and URL cleanup with the existing mutation lifetime guard. Added BrowserRouter regressions for late success and failure after navigation. All 251 component tests, lint, typecheck, and build pass. Real Chromium/API/PostgreSQL verification preserved `/forgot-password`, the destination draft, and the correct form after reload; screenshot inspected. Evidence: `docs/e2e-password-recovery-verification.md`.

- **2026-09-21:** Implemented accessible password request/reset/error/success screens and connected Forgot password. Browser verified existing/unknown generic responses and inspected form layout against the actual API/database; 270 unit tests, 249 component tests, lint, typecheck, and build pass. Email delivery and the user-assisted emailed-link reset are verified. Browser sign-in with the new test password reached the student dashboard; the screenshot was visually inspected. DG-01 passes, giving 118 PASS, 0 FAIL, 1 BLOCKED, 6 DECISION-GATED. Evidence: `docs/e2e-password-recovery-verification.md`.

- **2026-09-21:** Recorded the confirmed DG-01 recovery contract in the story catalog; password recovery UI implementation and verification remain pending.

- **2026-09-21:** Corrected the teacher dashboard Grade action to the registered `/teacher/grade/:submissionId` route. Focused ESLint and frontend TypeScript checks pass.

- **2026-09-21:** Closed the mutation/accessibility review gaps: explicit removal clears retained audio/image IDs, navigation generations prevent A→B→A callback revival, resource-keyed edit/grade routes reset state, assignment cache refresh preserves local drafts, and Reading sorting registers a real DOM node. Real Browser/API checks and permanent regressions cover the fixes; 244 component tests, 270 unit tests, lint, TypeScript and build pass. Evidence: `docs/e2e-mutation-accessibility-verification.md`.

- **2026-09-21:** Completed the X-03/X-04 core-flow matrix with route/session mutation guards, account-owned authoring drafts, duplicate upload protection and explicit partial-success recovery. Fixed keyboard authoring controls, rich-text Tab escape, mobile drawer focus, field errors/statuses and rollback focus after revision refresh. Real Browser screenshots and API/PostgreSQL/R2 checks are recorded in `docs/e2e-mutation-accessibility-verification.md`; final frontend regression checks pass. Catalog: 117 PASS, 0 FAIL, 1 BLOCKED, 7 DECISION-GATED.

- **2026-09-21:** Completed STU-14: unavailable conventional scores no longer imply zero, rubric rows no longer invent maxima, IELTS units are explicit, and grade failures offer working retry. Actual Browser/API/PostgreSQL checks cover assignment/detail/grade consistency, rubric/feedback/grader/time, reload, empty isolation and real lock-failure recovery. 270 unit and 224 component tests, lint, TypeScript and build pass. Totals: 115 PASS, 2 FAIL, 1 BLOCKED, 7 DECISION-GATED. Evidence: `docs/e2e-student-grades-verification.md`.

- **2026-09-21:** Fixed the PR frontend CI assertion-safety failure by comparing both analytics download-link absence checks as booleans. The exact coverage command passes all 269 tests; all eight analytics component tests and focused lint pass. Application behavior is unchanged.

- **2026-09-21:** Completed the six remaining OPS stories with Browser verification: notification inspection/re-drive, downloadable CSV with visible fallback, associated email/duplicate errors, settings conflict reload/retry, homepage Refresh Stats, and audit filters. Chrome saved a CSV whose values matched real filtered JSON; actual database locks exercised export/CMS pending and failure recovery. Added scope-change export protection. Lint, TypeScript, build, 269 unit tests, the 220-test component suite, and eight final analytics regressions pass. Catalog reconciles to 114 PASS, 3 FAIL, 1 BLOCKED, 7 DECISION-GATED; X-03 remains FAIL pending its wider matrix. Disposable task servers/database are stopped after verification; pre-existing local changes remain uncommitted.

- **2026-09-21:** Complete listening authoring validation, section removal/reordering, explicit duplicate and same-name bulk mapping, playable student preview, and save locking throughout uploads. All 217 component tests, TypeScript, focused lint, and build pass. Real Browser/API/R2 verifies audio bytes, saved order/playback, upload-busy gating, learner rendering, and privacy. ASG-09 PASS; evidence: `docs/e2e-listening-audio-verification.md`.

- **2026-09-20:** Replaced the generic-assignment browser test's obsolete storage.mock interception with explicit unconfigured-storage recovery assertions and opt-in real R2 upload/download coverage. Both real-backend paths pass locally; focused lint and TypeScript checks pass. CI without R2 credentials does not claim successful STU-05/06 storage coverage.

- **2026-09-20:** Reverified three concurrent uploads and speaking attempt 2 submission in Browser against the real API/R2 after the completion recovery correction. Recording metadata remains accurate; X-07 stays deferred.

- **2026-09-20:** Corrected review-found generic draft loss during background resource recovery. Keep the form mounted with disabled controls and a guarded submit handler; preserve all local fields through error/Retry, loading, and empty states. Real-app submissions failure/recovery, ESLint, TypeScript, 208 component tests, 269 unit tests, and build pass. X-02 remains PASS within its documented scope.
- **2026-09-20:** Fixed the protected-route state failures found across all 33 route declarations: NCE editor now gates unavailable lesson/book/unit data, missing grading records offer Back, Rubrics and assignment creation show dependency failures with Retry, and six lists explain empty results. Real-app failure/recovery/empty reruns, ESLint, TypeScript, 207 component tests, 269 unit tests, and build pass. X-02 PASS for the documented matrix and limits in `docs/e2e-route-state-verification.md`. Inventory: 107 PASS, 10 FAIL, 1 BLOCKED, 7 DECISION-GATED.
- **2026-09-20:** Added query-backed Retry to Home/About/Contact. Main already resolved the historic authenticated About hang after scoped/deferred profile notifications. Real in-app browser checks pass for all three roles, public navigation/reload, account destinations, initials, sign-out, anonymous transitions, and public recovery states. ESLint, TypeScript, 269 unit tests, 200 component tests, and build pass. SHELL-04 PASS; subsequent protected-route fixes and verification also pass X-02.
- **2026-09-20:** Fixed stale upload callbacks and concurrent speaking state merges; draft hydration preserves server-resolved filename/size/MIME. Concurrent real R2 upload, replace, draft/reload and submit pass; STU-10 is PASS. Regression verifies simultaneous completion with duration edits. X-07 performance acceptance deferred by user.

- **2026-09-20:** Reran speaking against real R2. Sequential upload/draft/reload/submission works, but simultaneous part uploads lose earlier recording state; summaries display placeholder names and 0 B sizes. STU-10 is FAIL; X-07 remains BLOCKED on the performance baseline. Details: `docs/r2-storage-verification.md`.

- **2026-09-20:** Fixed FileUploader busy-callback render loops, scoped/deferred auth profile notifications, and added server-backed 50-row audit pagination. Real in-app browser checks covered exact Speaking S2, draft recovery, teacher reload/sign-out, 138 audit rows, charts, and 40-question authoring with added API latency. TypeScript, lint, 268 unit tests, 196 component tests, and build pass. STU-10/X-07 remain BLOCKED for full acceptance due to real storage and performance-baseline limits; recomputed inventory is 104 PASS, 12 FAIL, 2 BLOCKED, 7 DECISION-GATED.

- **2026-09-20:** Fixed PUB-06 by displaying “Schedule shared at enrollment” for missing or whitespace-only course schedules, matching Duration copy. In-app browser verification covered Courses > first Learn More, reload, all overview fields and optional fallbacks, preserved populated schedule/duration, and Login/Contact CTA routing; screenshots were visually inspected. Focused lint, TypeScript, 15 existing query/course tests, and production build pass. Evidence: `/tmp/nce-pub06-20260920`.
- **2026-08-28:** Consolidated the completed browser reruns in the canonical E2E catalog and explicitly marked the 19 fixed authentication, AI feedback, generic assignment, NCE educator, and protected-audio stories as PASS. The remaining 15 failures and 7 decision-gated stories were left unchanged; no frontend application files changed.
- **2026-08-28:** Added deterministic real-backend Chromium coverage for authenticated SPA navigation, protected Ogg response bytes, native playback, signed-URL refresh, payload privacy, and unauthorized/course/revoked access boundaries; the scenario is included in the CI real-backend project. Frontend lint, typecheck, 267 unit tests, 195 component tests, production build, and the 5.3-second Chromium run pass; the protected-audio screenshot was visually inspected.
- **2026-08-28:** Added named course/teacher/book/unit selectors, owner-managed co-teacher roster controls, the integrated NCE lesson/path/activity workspace, safe paginated attempt summaries, and real-backend coverage for delegation through revocation. Course switches now discard stale dirty path state and reset learner-activity pagination. All 267 frontend unit tests, 195 rendered component tests, lint, typecheck, build, focused new-file formatting, and the clean 7.1-second Chromium scenario pass; the five COURSE-06/NCE-02/03/04/09 screenshots were visually inspected.

- **2026-08-28:** Added teacher draft/publish authoring for supported generic text, link, and file assignments; student response-specific submit controls and canonical summaries; upload-count/race enforcement; and authorized student/teacher file downloads. All 267 frontend unit tests, 189 rendered component tests, lint, typecheck, build, the nine-test real-backend Chromium pack, and the focused five-story Chromium scenario pass against disposable PostgreSQL; ASG-13 and STU-03 through STU-06 now pass with visually inspected evidence.

- **2026-08-18:** Added accessible admin user Suspend, Reactivate, and Delete actions with recoverable feedback, query invalidation, and a real-backend browser regression. An in-app Browser run confirmed suspension and deletion terminate an active student's dirty profile edit, reactivation restores login, deletion prevents re-login, and the disposable data is removed. The nine-scenario OAuth/profile pack, 21 degraded-coordination scenarios, eight existing real-backend scenarios, 265 unit tests, 184 component tests, lint, typecheck, and build pass.

- **2026-08-18:** Closed AUTH-09, AUTH-10, AUTH-15, and AUTH-17 with provider-independent real-backend OAuth coverage, deterministic degraded-coordination controls and recovery feedback, and revision-captured profile saves with an accessible conflict/reload/retry path that preserves dirty drafts. Seven OAuth scenarios plus the real-database profile scenario, 21 synthetic auth scenarios, eight existing real-backend auth scenarios, 265 unit tests, 184 component tests, lint, typecheck, build, and an in-app Browser OAuth check pass.

- **2026-08-18:** Restored authoritative objective-explanation statuses after a Grades page reload, including resumed polling for queued/running records, and disabled approval/finalization whenever the teacher-edited draft is empty. Added reload and rendered review regressions; the full frontend unit/component suites, lint, typecheck, build, and real in-app Browser checks pass.

- **2026-08-16:** Added regression-first decoding for structured terminal Writing feedback HTTP 409 bodies across status polling, initial requests, and regeneration so rejected and review-required drafts replace stale Running/No draft UI states. All 263 frontend tests and 182 rendered component tests pass; lint, typecheck, and the production build pass.

- **2026-08-16:** Reran STU-15 and GRADE-08–10 in the in-app Browser against the real API. GRADE-09 and GRADE-10 now pass, while STU-15 remains failed on safe provider rejection and GRADE-08 exposes terminal writing-feedback HTTP 409 bodies as generic `Conflict` with stale `Running`/`No draft` UI until reload; updated the inventory totals to 86 PASS, 30 FAIL, 2 BLOCKED, and 7 DECISION-GATED.

- **2026-08-16:** Added test-driven AI-feedback recovery UI: objective Explain actions now appear only for structured submitted answers, teachers can batch-queue Writing drafts by ungraded, submitted, or explicit eligible selection with scoped counts and duplicate/pending protection, and completed reviewable and instant-provisional drafts retain edit/use/reject/regenerate/approve/finalize behavior and student visibility boundaries. Full frontend tests, component tests, lint, typecheck, and the production build pass.

- **2026-08-16:** Exercised all 125 user stories through the Codex in-app Browser across desktop/mobile public, student, teacher, and admin routes, including bounded live Luna queue, timeout, rejection, regeneration, and student-visibility checks; rechecked observed failures and recorded final totals of 84 PASS, 30 FAIL, 4 BLOCKED, and 7 DECISION-GATED in `docs/e2e-user-stories.md`.

- **2026-08-15:** Documented exhaustive browser E2E user stories for public, student, teacher, and admin journeys, including validation, recovery, accessibility, responsive behavior, and decision-gated gaps.

- **2026-08-13:** Hardened the real-backend storage-denial regression by awaiting auth-runtime subscriptions and keeping peer verification inside coordinated browser auth operations.

- **2026-08-13:** Published a second logout invalidation after server revocation while still holding the cookie lock, clearing fresh peers whose bootstrap refresh queued ahead of logout.

- **2026-08-13:** Kept protected routes loading throughout joined peer session revalidation, returned only cache-accepted profile mutation results, and made real-backend mutation cleanup revision-aware without masking primary failures.

- **2026-08-13:** Coalesced callback-bootstrap invalidations into the owned OAuth completion and deferred mid-completion revalidation until after lease release, preventing cross-tab catch-up from deadlocking the cookie queue.

- **2026-08-13:** No frontend files changed for the backend PostgreSQL advisory-lock adapter correction.

- **2026-08-13:** Compensated cancelled OAuth rotations, deduplicated acknowledged invalidation catch-up, bound request admissions to disposable provider instances with fail-closed bridge reset, and enforced server profile revisions so stale PATCH/GET responses cannot replace newer cache state.

- **2026-08-10:** Separated caller cancellation from active cookie-request cancellation so refresh rotation stays serialized until the server settles, suppressed superseded refresh UI application, and aligned OAuth, timeout, synthetic, and real-backend regressions with the fail-closed queue contract.

- **2026-08-10:** Closed OAuth bootstrap ordering, pre-delivery cross-tab, anonymous optional-request, profile ownership, public IELTS config, and login-profile provenance gaps with lifecycle-bound authority regressions.

- **2026-08-10:** Revalidated queued refresh authority after acquiring the serialized cookie boundary, preventing a superseded peer refresh from rotating and revoking a newer login; added a lock-order regression for the CI-discovered race.

- **2026-08-10:** Restarted active `/me` ownership when the same user changes role without restarting for token rotation, and restored `ApiError` wrapping for anonymous required requests.

- **2026-08-10:** Scoped refresh single-flight to auth revisions, made active `/me` globally observed across routes, hardened auth invalidation publication identity/deduplication, simplified coordinator admission, and migrated Playwright auth setup away from legacy storage authority.

- **2026-08-10:** Replaced persisted bearer/profile replication with one booting/anonymous/authenticated in-memory coordinator, invalidation-only cross-tab revalidation, explicit request auth admission, actor-scoped cancellation/cache isolation, authoritative `/me` cache ownership, retryable transient profile errors, and synthetic auth-race CI coverage.

- **2026-08-10:** Extracted authentication restoration-baseline and profile-save lifecycle state into focused hooks, returning both consuming files below 300 lines and adding a regression that enforces the limit.

- **2026-08-10:** Refreshed dependency resolutions for patched brace expansion, Nano ID, HTTP client, and DOM sanitization releases after newly published advisories failed the frontend audit gate; retained the React Router 6 line pending a separate major-version migration.

- **2026-08-10:** Preserved validated provisional identity/role baselines across reload restoration so same-user refreshes keep peer requests alive, while real account or role changes still advance the shared epoch; committed confirmed profile PATCH responses before guarded reconciliation so GET failures report synchronization issues and late responses preserve newer drafts.

- **2026-08-03:** Assigned OAuth cancellation cleanup to one owner and converted authenticated storage removals into ordered logout tombstones, preventing competing lease release and stale peer authority when notification publication fails.

- **2026-08-03:** Verified destructive auth snapshot removal, kept restored bearers provisional until refresh, made BroadcastChannel notifications exception-safe, derived the Playwright server address from its configured URL, added restorable live profile/settings mutations, and split oversized profile validation coverage.

- **2026-08-03:** Made OAuth cancellation coverage await complete lease cleanup, preventing stale asynchronous teardown from making the following persistence-rejection regression flaky in CI.

- **2026-08-03:** Namespaced fallback profile invalidation IDs with a stable random publisher identity per tab, preventing cross-tab deduplication collisions when `randomUUID` is unavailable.

- **2026-08-03:** Published every profile invalidation through BroadcastChannel and localStorage, deduplicating shared publication IDs so mixed-capability peer tabs refetch exactly once.

- **2026-08-03:** Disabled Vite's automatic browser launch so repeated development-server starts remain in the terminal without stealing focus.

- **2026-08-03:** Revoked refresh cookies with fresh cleanup deadlines after rejected login, registration, refresh, or OAuth persistence, and replaced client-ordered profile response broadcasts with cross-tab invalidation plus guarded authoritative `/me` refetches.

- **2026-08-02:** Revoked cookies from rejected live logins, fenced failed refreshes against complete stored session versions, propagated same-session profile revisions despite storage failure, and made the live backend gates verify cookie revocation plus bearer-authenticated profile identity.

- **2026-08-02:** Cancelled unfinished OAuth completion from the callback route's actual unmount lifecycle and added a route-departure regression alongside the lower-level cancellation check.

- **2026-08-02:** Retired prior actors on unpersistable account switches, surfaced retryable server-logout failures, required authoritative profile baselines for editing, and made OAuth completion and abandoned-lease cleanup lifecycle-cancellable and deadline-bounded.

- **2026-08-02:** Applied volatile same-user role reductions to the initiating session as well as peers, aborted older bearer work, and removed persisted higher-authority snapshots when replacement writes fail.

- **2026-08-02:** Stopped unavailable-storage live logins from broadcasting sessions their initiating tab rejects, while retaining cross-tab fencing for logout and same-identity role downgrades.

- **2026-08-02:** Kept logout request fencing and cross-tab broadcasts active when both auth snapshot stores reject writes, with boundary and real-backend two-page regressions.

- **2026-08-02:** Preserved reload restoration through a per-tab auth snapshot when shared `localStorage` writes fail, while reporting that fallback distinctly from a shared commit.

- **2026-08-01:** Extended shared-epoch validation across bearer response acceptance and refresh retry admission, closing the event-delivery window after initial request admission.

- **2026-08-01:** Blocked bearer requests when storage already carries a newer cross-tab epoch and reset administrator settings drafts on authenticated session-generation changes.

- **2026-08-01:** Scoped the live cross-tab logout assertion to its marked invalid-bearer `/me` request so concurrent navigation/profile fetches cannot inflate the real 401 count.

- **2026-08-01:** Made cookie-queue deadline coverage deterministic by synchronizing a long-lived blocker before enqueuing a separately configured short-deadline operation.

- **2026-08-01:** Replaced the partial initials fallback with deterministic Unicode 17 UAX #29 segmentation, preserving Indic conjuncts, Hangul Jamo syllables, and Prepend sequences even without `Intl.Segmenter`.

- **2026-08-01:** Replaced the synthetic `/me` denial in live cross-tab ordering coverage with an invalid-bearer request to the real API, and added a grapheme-preserving initials fallback for browsers without `Intl.Segmenter`.

- **2026-08-01:** Stabilized the two-worker live-backend browser gate by provisioning enough local test-server refresh attempts for startup restoration and explicit cookie lifecycle coverage; no frontend runtime behavior changed.

- **2026-08-01:** Bound refresh retries to committed cross-tab snapshots, applied last-admitted login intent, ended terminal profile sessions, preserved grapheme initials, split oversized race suites, and expanded real-backend cookie/logout ordering coverage.

- **2026-08-01:** Removed the unsafe IndexedDB cookie-writer fallback and made refresh-cookie operations fail closed without Web Locks, with browser coverage proving no request starts and no cookie session is created.

- **2026-07-31:** Bounded complete auth-cookie lifecycles, renewed and fenced IndexedDB writers, suppressed stale login/registration commits, reused display-name validation across registration and admin creation, and exercised seeded real-backend sessions in CI.

- **2026-07-31:** Restricted default Playwright coverage to live-backend login and profile checks using environment-supplied account passwords, moving route-intercepted workflows behind an explicit mocked command.

- **2026-07-31:** Published ordered cross-tab session epochs, aborted stale bearer requests and refreshes, cleared authenticated caches in every tab, coordinated OAuth cleanup with restoration, preserved persistence on unmount cancellation, and split real-backend Playwright checks from the opt-in synthetic cookie harness.

- **2026-07-31:** Separated OAuth lock admission from network deadlines, invalidated authenticated caches on same-user role changes, preserved only editable profile fields across refresh races, and surfaced complete display-name validation feedback.

- **2026-07-31:** Allowed auth operations to proceed when session storage is unavailable and no authoritative OAuth reservation exists, while failing closed when active reservation ownership cannot be proven.

- **2026-07-31:** Moved OAuth reservations into the authoritative IndexedDB coordination database, so unreadable localStorage cannot make another tab bypass an active OAuth flow.

- **2026-07-31:** Routed every no-Web-Locks auth-cookie operation through one IndexedDB lease boundary, preventing readable, unreadable, and non-enumerable localStorage states from splitting cross-tab coordination.

- **2026-07-31:** Preserved cross-tab auth-cookie serialization through an atomic IndexedDB lease when Web Locks or localStorage locking is unavailable, with two-page access-denial and write-failure regressions.

- **2026-07-30:** Namespaced and atomically cleared authenticated queries across account generations, rejected late prior-session responses, recovered OAuth leases on cancellation and password fallback, made auth persistence failure-safe, terminated sessions on authorization drift, and added bounded upload-policy revalidation.

- **2026-07-29:** Added a recoverable localStorage mutex when Web Locks are unavailable and reconciled stale tabs to the authoritative identity returned by the shared refresh cookie.

- **2026-07-29:** Coordinated auth-cookie mutations across tabs and OAuth redirects, isolated upload-policy caches by role/session with cancellation, reused Unicode-safe shell initials, dedicated the E2E frontend port, labeled upload limits as MiB, and restored the profile header action layout.

- **2026-07-29:** Bound 401 retries to their initiating session, added abortable deadlines to every serialized auth-cookie mutation with late-response browser coverage, and made profile initials Unicode code-point safe.

- **2026-07-29:** Extracted refresh, restore, cancellation, and auth-bridge lifecycle coordination into a focused runtime hook, returning `AuthProvider` to its user-facing action and context boundary under the 300-line limit.

- **2026-07-29:** Made refresh-cookie serialization interruptible with a hard timeout, cleared logout identity immediately and again at its queued boundary, and verified hung-refresh cancellation with component, queue, and real-browser cookie regressions.

- **2026-07-29:** Serialized refresh-cookie mutations across refresh, login, registration, and logout so delayed responses cannot overwrite a newer account cookie; added a real Chromium/HTTP regression for the cross-session `Set-Cookie` race.

- **2026-07-29:** Mounted the authoritative identity profile observer in the profile commit-order regression, preventing zero-GC cache cleanup from making parallel component CI flaky.

- **2026-07-29:** Bound refresh retries and returned tokens to the initiating session, and scoped asynchronous profile commit ordering by account identity and generation.

- **2026-07-29:** Reconciled authoritative profile GET and PATCH responses through one identity-guarded session/cache path, preserved save completion across draft cancellation, and cancelled stale settings reads before installing saved values.

- **2026-07-29:** Versioned refresh-time user snapshots so delayed token refreshes preserve newer profile saves, and merged background upload-limit data role-by-role without discarding dirty values or their conflict baselines.

- **2026-07-29:** Propagated abort signals through profile reads and cancelled exact in-flight identity queries before refreshed-auth or successful-save cache writes, preventing older `/me` responses from restoring stale names.

- **2026-07-29:** Kept identity generations stable across same-user token refreshes and synchronized independently cached profile data from refreshed auth responses, preserving successful PATCH retries without stale-name shadowing.

- **2026-07-29:** Bound profile saves and cache entries to session identity, preserved fresh and dirty drafts correctly, submitted only dirty upload-policy roles with conflict detection, exposed admin profile navigation, and hardened Vitest workers against orphaned-process memory growth.

- **2026-07-29:** Added controlled student, teacher, and admin profile editing with inline validation and synchronized auth/cache state; replaced cosmetic admin settings with persisted role upload limits.

- **2026-07-29:** Moved retry-key preparation into the serialized contact mutation lifecycle, surfaced unavailable crypto as a visible error, and restricted form resets to the active submission.

- **2026-07-28:** Kept unresolved contact retry identities authoritative in memory when per-tab storage remains readable but quota-blocked writes fail, with recovery and regression coverage.

- **2026-07-28:** Preserved unresolved contact retry identities across route remounts with a bounded, expiring per-tab registry; rendered mobile destinations as native router links; and aligned no-POST email validation with the backend Zod contract.

- **2026-07-28:** Aligned contact name, email, subject, and message length validation with OpenAPI Unicode code-point semantics and added astral-character boundary tests.

- **2026-07-28:** Preserved unresolved contact retry keys per canonical fingerprint across A/B/A edits and forwarded sheet overlay refs for warning-free Radix Presence cleanup.

- **2026-07-28:** Capped Node and Vitest file-level test concurrency at two workers, preventing multi-gigabyte aggregate memory spikes while retaining parallel execution and regression coverage.

- **2026-07-28:** Restored mobile-sheet trigger focus, closed overlays on full router-entry changes without remounting triggers, preserved canonical retry identities, and cleared only edited validation fields.

- **2026-07-27:** Centralized exact public-route matching through React Router so trailing-slash and case aliases retain desktop and mobile current-page semantics.

- **2026-07-27:** No frontend application files changed for the contact database role and adapter-compatibility CI corrections.

- **2026-07-27:** Froze in-flight contact snapshots, reused idempotency keys for safe retries, rendered canonical and backend field errors, invalidated mobile sheets across routes and desktop breakpoints, and exposed current-page semantics.

- **2026-07-27:** Added a keyboard-accessible mobile public navigation sheet, removed dead-end footer destinations, and connected the CMS contact form to recoverable submission states with component regressions.

- **2026-07-27:** Strengthened OpenAPI regressions with bidirectional route equality, stale-operation detection, runtime error-shape checks, normalization and example constraints, and CI-gate coverage.

- **2026-07-27:** Added a source-backed contract regression that inventories mounted backend routes and protects every frontend-used OpenAPI path plus the named security-sensitive contract details.

- **2026-07-27:** No frontend application files changed for the concurrency-safe AI grade-feedback audit comparison.

- **2026-07-27:** No frontend application files changed for the grade attribution and AI feedback audit-semantic fixes.

- **2026-07-26:** No frontend application files changed for the failure-safe audit writer type-contract correction.

- **2026-07-26:** No frontend application files changed for the audit question-ID privacy and failure-safe logging fixes.

- **2026-07-26:** No frontend application files changed for the CMS audit-test organization follow-up.

- **2026-07-26:** No frontend application files changed for the provider identity boundary and transactional semantic audit-marker fixes.

- **2026-07-26:** Preserved exact unchanged assignment deadlines through minute-only controls, including sub-minute precision and the original occurrence of repeated DST wall times.

- **2026-07-25:** Preserved assignment due-date instants across `datetime-local` editing by formatting API timestamps in the user's local wall-clock timezone before submission.

- **2026-07-25:** No frontend application files changed for the provider-response model metadata boundary fix.

- **2026-07-25:** Preserved audit `entityId` values through admin API mapping and displayed them in the audit table with mapper and rendered-component regressions.

- **2026-07-25:** Updated the admin audit API and table to consume and display `schemaVersion` plus typed `eventData` instead of the legacy `diff` response.

- **2026-07-25:** Refreshed PostCSS and brace-expansion resolutions after newly published npm advisories failed the upstream dependency-audit gate, while retaining the SPA-compatible React Router line because no published release currently has a clean audit.

- **2026-07-24:** No frontend application files changed for the database seed-policy, bootstrap privilege, timeout, administrative test-client fixes, or follow-up runbook clarification.

- **2026-07-24:** No frontend application files changed for the backend owner-job, seed-lifecycle, and database-test cleanup fixes.

## Backend — DG-07 platform analytics (2026-09-22)

- Added admin-only bounded PostgreSQL report/CSV with UTC date/course scope, current eligible populations, distinct participation, explicit progress denominators, current submission/grade versions, and separate late-window/missing and IELTS/percentage metrics.
- Added server-timestamped daily activity facts, authenticated resource-open tracking, transactional learning-write triggers, deduplication, visible coverage start, RLS and column-only trusted aggregation grants. Published-course status is explicitly unavailable because no publication field exists.
- Real disposable PostgreSQL/API reconciliation, authorization, writes/replacements, boundary/deletion/zero cases, CSV content, migration replay/history/schema diffs and role/governance probes verified. Backend tests: 1,105 passed, 86 environment-gated skips. See `docs/admin-analytics.md` for definitions and verification limits.

## Frontend — DG-07 platform analytics (2026-09-22)

- Added discoverable admin analytics navigation/page, native UTC/course filters, daily chart with accessible table, current progress, submission/result tables, coverage/empty states, update time and CSV controls with a direct-link fallback. Opened NCE lessons record authorized participation without counting dashboard/path-list visits.
- Real Browser checks covered navigation, keyboard/date/course filters, empty/unavailable history, loading/error/retry, role protection and screenshot review; frontend tests: 270 unit and 267 component tests passed, plus types/lint/build.
- Acceptance remains partial: the available in-app browser did not expose a completed CSV file download, despite real CSV preparation and verified API content. Browser file saving is unverified; DG-07 is not marked PASS. Existing unrelated local changes were preserved.

## Backend — assignment-open review follow-up (2026-09-22)

- Existing single-assignment authorization/daily tracking verified against the real API and disposable database: inaccessible enrollment/publication returned 404, repeated opens deduplicated, and identity/time remained server-owned. No backend implementation or schema changes were needed; 19 focused analytics/authorization tests passed.

## Frontend — assignment-open review follow-up (2026-09-22)

- Connected the actual student assignment detail route to the authorized single-assignment request on open, including cached return navigation, without counting list/dashboard browsing. Added two route regression tests; all 269 component tests, typecheck, lint and build passed.
- Real Browser/API/database acceptance confirmed zero activity after login/dashboard/list, one daily fact after assignment-only reading, no submissions, cached reopens/deduplication, inaccessible assignment exclusion, and admin active count of one. CSV download was retried but file saving remains unverified in the available in-app browser; DG-07 remains partially verified.

## Backend — DG-07 CSV download verification (2026-09-26)

- Replayed all 86 migrations and reference seeds into disposable PostgreSQL 17 at port 55447; the real API used `nce_runtime`. Independent fixture reads reconciled both browser-saved reports with the actual filtered API: UTC boundaries, eligible populations, distinct participation, current progress, submission windows, score samples, a genuine zero, unavailable publication and formula-safe text. All 49 Alpha and 43 Beta fields matched, excluding only the separately validated snapshot generation time from cross-request equality.
- Five focused admin analytics regressions and the existing runtime-role boundary SQL probe passed. The probe initially used the runtime login and correctly failed to assume `anon`; rerunning its multi-role matrix as the migration owner passed. No backend application or schema changes were needed. Evidence: `docs/admin-analytics.md`, `/tmp/nce-dg07-download-20260926/verification.json` and retained browser-downloaded CSV copies.

## Frontend — DG-07 CSV download verification (2026-09-26)

- Actual Export CSV clicks in connected Chrome saved `admin-analytics.csv` (1,890 bytes) and `admin-analytics (2).csv` (1,627 bytes) under `/home/dinhquan/Downloads` for different course/date scopes. The prepared Alpha fallback saved `admin-analytics (1).csv`, byte-identical to the first export. Files were opened, parsed and hashed after browser saving; no direct API CSV retrieval was used as saving evidence. Changing scope removed the old fallback link. Filter, overview, progress, submission and result screenshots were inspected.
- DG-07 now passes using the prior complete acceptance checks plus this saved-file evidence. The in-app browser still emitted no download event after either export or fallback activation (8-second observation each), so that browser's saving remains unverified. Chrome's download-history URL was blocked by the browser tool policy; completed filesystem artifacts provide the saving evidence. Eight existing teacher analytics component checks also passed as supplemental regressions. No frontend application fix was needed; full suites/builds were not repeated for documentation-only changes. Existing local changes, including `package-lock.json`, were preserved. Task servers/database were stopped after verification.
