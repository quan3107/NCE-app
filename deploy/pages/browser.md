<!-- deploy/pages/browser.md separates synthetic SPA coverage from live browser acceptance. -->
# Verify the bundled frontend

## Offline Chromium check

Use a disposable checkout with the locked frontend dependencies, installed
Playwright Chromium and no dotenv files. From the repository root run

```bash
cd frontend
node_modules/.bin/playwright test --config playwright.pages.config.ts
```

Each run builds the SPA in Playwright's isolated output with synthetic
HTTPS sibling hosts and a random private marker. The test scans every
emitted file for that marker, serves the actual assets through request
interception and models SPA fallback without a server. It checks the
anonymous login form, then simulates a student session with the existing
classroom API fixture. It requires a fresh API refresh and the assignment
title at the direct URL and again after an uncached reload. External
font CSS is stubbed, service workers are blocked and Chromium is offline.

Run with the approved-target check from DEP-06a before release. The local
test covers routing and client behavior only. It cannot prove real TLS,
Pages fallback, cookies, backend authentication or edge policy. A marker
check covers only the injected value.

## Hosted browser acceptance

Wait for DEP-07 and the gated rehearsal deployment in #204. Require
approval and use synthetic accounts and assignments only. Stop if any
check fails. Keep the gate in place and follow the publication runbook
for recovery.

1. Record the expected revision, deployment ID, manifest digest and
   approved app and API origins. Repeat the approved and denied network
   probes for the custom hosts, production alias and alternate URLs.
   Confirm both certificates validate without overrides. Disable cache
   and use a new profile without local overrides or request interception.
2. Open `/login` directly. Verify the sign-in form and working JS and CSS
   after hard refresh. In an unauthenticated session open a known
   `/student/assignments/<id>` and verify no private assignment is visible.
3. In another fresh profile sign in as a synthetic student. Inspect
   requests in memory. Verify API calls use only the approved HTTPS
   base ending in `/api/v1`. Check credentialed CORS for the exact app
   origin and no grant to an unapproved origin. Confirm the API issues
   a host-only `refreshToken` with `HttpOnly`, `Secure`, `SameSite=Lax`
   and path `/api/v1/auth`. Never record its value.
4. Paste the published assignment URL in a new tab in that session.
   Confirm the correct student and assignment. Hard refresh with cache
   disabled. Verify a fresh 200 HTML response, working assets, successful
   credentialed `POST /api/v1/auth/refresh` to the API with the cookie,
   fresh assignment data and the same URL and title. Check logout and
   reload deny access again.
5. Compare served files against the verified manifest, including lazy
   chunks. Inspect public content and build and deployment logs for
   private configuration using the [artifact checks](../artifacts/README.md).
   Stop on any unexpected API target, private marker, leaked material
   or unaccounted file change.

Keep only UTC time, release identifiers, origin and route templates,
status codes, role and pass/fail results. Exclude cookies, headers,
tokens, full URLs, query values, personal data, HAR files and traces.
Leave #205 open until the real gated browser checks pass.
