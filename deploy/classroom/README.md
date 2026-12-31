<!-- deploy/classroom/README.md records local coverage and keeps hosted acceptance separate. -->
# Classroom release checks

Use the [DEP-15 subset](../../docs/deployment-user-stories.md#dep-15--verify-classroom-workflows-on-the-hosted-release-p1)
of the [acceptance catalog](../../docs/e2e-user-stories.md). Track access
(#309), files (#310), IELTS (#311), grades (#312), lessons (#313) and
delivery (#314) separately. Keep each open through hosted verification.

## Local access evidence

On an isolated network with loopback only, use the [CI browser job](../../.github/workflows/ci.yml)
setup with locked dependencies, synthetic settings, fresh test keys and
a disposable PostgreSQL 17 database. Check all database URLs before
migration or seeding. Never use the demo seed or test provider on a host
serving users. Use a separate database for the database tests.

With the CI browser fixtures, test password and compiled API command,
run from `frontend/` with `DIRECT_URL` unset and workers paused
(`NCE_WORKERS_PAUSED=true`). Use a private temporary output directory
and delete local test artifacts after inspection.

```bash
results=$(mktemp -d)
unset PLAYWRIGHT_BACKEND_HEALTH_URL
export PLAYWRIGHT_BASE_URL=http://127.0.0.1:3010
export PLAYWRIGHT_API_BASE_URL=http://127.0.0.1:4000/api/v1
export PLAYWRIGHT_BACKEND_COMMAND='npm start'
CI=true AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS=100 npm run e2e -- real-backend.spec.ts --workers=1 --retries=0 --reporter=list --output="$results/roles"
CI=true npm run e2e:oauth -- real-backend-oauth.spec.ts --workers=1 --retries=0 --reporter=list --output="$results/oauth"
```

Three Chromium password session checks, twelve independent homepage checks and
seven local OAuth cases passed. **AUTH-11 remains a defect.** Open
a fresh profile tab with refresh held, then release it. Hold both
`/me` responses. Release navigation first, then repeat with the editor
first. Test fresh tabs and reloads in each order. Allow up to three
seconds for the first response to update the UI. Monitor loading
through the last release. Then require the correct route, navigation,
identity and enabled editor. Missing Vite caller frames, missing
responses and failures to settle fail the check.

Each role showed its own profile before both reads settled. Playwright
records that defect separately. The editor stayed disabled while its
own response was held. After release the rendered email, profile and
refresh identity agreed. No foreign view was observed.

**AUTH-12 passed locally after [the homepage fix](https://github.com/quan3107/NCE-app/pull/324).**
Before the fix, fresh tabs and reloads stayed on “Loading homepage
content...” for all three roles when session refresh finished during
the content request. Both requests returned 200. Reversing the order
worked. The [browser job](https://github.com/quan3107/NCE-app/actions/runs/52914635402)
also caught the intermittent stall.

The default [home checks](../../frontend/e2e/classroom-home.ts) hold
both requests on isolated loopback. In one order wait for the account
menu before releasing content. In the other wait for the heading
before releasing refresh. Require a matching identity, one successful
content request and the visible heading after restoration. All 12
combinations of role, visit and order passed. Each role's in-app NCE
button also opened the home page. Keep hosted and device checks open.

The demo student starts with a read message and the teacher with an
unread message. Assignment tests can add messages. Before the role
checks, require distinct counts from the two accounts’ notification
lists. If equal, use a fresh disposable seed. Match the browser's
notification IDs, owners and unread total to the API. Verify the actual
sidebar and header counts after restoration and cross-role visits.
Check transient values too, allowing the initial empty loading state.
The administrator has no notification bell.

The Google database test verifies one new family and rotation within it
for each role. In the isolated CI database environment, with both sets
of dependencies, Chromium and the compiled API, run from `backend/`
with ports 3010 and 4000 free, no dotenv files and only test credentials.
Check all three connection URLs point to the same disposable loopback
`nce_test`. Do not run any other servers or workers.

```bash
NODE_ENV=test node --test ../frontend/e2e/classroom-recovery.mjs
```

The browser compares existing and unknown account messages, uses an
intercepted link and verifies reuse and old password rejection.
Before reset, the original session rotates to a new unexpired cookie
matching its active replacement row. After reset both the same cookie
and its access token fail. The browser checks the reset confirmation,
follows **Back to sign in** and verifies the replacement login against
the original profile. Discard the database after testing. No real
provider participates.

With the separate disposable database from the CI database job, run
`NODE_ENV=test RUN_DATABASE_TESTS=true npm exec --offline -- vitest run tests/modules/auth/auth.recovery.database.test.ts`
from `backend/`. All 11 cases passed, including rejection of an expired
link. Two sessions refreshed successfully and one remained unrotated.
All three read the profile before reset and returned 401 on both
protected reads and refresh afterwards. This complements the
browser's single refresh check.

The [role checks](../../frontend/e2e/real-backend.spec.ts) compare the
profile, redirects and API responses for all three actors. The local
provider cannot prove Google consent or exchange. The [session](../auth/sessions.md),
[Google](../auth/google.md) and [reset](../auth/reset.md) guides cover
the complementary API tests. Recovery mail was intercepted locally.

## Before any hosted case

Require separate approval for the release, writes and provider actions.
Verify both HTTPS hosts, [edge restrictions](../edge/README.md),
[mail and storage settings](../environments.md), budget including retries,
and the [private synthetic class](../database/fixtures.md). Check all
possible recipients before any mutation, including coursework. Stop if a
dependency, delivery outcome or target is uncertain. Use separate clean
profiles per actor. Never run the local suite against the rehearsal.

For password and Google checks use the [session](../auth/sessions.md)
and [Google](../auth/google.md) procedures with these role-specific
targets. Keep all origin, cookie, linking, cancellation, logout and
privacy checks. For staff replace the student and assignment checks
with the corresponding approved synthetic identity and staff checks
below. Require separate authorization for each privileged account and
any persistent Google link, including on the synthetic rehearsal
administrator. Leave missing approvals blocked. Never use production
accounts.

- Student — Check **Overall Progress** at `/student/dashboard`,
  `/student/profile` and the original protected assignment as documented.
- Teacher — Check **Recent Submissions** at `/teacher/dashboard`,
  `/teacher/profile` and ownership of Practice writing and Practice
  listening in the course list.
- Admin — Check **Notification deliveries** at `/admin/dashboard`,
  `/admin/profile` and read-only access to the approved synthetic
  roster through `GET /api/v1/users`. Do not change any account.

After sign-in and each refresh compare the original ID, name, email
and role privately with `GET /api/v1/me`. On desktop compare the
header name and role with the profile fields. On phones the header
hides these labels. Open **Profile** from the avatar menu and compare
the displayed name, email and role with `/me`. Confirm the original
account ID in the response. Initials alone cannot verify identity.
Use each role's profile as the protected
deep link. Repeat the checks after Google sign-in and the later password
login. After logout reload the protected route and require sign-in.

1. **AUTH-06 and AUTH-11** — Follow the hosted session guide for each
   role. On desktop and phone watch from password submission until
   the dashboard settles. Require the visible “Signed in successfully.”
   notice exactly once. Check a single successful login, matching `GET /api/v1/me`,
   correct dashboard, fresh-tab protected route and a second reload after
   rotation. For both visits on desktop and phone use the browser's
   network inspector to distinguish the profile editor's `/me` request
   from navigation's by its initiator. The first response alone cannot
   prove restoration. Require continuous loading until refresh and both
   reads finish, then verify the profile, enabled editor and original
   route. Fail on an early profile, anonymous or foreign view. Mark
   AUTH-11 inconclusive on any device where the editor's request or
   its completion relative to rendering cannot be identified.
2. **AUTH-12** — Before logout visit both other dashboards directly.
   Require return to the caller's dashboard without a private flash.
   Require the public home heading via the NCE button, a direct visit
   to `/` in a fresh tab and a reload. Record all three separately.
   With each actor's own authorization
   compare GETs under `/api/v1` for admin `/users`, teacher
   `/me/notification-preferences` and student `/assignments/pending-count`.
   Require 200 for the named role and a bare Forbidden message with 403
   for both others. A gate rejection cannot establish application denial.
   Check the two students separately too. Use a graded historical
   submission in Practice writing. Obtain explicit write approval
   for both owners first. A successful owner read can record daily
   learning activity. With the owner's authorization
   require 200 for `GET /api/v1/submissions/{submissionId}/grade`.
   As the other enrolled student require 404 without feedback, grade
   or identity. With approved read-only inspection follow the
   [grade reconciliation steps](grades.md) for the existing results.
   Match each owner's GET and reloaded Grades card to the active grade,
   assignment maximum, feedback, grader and time. Do not post a grade.
   For each student call `POST /api/v1/submissions/grades` with both
   submission IDs in `submissionIds`. Require 200 and exactly the
   caller's matching grade in `items`. With only the peer's ID require
   200 and empty `items`. Fail on any peer data in the responses or UI.
   Reverse roles for the single read too. Both directions must pass
   before closing #309.
3. **AUTH-09** — Run the approved Google steps for each supported role
   with its own approved test identity and no concurrent activity.
   Require cleared temporary cookies, an allowed return and the
   original profile. Verify session counts below. Mark missing
   approvals blocked. Never bypass the edge or enable fixtures.
4. **DG-01** — Run the approved inbox check last on a disposable
   password account. First sign in independently in two clean profiles.
   Require a successful refresh and matching authenticated profile in
   both before reset. Keep each current access token only in memory in
   its own profile. Use a third profile for the reset. Include the
   [unknown-address control](../auth/reset.md#approved-inbox-check)
   before the existing-account request. Require identical generic
   responses and zero provider sends and receipts for the unknown
   address. Before normal
   access expiry require 401 on `/me` with each previous access token
   and 401 on refresh with each profile's current cookie. Disable
   automatic retries for these observations. Missing or already expired
   credentials cannot prove revocation. Also check reuse and expiry
   denial. Require the visible reset confirmation, follow **Back to
   sign in** and verify the replacement password restores the same
   profile. Keep other test accounts intact.

## Count hosted session families for AUTH-09

Require authorized read-only inspection of `auth_sessions` scoped by
`user_id` to the single synthetic identity. Immediately before Google
sign-in, after the callback settles and after one reload, group rows
by `family_id`. Compare the complete family sets privately, including
replaced and revoked rows, so a second short-lived family cannot hide.
Separately count rows per family with `revoked_at`, `replaced_at` and
`"deletedAt"` all null and `expires_at` later than database time.

Require one new family after sign-in and exactly one active row in
it. Reload must not add a family. Check the prior active row is
replaced and the new active row's `rotated_from_id` refers to it in
the same family. Verify pre-existing families are unchanged. Stop on
an unexplained change, missing evidence or concurrent cleanup. Keep
only aggregate counts and the rotation outcome, never identifiers,
cookies or hashes. Repeat independently for each role.

## Evidence for each workflow

Inspect desktop and repeat representative actions on a physical phone
on approved egress. Include login and reload, upload, audio, lesson
continuation, grade reading and notification links. Check touch targets,
keyboard obstruction, clipped feedback and recovery after backgrounding.
A resized window cannot settle device behavior.

Record the following privately per case and per device. Use role aliases
and aggregate results only. Exclude addresses, IDs, answers, recordings,
links, credentials, cookies, traces and unsanitized captures.

- Release revision, UTC interval, case, role, OS, browser and device class.
- Expected behavior, observed UI after reload, independent API read or
  authorized read-only record comparison, and negative actor outcome.
- Pass, fail or blocked, with reason. For defects record minimal synthetic
  steps, impact, issue reference and retest result on the corrected build.

Stop on leakage, lost work, mismatched results or unintended delivery.
Keep the gate closed and reconcile before retrying. Missing evidence
stays blocked. Local results cannot grant hosted sign-off.
