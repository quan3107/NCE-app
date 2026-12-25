<!--
File: docs/deployment-user-stories.md
Purpose: Define the Oracle deployment rehearsal and the later OVHcloud setup.
Why: Keep the free rehearsal, paid setup, and public launch separately verifiable.
-->

# NCE deployment and hosting user stories

**The current milestone ends at DEP-17.** Prove that we can deploy, operate, recover, and rebuild NCE on a clean machine using only synthetic data and recurring free allowances. The Oracle VM should be disposable.

DEP-18 and DEP-19 describe future work. Buying a VPS, moving to production, and admitting real students each require explicit approval. This document records planned work only.

## Scope and sequence

- **P0 · Deployment foundation** — 8 planned stories, DEP-01 through DEP-08.
- **P1 · Rehearsal acceptance** — 9 planned stories, DEP-09 through DEP-17.
- **P2 · Production** — 2 deferred stories, DEP-18 and DEP-19.

Use one Oracle Always Free ARM VM for the Express API, its existing pg-boss workers, and PostgreSQL 17. Package the services with Docker Compose and use GitHub Actions for releases. Use Cloudflare Pages for the React frontend, Cloudflare Tunnel for backend access, private R2 storage for uploads, and a persistent mount for protected NCE audio. Keep Google OAuth and Brevo in the rehearsal and leave AI feedback disabled.

The rehearsal budget is **$0/month**. Use an existing approved domain and controlled test accounts. If a required resource cannot be obtained within the free allowances, record the affected story as blocked. The future production budget is **$10/month**.

Work through the milestones in order, closing dependent checks when their prerequisites are ready. Check an item only after verifying it. Record the release commit, environment, observed result, and redacted evidence for each story. Reuse the [existing end-to-end stories](e2e-user-stories.md) for application behavior.

## M1 — Portable deployment infrastructure

### DEP-01 — Provision a free rehearsal environment (P0)

As the application owner, I want a free cloud environment so I can validate deployment without recurring hosting expenses.

- [ ] Provision an eligible Oracle ARM VM within the recurring Always Free allowances, independent of promotional credits.
- [ ] Install a supported Linux distribution, Docker, and Docker Compose.
- [ ] Use SSH keys for administration and a dedicated account for the application.
- [ ] Restrict administrative access and close unnecessary inbound ports.
- [ ] Document the resource allocation and repeatable setup steps.

### DEP-02 — Containerize the application (P0)

As a developer, I want the same release to run on Oracle and OVHcloud so that changing hosts requires no application rewrite.

- [ ] Build the backend with Node.js 24 for both `linux/arm64` and `linux/amd64`.
- [ ] Define the application services in Docker Compose and pin PostgreSQL to major version 17.
- [ ] Start the existing pg-boss runner with the API without a separate worker service.
- [ ] Preserve the database and protected curriculum audio when containers are recreated.
- [ ] Start services automatically after reboot and detect unsuccessful startup through readiness checks.
- [ ] Verify that the images contain no development credentials or production secrets.
- [ ] On a clean machine, apply DEP-03 configuration, start PostgreSQL and complete DEP-04 before starting the API. Verify that missing IELTS configuration blocks production startup.

### DEP-03 — Manage environments and secrets (P0)

As the application owner, I want credentials to remain private and independent of application releases.

- [ ] Isolate development, rehearsal, and production configuration and document required variables.
- [ ] Require `NODE_ENV=production` in rehearsal and production. Verify that `x-user-id` and `x-user-role` alone cannot authenticate a request.
- [ ] Preserve the JWT keypair across routine releases and document secure recovery. Rehearse rotation. Replacing the single RSA pair immediately invalidates outstanding 15-minute access tokens and signed NCE audio URLs. Verify refresh and audio URL renewal.
- [ ] Supply database owner credentials only to authorized, short-lived administrative jobs.
- [ ] Give the API and pg-boss separate restricted database credentials.
- [ ] Verify that Git, images, frontend bundles, and deployment logs contain no secrets.
- [ ] Fail deployment preflight on missing required settings, including the target bucket's required `R2_*` variables. Require an explicit `GOOGLE_REDIRECT_URI` matching the registered HTTPS callback to prevent fallback to forwarded headers.
- [ ] Require an R2 write/read check and verify the Google redirect destination before accepting a release. The API reads R2 configuration on demand, so `/health` can pass while file requests return 503.

## M2 — Database and application initialization

### DEP-04 — Initialize a production-compatible database (P0)

As a developer, I want to initialize an empty PostgreSQL database reproducibly while preserving the existing access controls.

Apply the database checks in [production bootstrap](production-database-bootstrap.md), [migration governance](prisma-supabase-migration-governance.md), and [runtime role boundary](supabase-data-api-runtime-boundary.md) to self-hosted PostgreSQL 17. Skip Supavisor, provider-specific addresses, `supabase_admin` grants and dashboard steps. Verify `pg_graphql` is absent and review privileges, indexes and query plans locally in place of Supabase advisors.

- [ ] Adapt the [plain PostgreSQL role SQL](../backend/README.md#local-database-role-bootstrap) with unique secrets. As `postgres`, verify `citext` is available and create `anon`, `authenticated`, `authenticator` and `service_role` as non-login roles. Only `service_role` gets `BYPASSRLS` among these four.
- [ ] Create restricted `NOINHERIT` logins and run `GRANT CONNECT ON DATABASE <target> TO nce_runtime, nce_job_runner`. As `postgres`, grant `service_role` to `nce_runtime` with `ADMIN FALSE, SET TRUE, INHERIT FALSE`. Leave the worker without memberships. Migrations create the two `nce_app_*` request roles.
- [ ] Build a short-lived owner image from the release with Prisma CLI, `tsx`, scripts, seed sources, schema, generated client and migrations. Use `runOwnerJob.ts` with a private `DIRECT_URL`. Every non-loopback host, including Compose host `postgres`, requires strict TLS, a matching server certificate and `DIRECT_DATABASE_CA_CERT_PATH`.
- [ ] Run `pgboss:install` as `postgres` before `prisma:migrate:deploy`.
- [ ] Verify the exact deployed migration history and checksums. Confirm both schema drift checks show zero differences.
- [ ] Pass `runtimeRoleBoundary.probe.sql` and `schemaGovernance.probe.sql` under `backend/tests/prisma`. Verify row-level security and exactly three SET-only memberships for `nce_runtime`, all granted by `postgres`.
- [ ] Run `seed:reference` twice without duplicating reference data or overwriting managed values.
- [ ] Pass the IELTS configuration readiness check.
- [ ] Confirm that PostgreSQL is inaccessible from the public internet.

### DEP-05 — Initialize rehearsal accounts and content (P0)

As a tester, I want representative accounts and coursework so I can exercise the hosted application without real student information.

- [ ] Define a one-time, owner-approved job to create the first administrator with unique credentials in an explicitly verified environment. Refuse repeat creation. Self-registration permits only students and teachers.
- [ ] Use a separate rehearsal-only fixture job for synthetic teachers and students. Verify the target database and bucket against a rehearsal allowlist and apply DEP-09 email restrictions before writing. Keep `seed:demo*` blocked under `NODE_ENV=production` and exclude demo passwords.
- [ ] Include courses, enrollments, assignments, historical submissions, and grades.
- [ ] Include NCE lessons and authorized test recordings for protected playback.
- [ ] After DEP-08 storage setup, attach an authorized R2 recording to the IELTS listening assignment and verify playback. The bundled fixture leaves `audioFileId` null.
- [ ] Use no production credentials or real student records.

## M3 — Cloudflare and external integrations

### DEP-06 — Deploy the frontend through Cloudflare Pages (P0)

As a user, I want to open NCE over HTTPS and return directly to a lesson or assignment after refreshing the page.

- [ ] Serve the frontend and API over HTTPS on sibling hosts under one registrable domain per environment. This keeps the API's host-only `SameSite=Lax` cookies usable from the frontend.
- [ ] Add a build check that fails if `VITE_API_BASE_URL` is missing or differs from the environment's HTTPS API URL ending in `/api/v1`. The current client only warns at runtime when it is missing.
- [ ] Apply DEP-07 access rules before publishing `frontend/build` through Cloudflare Pages. Redirect the production `*.pages.dev` alias to the gated custom host and disable or [restrict preview URLs](https://developers.cloudflare.com/pages/configuration/preview-deployments/). Verify neither path bypasses the gate.
- [ ] Verify HTTPS, public routes, authenticated routes, and deep links after a hard refresh.
- [ ] Verify that the frontend uses the rehearsal API and exposes no backend secrets.
- [ ] Demonstrate that a failed frontend deployment leaves the previous working release available.

### DEP-07 — Connect the backend through Cloudflare Tunnel (P0)

As the application owner, I want authorized testers to reach the API without exposing the underlying server directly.

- [ ] Connect the tunnel to the API. Confirm that direct public connections to the API and database ports fail.
- [ ] On both custom hosts, use [Cloudflare custom rules](https://developers.cloudflare.com/waf/custom-rules/) to block traffic by default. Allow only dedicated tester and test-runner egress IPs plus the narrow monitor exception below. Verify that an outside client cannot register even without a browser. Student registration currently activates accounts immediately.
- [ ] From approved sources, test `OPTIONS`, the browser's Google callback, signed audio range requests, smoke checks and hosted load without interactive challenges. Limit the external monitor's separate IP to `GET /health` on the API. Verify unapproved sources cannot use any of these paths.
- [ ] Put the primary HTTPS frontend origin first in `CORS_ALLOWED_ORIGINS` for reset and notification links. Verify credentialed CORS and absence of CORS grants for unapproved origins.
- [ ] Set `TRUST_PROXY` to the actual trusted proxy addresses. The production `loopback` default misses a separate `cloudflared` container. Verify rate limiting sees the client IP even with spoofed forwarding headers.
- [ ] Add `Cache-Control: private, no-store` to authenticated responses and signed NCE audio, including partial responses from `sendFile()`. Bypass edge caching and verify a repeat request cannot retrieve cached private data.
- [ ] Add backend log redaction. Omit sensitive headers, cookies, signed URLs and query values such as `token`, `code` and `state` from application, proxy and edge logs. Check with synthetic markers.
- [ ] Confirm that the tunnel reconnects automatically after reboot.

### DEP-08 — Preserve uploads and protected audio (P0)

As a student or teacher, I want recordings and course files to remain accessible after application updates and server restarts.

- [ ] Configure a private rehearsal R2 bucket isolated from future production storage.
- [ ] Limit bucket CORS to the exact frontend origin. Allow `PUT`, `GET`, `HEAD` and the `Content-Type` header. Expose `ETag`, `Content-Length` and `Content-Type`. Test direct browser uploads and preflights.
- [ ] Verify authorized signed uploads and downloads and deny another student's access to private files.
- [ ] Upload, save, reload, and submit speaking recordings. Verify listening and NCE audio playback.
- [ ] Recreate the application container and verify both R2 file references and protected assets under `NCE_ASSET_ROOT`.
- [ ] Expire abandoned `pending/` objects after the upload window. Prove that the lifecycle rule excludes accepted `uploads/` objects.
- [ ] Measure stored bytes and Class A and B operations against the free allowances.

Reuse STU-05, STU-06, STU-09, STU-10, NCE-06, and the [R2 verification record](r2-storage-verification.md).

### DEP-09 — Verify hosted authentication and email delivery (P1)

As a user, I want to sign in, recover my account, and receive classroom messages in the hosted environment.

- [ ] Verify password login, refresh-cookie rotation, reload, and logout over HTTPS.
- [ ] Verify Google sign-in and account linking through the DEP-07 gate with approved rehearsal accounts. Confirm the registered API callback ends in `/api/v1/auth/google/callback`.
- [ ] Confirm that OAuth redirects stay within approved application destinations.
- [ ] Deliver a password reset link and verify successful use, single-use enforcement, and expiry.
- [ ] Deliver an announcement and a scheduled reminder to controlled test recipients only.
- [ ] Check login and refresh behavior from a shared IP and record any unintended throttling.
- [ ] Verify the Brevo sender and [outbound IP policy](https://help.brevo.com/hc/en-us/articles/5740111683858-Authorize-and-block-IP-addresses-for-API-and-SMTP-security). Restrict rehearsal mail to approved recipients before creating fixtures. Count all sends against [Brevo's free allowance](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan) of 300 per day.

## M4 — Automated deployment and rollback

### DEP-10 — Deploy approved releases automatically (P1)

As a developer, I want an approved release to deploy without logging into the server for routine updates.

- [ ] Run the required CI checks in GitHub Actions and prevent release on failure.
- [ ] Build and publish compatible images identified by Git commit.
- [ ] Select the intended deployment environment and prevent overlapping deployments.
- [ ] Connect GitHub Actions over SSH through a separate Cloudflare Tunnel hostname with an Access service token, pinned host key and deployment key restricted to the release command. Keep public SSH closed. Give only the host's DEP-04 owner job access to `DIRECT_URL`.
- [ ] Run migration preflight before maintenance. For schema changes, block normal API traffic at the edge, drain in-flight requests and pg-boss jobs, then stop the API and confirm no writers remain. Take and verify a recovery point **after** the drain, before applying migrations.
- [ ] Add a way to start the API with workers paused. Keep maintenance in place while the host runs both DEP-04 probes and checks readiness. Run HTTPS smoke tests from an approved DEP-07 address without allowing GitHub's shared runner IP ranges. Resume and verify one pg-boss runner before reopening traffic.
- [ ] Make the release identifier and deployment outcome visible without server access.

### DEP-11 — Recover from a failed deployment (P1)

As the application owner, I want to recover from an unsuccessful release without losing committed work.

- [ ] Identify and retain the previous working frontend and backend releases.
- [ ] Demonstrate that a deliberately unhealthy rehearsal release fails verification.
- [ ] Restore the previous release when the database schema is compatible and verify preserved data.
- [ ] Demonstrate that a failed migration stops deployment.
- [ ] For an incompatible migration, keep maintenance in place, restore the post-drain backup under DEP-13 and start the compatible release. Compare the last committed submissions, grades and file references with the pre-migration record before resuming service.
- [ ] If writes have already resumed, stop them and reconcile subsequent commits before any restore. Demonstrate that rollback preserves every acknowledged submission.

## M5 — Reliability and routine operation

### DEP-12 — Recover services after interruption (P1)

As the application owner, I want NCE to resume normal operation after an ordinary crash or reboot without manual intervention.

- [ ] Terminate the backend process and verify automatic recovery.
- [ ] Reboot the host and verify database readiness, API startup, tunnel reconnection, and resumed background processing.
- [ ] Wire `stopJobRunner()` into `server.ts` shutdown. On `SIGINT` and `SIGTERM`, verify that HTTP requests and active jobs drain before `shutdownPrisma()` and process exit.
- [ ] Interrupt deadline scheduling and `cleanup.retention`. Verify retries preserve deduplication and idempotence.
- [ ] Interrupt an email in `sending`. Verify the next recovery pass after the 15-minute lease marks it `delivery_unknown` for manual reconciliation without automatic resend.
- [ ] Verify that committed data and protected files survive the restart.

### DEP-13 — Back up and restore application data (P1)

As the application owner, I want to recover from losing the entire Oracle VM, including loss through reclamation.

- [ ] Schedule encrypted PostgreSQL logical backups. Maintain a separate, protected record of cluster roles, memberships and grantors for recovery because a database dump omits cluster roles.
- [ ] Keep a recovery copy outside the Oracle VM and account. Verify that retention bounds storage growth.
- [ ] Keep independent recovery copies of `NCE_ASSET_ROOT` and accepted R2 media. Restore a missing file from each in isolation, compare checksums and verify authorized playback. If the target bucket changes, reconcile `files.bucket` and object keys before testing downloads.
- [ ] Demonstrate an alert for a failed backup.
- [ ] Restore in isolation with workers paused and outbound email blocked. Recreate all roles, including the request roles, before restoring objects. Restore grants with the original grantors and rerun both DEP-04 probes.
- [ ] Compare account, submission, grade and file-reference counts and representative records with the backup snapshot. Record the age of the latest recoverable data.
- [ ] Revoke all restored 14-day refresh sessions, clear pending reset tokens and Google link challenges, and reconcile later password, role and suspension changes. Keep unverifiable accounts locked. Verify revoked sessions and consumed reset links fail even with the same JWT keys.
- [ ] Keep access closed until previously signed NCE audio URLs expire or rotate the signing key under DEP-03. These URLs carry no session ID.
- [ ] Reconcile queued and in-flight notifications with delivery records. Hold uncertain sends for review. Confirm the old sender is stopped before enabling one replacement and lifting outbound restrictions.

**Proposed recovery objective** — Lose at most six hours of database changes. This target awaits approval.

### DEP-14 — Monitor health and resource consumption (P1)

As the application owner, I want actionable alerts so that I can operate NCE without watching the server continuously.

- [ ] Probe `GET /health` from the DEP-07 monitor IP outside the VM. Trigger an alert on failed readiness, timeout or unexpected access challenge.
- [ ] Inspect CPU, memory, disk, and database utilization.
- [ ] Detect failed or stalled jobs and missed backups independently of API readiness.
- [ ] Track R2 storage and Class A and B operations, including recovery copies and tests. Alert before reaching free storage, operation or email limits and monitor Oracle reclamation notices.
- [ ] Document automatic host security updates and verify log rotation and redaction.

## M6 — Hosted acceptance and portability

### DEP-15 — Verify classroom workflows on the hosted release (P1)

As a school administrator, I want evidence that the hosted application supports normal classroom operations.

Run this subset of the [existing acceptance catalog](e2e-user-stories.md) against the hosted rehearsal.

- [ ] Sign in with a password and Google, restore a session, verify role isolation, and recover a password (AUTH-06, AUTH-09, AUTH-11, AUTH-12, DG-01).
- [ ] Submit a file and retrieve an authorized download (STU-05, STU-06).
- [ ] Complete writing, reading, listening, and speaking assignments (STU-07 through STU-10).
- [ ] Publish a grade and verify that the student sees the official result (GRADE-03, STU-14).
- [ ] Play protected NCE media and continue a completed lesson (NCE-06, NCE-08).
- [ ] Deliver course announcements and deadline reminders (DG-05, DG-06).
- [ ] Check browser results against authoritative server state and verify denial of cross-user access.
- [ ] Inspect representative desktop and physical mobile flows and document results and defects.

### DEP-16 — Measure the target classroom workload (P1)

As the application owner, I want hosted performance evidence so I can decide whether to move to a paid VPS.

- [ ] Reproduce the 100-student X-07 fixture with 48 paced students and two teachers active. Suppress outbound mail for all bulk fixtures, including retries. Four courses with 50 enrollments and six deadlines each can queue 1,200 emails when they enter the 24-hour reminder window.
- [ ] Adapt `docs/performance/x07/load.mjs` for hosted HTTPS from an approved external runner. Replace loopback IPs and direct database queries with real client addresses and separate host-side data checks. Keep a cookie jar per user and rotate refresh cookies across successive 15-minute access-token expiries.
- [ ] Preserve the five-minute comparison with the same ramp, warmup, workload and 3–8 second pacing. Measure the 60-minute run separately and report how many users remained active throughout.
- [ ] Stagger normal refreshes. Separately test 50 simultaneous refreshes from one IP against the default 30 per route per minute and the shared-IP 15-minute lockout after five failed password attempts. Record throttling and recovery without disabling limits.
- [ ] Measure concurrent uploads, downloads and deadline submission bursts separately. Report file transfer, R2 promotion (`POST /api/v1/files/complete`) and analytics CSV export latencies outside ordinary API p95.
- [ ] Measure CPU, memory, database connections, network usage, API p50/p95/p99, draft-save latency, and unexpected errors.
- [ ] **Mandatory for every run** — Reconcile acknowledged submissions and grades against server records and test cross-user isolation. Any lost submission, corrupted grade or unauthorized access blocks acceptance regardless of timing targets.
- [ ] Compare results with the [adopted October 1 baseline](e2e-x07-performance-fixes.md) and [October 21 measurement](performance/x07/baseline-20261021/README.md). Record differences in environment and workload.

**Proposed targets awaiting approval**

- Sustain 50 paced users for 60 minutes.
- Keep ordinary API p95 below 500 ms and draft-save p95 below one second.
- Keep unexpected request errors below 0.5%.

Record any shortfall. Completing the measurement does not grant production performance acceptance or close X-07.

### DEP-17 — Rebuild on a clean machine (P1)

As the application owner, I want to recreate NCE from documented configuration and backups so I can change providers or recover after VM loss.

- [ ] Rebuild on an isolated clean machine without relying on undocumented state from the original VM.
- [ ] Verify ARM64 on Oracle and AMD64 on an available local x86-64 machine or a GitHub Actions runner within the free budget. Use isolated test credentials and data for CI.
- [ ] Repeat DEP-13 recovery, including media restoration, account and queue reconciliation and both DEP-04 probes. Restore rehearsal secrets and JWT keys securely and verify old sessions stay revoked.
- [ ] Verify R2 references and smoke-test authentication, submission and grading. Check the Brevo sender and new outbound IP against the account policy before a controlled test send.
- [ ] Confirm only the replacement processes jobs and no notification is delivered twice.
- [ ] Record actual rebuild and restoration times. Add any missing steps to the procedure and repeat the affected checks.

### Rehearsal completion

**Stop after DEP-17.** The rehearsal is complete when all 17 P0 and P1 stories meet their approved criteria within the free budget. Retain the deployment, rollback, recovery, and rebuild evidence, the hosted workload results, and a list of open production decisions and defects.

## M7 — Production setup and launch (deferred)

### DEP-18 — Initialize production on OVHcloud (P2)

As the application owner, I want to reuse the rehearsed deployment process on a paid VPS while keeping test data out of production.

**Precondition** — The owner approves purchase and production setup after reviewing the rehearsal results and total monthly cost. Migrating an existing live database would require a separate cutover plan.

- [ ] Confirm the selected VPS and associated services fit the approved budget.
- [ ] Provision a fresh production host, database, bucket, credentials and JWT keys. Restrict both production hosts to approved operators and block public registration through DEP-19.
- [ ] Run DEP-04, including `seed:reference`, on the empty production database. Load only approved curriculum, CMS content and protected media. Exclude Oracle snapshots, accounts, queues and uploads.
- [ ] Configure production Pages and Tunnel hostnames, cookie and CORS checks, Google callbacks and bucket CORS. Verify the Brevo sender and outbound IP on the new host.
- [ ] Verify the target architecture, readiness, data integrity and one production job runner behind the gate. Confirm a recovery point and the DEP-11 rollback procedure before opening access. Never route production traffic to Oracle.
- [ ] Keep Oracle isolated pending separate decommission approval. Preserve rebuild evidence independently in case Oracle reclaims the VM.

### DEP-19 — Approve public production launch (P2)

As the school owner, I want to confirm that NCE is ready before admitting real students.

- [ ] Publish approved Terms and Privacy content and verify registration links (DG-02).
- [ ] Use the DEP-05 administrator job once for the authorized production owner. Verify administrative access and registration and approval policies while public access remains closed.
- [ ] Verify authorized curriculum content and the absence of synthetic accounts and data.
- [ ] Establish upload quotas, storage retention, and email delivery limits.
- [ ] Verify production backup restoration and meet approved performance criteria.
- [ ] Confirm that no critical deployment defects remain unresolved.
- [ ] Obtain the owner's explicit authorization before opening access to real students. Lift only the approved production restrictions and verify public sign-in and registration behavior.

## Scope boundaries

Only fix defects that directly block an approved acceptance criterion within this milestone. Record other findings separately.

- Keep the existing single-server architecture. Exclude Kubernetes, microservices, Redis, autoscaling, multi-region hosting, high availability, and zero-downtime deployment work.
- Keep PostgreSQL, Express, pg-boss, and the current authentication and email providers. Exclude database engine changes, a Workers migration, authentication redesign, and new providers.
- Use existing monitoring tools. Exclude custom dashboards, a second application regression suite, and open-ended performance optimization.
- Defer new classroom features, UI redesign, AI activation, full curriculum creation, and a general-purpose content importer.
- Keep paid purchases, real student onboarding, and production cutover outside the Oracle rehearsal.
