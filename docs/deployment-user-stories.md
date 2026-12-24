<!--
File: docs/deployment-user-stories.md
Purpose: Define the Oracle deployment rehearsal and the later OVHcloud migration.
Why: Keep the free rehearsal, paid migration, and public launch separately verifiable.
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

Follow the seven milestones below in order. Check an item only after verifying it. Record the release commit, environment, observed result, and redacted evidence for each story. Reuse the [existing end-to-end stories](e2e-user-stories.md) for application behavior.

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
- [ ] Start the release on a clean machine using the documented commands.

### DEP-03 — Manage environments and secrets (P0)

As the application owner, I want credentials to remain private and independent of application releases.

- [ ] Isolate development, rehearsal, and production configuration and document required variables.
- [ ] Preserve JWT signing keys across deployments and document secure restoration and rotation.
- [ ] Supply database owner credentials only to authorized, short-lived administrative jobs.
- [ ] Give the API and pg-boss separate restricted database credentials.
- [ ] Verify that Git, images, frontend bundles, and deployment logs contain no secrets.
- [ ] Confirm that deployment fails when required configuration is missing.

## M2 — Database and application initialization

### DEP-04 — Initialize a production-compatible database (P0)

As a developer, I want to initialize an empty PostgreSQL database reproducibly while preserving the existing access controls.

Follow the [production bootstrap](production-database-bootstrap.md), [migration governance](prisma-supabase-migration-governance.md), and [runtime role boundary](supabase-data-api-runtime-boundary.md) runbooks.

- [ ] Verify the required extensions, prerequisite roles, owner privileges, and role memberships.
- [ ] Verify separate, restricted logins for `nce_runtime` and `nce_job_runner`.
- [ ] Install pg-boss as the migration owner before applying all committed Prisma migrations.
- [ ] Verify the exact deployed migration history and checksums. Confirm both schema drift checks show zero differences.
- [ ] Pass the row-level security and runtime role probes.
- [ ] Run `seed:reference` twice without duplicating reference data or overwriting managed values.
- [ ] Pass the IELTS configuration readiness check.
- [ ] Confirm that PostgreSQL is inaccessible from the public internet.

### DEP-05 — Initialize rehearsal accounts and content (P0)

As a tester, I want representative accounts and coursework so I can exercise the hosted application without real student information.

- [ ] Provide a controlled rehearsal administrator and synthetic teacher and student accounts.
- [ ] Include courses, enrollments, assignments, historical submissions, and grades.
- [ ] Include NCE lessons and authorized test recordings for protected playback.
- [ ] Verify that rehearsal initialization cannot target production and preserves existing destructive demo-seed safeguards.
- [ ] Use no production credentials or real student records.

## M3 — Cloudflare and external integrations

### DEP-06 — Deploy the frontend through Cloudflare Pages (P0)

As a user, I want to open NCE over HTTPS and return directly to a lesson or assignment after refreshing the page.

- [ ] Build the frontend from the repository and serve the production output from `frontend/build` through Cloudflare Pages.
- [ ] Verify HTTPS, public routes, authenticated routes, and deep links after a hard refresh.
- [ ] Verify that the frontend uses the rehearsal API and exposes no backend secrets.
- [ ] Demonstrate that a failed frontend deployment leaves the previous working release available.

### DEP-07 — Connect the backend through Cloudflare Tunnel (P0)

As the application owner, I want authorized testers to reach the API without exposing the underlying server directly.

- [ ] Connect the tunnel to the API and verify access through the approved HTTPS hostname.
- [ ] Verify that unauthorized visitors cannot enter the rehearsal and that direct public connections to the API and database ports fail.
- [ ] Verify credentialed CORS for the approved frontend origin and rejection of unapproved browser origins.
- [ ] Verify that the proxy preserves client IPs for rate limiting and ignores untrusted forwarding headers.
- [ ] Exclude authenticated API responses from shared caches and sensitive request parameters from logs.
- [ ] Confirm that the tunnel reconnects automatically after reboot.

### DEP-08 — Preserve uploads and protected audio (P0)

As a student or teacher, I want recordings and course files to remain accessible after application updates and server restarts.

- [ ] Configure a private rehearsal R2 bucket isolated from future production storage.
- [ ] Verify authorized signed uploads and downloads and deny another student's access to private files.
- [ ] Upload, save, reload, and submit speaking recordings. Verify listening and NCE audio playback.
- [ ] Recreate the application container and verify both R2 file references and protected assets under `NCE_ASSET_ROOT`.
- [ ] Configure cleanup for abandoned staging objects without deleting accepted uploads.
- [ ] Verify that storage consumption can be monitored against the free allowance.

Reuse STU-05, STU-06, STU-09, STU-10, NCE-06, and the [R2 verification record](r2-storage-verification.md).

### DEP-09 — Verify hosted authentication and email delivery (P1)

As a user, I want to sign in, recover my account, and receive classroom messages in the hosted environment.

- [ ] Verify password login, refresh-cookie rotation, reload, and logout over HTTPS.
- [ ] Verify Google sign-in and account linking with approved rehearsal accounts.
- [ ] Confirm that OAuth redirects stay within approved application destinations.
- [ ] Deliver a password reset link and verify successful use, single-use enforcement, and expiry.
- [ ] Deliver an announcement and a scheduled reminder to controlled test recipients only.
- [ ] Check login and refresh behavior from a shared IP and record any unintended throttling.
- [ ] Keep test sends within the approved email allowance.

## M4 — Automated deployment and rollback

### DEP-10 — Deploy approved releases automatically (P1)

As a developer, I want an approved release to deploy without logging into the server for routine updates.

- [ ] Run the required CI checks in GitHub Actions and prevent release on failure.
- [ ] Build and publish compatible images identified by Git commit.
- [ ] Select the intended deployment environment and prevent overlapping deployments.
- [ ] Run migration preflight checks and confirm a recovery point before applicable schema changes.
- [ ] Require application readiness and critical smoke checks before reporting success.
- [ ] Make the release identifier and deployment outcome visible without server access.

### DEP-11 — Recover from a failed deployment (P1)

As the application owner, I want to recover from an unsuccessful release without losing committed work.

- [ ] Identify and retain the previous working frontend and backend releases.
- [ ] Demonstrate that a deliberately unhealthy rehearsal release fails verification.
- [ ] Restore the previous release when the database schema is compatible and verify preserved data.
- [ ] Demonstrate that a failed migration stops deployment.
- [ ] Document and rehearse recovery for incompatible schema changes using the database runbook.

## M5 — Reliability and routine operation

### DEP-12 — Recover services after interruption (P1)

As the application owner, I want NCE to resume normal operation after an ordinary crash or reboot without manual intervention.

- [ ] Terminate the backend process and verify automatic recovery.
- [ ] Reboot the host and verify database readiness, API startup, tunnel reconnection, and resumed background processing.
- [ ] Verify that graceful shutdown drains active workers before closing database connections.
- [ ] Interrupt a job and confirm that retry and deduplication behavior preserves the intended outcome.
- [ ] Verify that committed data and protected files survive the restart.

### DEP-13 — Back up and restore application data (P1)

As the application owner, I want to recover from losing the entire Oracle VM, including loss through reclamation.

- [ ] Schedule encrypted PostgreSQL logical backups and document retention and recovery of roles and grants.
- [ ] Keep a recovery copy outside the Oracle VM and account. Verify that retention bounds storage growth.
- [ ] Document recovery of curriculum audio and accepted R2 media.
- [ ] Demonstrate an alert for a failed backup.
- [ ] Restore into an isolated environment and compare account, submission, grade, and file-reference counts with the backup source.
- [ ] Verify representative restored records and media, and record the age of the latest recoverable data.

**Proposed recovery objective** — Lose at most six hours of database changes. This target awaits approval.

### DEP-14 — Monitor health and resource consumption (P1)

As the application owner, I want actionable alerts so that I can operate NCE without watching the server continuously.

- [ ] Detect an outage from outside the VM and trigger an alert on failed API readiness.
- [ ] Inspect CPU, memory, disk, and database utilization.
- [ ] Detect failed or stalled jobs and missed backups independently of API readiness.
- [ ] Monitor R2 storage, email consumption, and Oracle reclamation notices.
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

- [ ] Reproduce the 100-student X-07 fixture with 48 paced students and two teachers active.
- [ ] Repeat the comparable five-minute workload and run a longer sustained workload.
- [ ] Test shared-IP authentication, concurrent uploads and downloads, and submission bursts near a deadline.
- [ ] Measure CPU, memory, database connections, network usage, API p50/p95/p99, draft-save latency, and unexpected errors.
- [ ] Verify submission and grade integrity and check for unauthorized access after the workload.
- [ ] Compare results with the [adopted October 1 baseline](e2e-x07-performance-fixes.md) and [October 21 measurement](performance/x07/baseline-20261021/README.md). Record differences in environment and workload.

**Proposed targets awaiting approval**

- Sustain 50 paced users for 60 minutes.
- Keep ordinary API p95 below 500 ms and draft-save p95 below one second.
- Keep unexpected request errors below 0.5%.
- Observe zero lost submissions, unauthorized data access, or corrupted grades.

Record any shortfall. Completing the measurement does not grant production performance acceptance or close X-07.

### DEP-17 — Rebuild on a clean machine (P1)

As the application owner, I want to recreate NCE from documented configuration and backups so I can change providers or recover after VM loss.

- [ ] Rebuild on an isolated clean machine without relying on undocumented state from the original VM.
- [ ] Verify the release on ARM64 and AMD64 using available rehearsal infrastructure.
- [ ] Restore PostgreSQL, roles, application secrets, JWT keys, and protected curriculum assets.
- [ ] Verify existing R2 references and smoke-test authentication, submission, and grading.
- [ ] Start background processing without duplicating notifications or running two active senders.
- [ ] Record actual rebuild and restoration times. Add any missing steps to the procedure and repeat the affected checks.

### Rehearsal completion

**Stop after DEP-17.** The rehearsal is complete when all 17 P0 and P1 stories meet their approved criteria within the free budget. Retain the deployment, rollback, recovery, and rebuild evidence, the hosted workload results, and a list of open production decisions and defects.

## M7 — Production migration and launch (deferred)

### DEP-18 — Migrate to OVHcloud (P2)

As the application owner, I want to move to a paid VPS without changing public addresses or classroom behavior.

**Precondition** — The owner approves the purchase and migration after reviewing the rehearsal results and the total monthly cost.

- [ ] Confirm the selected VPS and associated services fit the approved budget.
- [ ] Provision the production host using the rehearsed procedure.
- [ ] Verify the release on the target architecture before switching traffic.
- [ ] Enter maintenance mode, drain writes and jobs, and take a final recovery point.
- [ ] Transfer only approved data and protected assets. Keep synthetic rehearsal records out of production.
- [ ] Switch Cloudflare connectivity while preserving public URLs and provider callbacks.
- [ ] Verify that only one environment processes production jobs.
- [ ] Verify data integrity and critical workflows and document how to reverse the cutover safely.
- [ ] Retain the Oracle environment until acceptance and separate approval to decommission it.

### DEP-19 — Approve public production launch (P2)

As the school owner, I want to confirm that NCE is ready before admitting real students.

- [ ] Publish approved Terms and Privacy content and verify registration links (DG-02).
- [ ] Confirm registration and approval policies and initialize the production administrator.
- [ ] Verify authorized curriculum content and the absence of synthetic accounts and data.
- [ ] Establish upload quotas, storage retention, and email delivery limits.
- [ ] Verify production backup restoration and meet approved performance criteria.
- [ ] Confirm that no critical deployment defects remain unresolved.
- [ ] Obtain the owner's explicit authorization before opening access to real students.

## Scope boundaries

Only fix defects that directly block an approved acceptance criterion within this milestone. Record other findings separately.

- Keep the existing single-server architecture. Exclude Kubernetes, microservices, Redis, autoscaling, multi-region hosting, high availability, and zero-downtime deployment work.
- Keep PostgreSQL, Express, pg-boss, and the current authentication and email providers. Exclude database engine changes, a Workers migration, authentication redesign, and new providers.
- Use existing monitoring tools. Exclude custom dashboards, a second application regression suite, and open-ended performance optimization.
- Defer new classroom features, UI redesign, AI activation, full curriculum creation, and a general-purpose content importer.
- Keep paid purchases, real student onboarding, and production cutover outside the Oracle rehearsal.
