<!-- deploy/environments.md separates local inputs from release settings and identifies their consumers. -->

# Environment isolation

Keep each environment's settings, database, RSA keypair and protected assets
separate. Reuse the same environment's keypair across releases. Never copy a
developer environment file to a deployment host.

- **Development** uses [the local setup](../README.md#2-configure-environment-files).
  The API reads `backend/.env`. Owner commands use `backend/.env.local`.
  Vite can read `frontend/.env`. Use the tracked backend examples only as
  templates. Keep generated files in `backend/keys/` private.
- **Offline rehearsal** uses [private Compose](README.md) with a fresh project,
  a private settings directory outside the checkout and synthetic values.
  Compose maps `NCE_RUNTIME_PASSWORD` and `NCE_JOB_PASSWORD` into separate
  URLs. `NCE_REHEARSAL_DIR` selects the key files, PostgreSQL password file
  and audio source. Neither service publishes ports. This exercise cannot
  validate external providers.
- **Hosted rehearsal** uses controlled test accounts, a separate private
  bucket and rehearsal origins. **Production** requires explicit approval
  and its own credentials, origins, data and bucket. Inject only the selected
  target's settings at runtime. Keep owner inputs in a separate administrative
  job. Build the frontend with only the chosen public API base.

## Hosted API and in-process worker

Use `NODE_ENV=production` for every rehearsal and production process. The
backend skips its development dotenv load in production. Set inputs explicitly
and avoid inherited developer settings. Do not pass runtime secrets as build
arguments or print environment dumps, expanded Compose files or provider URLs
containing credentials.

- Set `DATABASE_URL` for `nce_runtime` and `JOB_DATABASE_URL` for
  `nce_job_runner`. Use separate passwords on the same database. The latter
  connects pg-boss to its queue. Both connections live in the API process.
- Set `JWT_PRIVATE_KEY_PATH` and `JWT_PUBLIC_KEY_PATH` to the matching RSA
  files. Mount both and the protected audio directory at `NCE_ASSET_ROOT`
  read-only and readable by the non-root API user.
- Set `CORS_ALLOWED_ORIGINS` to comma-separated frontend origins without
  paths. Set `TRUST_PROXY` to the actual trusted proxy addresses or CIDRs.
  `PORT` defaults to 4000. Leave `AUTH_GOOGLE_TEST_FIXTURE_ENABLED` and
  `AI_FEEDBACK_ENABLED` disabled.
- Provide `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and the exact registered
  HTTPS `GOOGLE_REDIRECT_URI` ending in `/api/v1/auth/google/callback`.
  Without an explicit callback the application can derive a destination from
  request headers. Verify the actual authorization redirect before release.
- Provide `BREVO_API_KEY`, `BREVO_SENDER_NAME` and `BREVO_SENDER_EMAIL` for
  the approved sender.
- Set `NCE_MAIL_ENVIRONMENT=rehearsal` and `NCE_REHEARSAL_RECIPIENTS` to
  the owner-approved, comma-separated list of exact lowercase test mailboxes
  without spaces or wildcards. Private Compose fixes the mode to rehearsal.
  An empty list blocks all delivery. A missing mode also blocks hosted sends.
  Only a separately approved future production installation may set
  `NCE_MAIL_ENVIRONMENT=production` and omit the list.
- Provide `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` and
  `R2_SECRET_ACCESS_KEY`. Match `R2_JURISDICTION` to the bucket when it
  differs from `default`. The storage client loads these settings on demand.
  Require a private write and read before release.

Run the [offline preflight](preflight/README.md) before every hosted start.
The [startup parser](../backend/src/config/env.ts) does not enforce every
hosted requirement. A healthy API can still have an incorrect callback or
[unconfigured storage](../backend/src/config/r2.ts).

## Before creating rehearsal accounts

Compare the effective API settings privately with the approved list, including
every fixture mailbox. Before first startup verify the rendered Compose settings
privately. When changing the list, stop the API before editing the settings,
then run `rehearsal_compose up -d --force-recreate --wait api`. A restart alone
keeps the old environment. Verify the effective settings in the running process.
For example, supply the independently approved comma-separated list as one
line in a private file outside Git and require exit zero without printing it.

```bash
rehearsal_compose exec -T api node --input-type=module -e '
  import { readFileSync } from "node:fs"
  import { approvedRecipients } from "./dist/config/rehearsalMail.js"
  const expected = readFileSync(0, "utf8").replace(/\n$/, "")
  approvedRecipients(expected)
  if (process.env.NCE_MAIL_ENVIRONMENT !== "rehearsal" ||
      process.env.NCE_REHEARSAL_RECIPIENTS !== expected) process.exit(1)
' < "$d/approved-recipients"
```

Exercise the shared
password reset and notification delivery boundary offline with
`cd backend && NODE_ENV=test node_modules/.bin/vitest run tests/utils/rehearsalMail.test.ts`.
Require the approved destination to reach the fake transport and all other
destinations to fail before sending. A rejected send can leave a queued retry.
Keep the restriction in place for the lifetime of the rehearsal, including
after restarts and restores. Never repurpose this database for production.
Before hosted fixtures, also verify the Brevo sender and outbound IP policy
under DEP-09. Local tests cannot establish provider access or delivery.

## Other consumers

The [owner launcher](../backend/scripts/runOwnerJob.ts) takes `DIRECT_URL`
only for short-lived administration. Supply `DIRECT_DATABASE_CA_CERT_PATH`
for every non-loopback owner endpoint. Keep both settings and the database
owner's password file away from the API and frontend.

The browser receives `VITE_API_BASE_URL` at build time. Use the public HTTPS
API base ending in `/api/v1`. Set `NCE_APPROVED_API_BASE_URL` from an independent
environment approval record in the build process. Never copy the candidate
value to approve it. Only `VITE_API_BASE_URL` may use the public prefix.
Builds ignore frontend dotenv files. Development still loads them.

Git ignores local environment files and the documented key directory.
Ignore rules do not protect previously tracked files, forced additions or
arbitrary settings files. Keep private directories outside the repository,
restrict access to the intended readers and retain only redacted evidence.
