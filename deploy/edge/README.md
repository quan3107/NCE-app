<!-- deploy/edge/README.md defines the tester gate and evidence needed before release. -->
# Gate both rehearsal hosts

The local check is safe to run without an account. All provider, DNS,
traffic and deployment steps below require a separately approved window.
Use synthetic data on dedicated rehearsal hosts. Never put account values,
tokens, cookies, full request URLs or raw traffic captures in the repository.

## Review the rule before enabling routes

Run `node deploy/edge/check.mjs` to exercise the decision table and print
two **example** expressions. Replace all sample hosts and IPs from the
approved record. The script models decisions locally. It does not parse
Cloudflare expressions, inspect effective rules or change a zone.

1. Use two proxied custom hosts in the controlled zone. Confirm the tester
   and runner have fixed, dedicated egress addresses. Use a third, distinct
   address for the monitor. Exclude shared proxies, residential pools and
   broad ranges. Include IPv6 only for independently approved addresses.
   Require valid TLS and the exact canonical origins. Inventory alternate
   records, Workers, host rewrites and tunnel routes. Remove bypasses and
   verify [Pages alias restrictions](../pages/README.md) independently.
2. In the expression editor install the first expression as a **Block**
   [WAF custom rule](https://developers.cloudflare.com/waf/custom-rules/)
   ahead of any skip rules. It targets both hosts, permits only HTTPS on
   443 from the two approved IPs and makes one monitor exception on the API.
   It uses `ip.src` and requires both the
   [raw URI](https://developers.cloudflare.com/ruleset-engine/rules-language/fields/reference/raw.http.request.uri/)
   and [effective URI](https://developers.cloudflare.com/ruleset-engine/rules-language/fields/reference/http.request.uri/)
   to equal `/health` for that exception. Allow no queries, other methods
   or path rewrites. A request that passes this rule remains subject to
   authentication and other security controls. Never disable protections
   globally to suppress a challenge.
3. Install the second expression as a [Cache Rule](https://developers.cloudflare.com/cache/how-to/cache-rules/settings/)
   with **Bypass cache** on the whole API. Ensure no later rule, Worker,
   browser TTL override or other caching layer contradicts it. Keep origin
   cache directives. Require a verified empty cache for any previously
   served private content before testing.
4. Verify the expressions are accepted on the actual plan. Inspect effective
   order, IP access allow rules and exceptions. Start with an inert target
   behind each gate. Prove denied traffic cannot reach either target before
   routing NCE. If any check fails, block both hosts and withhold publication.

## Verify access after each routing change

Use new clients with caches off. Check TLS, first response, final status,
content type and expected application result. A redirect, HTML challenge,
application 401 or validation error cannot prove edge denial. Confirm the
Cloudflare block action and absence of origin delivery using safe counters.

- **Tester and runner** — From each approved IP with fresh counters send
  a non-browser `POST /api/v1/auth/register` with `Content-Type: application/json`,
  body `{}`, no account details and no Origin. Confirm origin delivery
  with safe counters. Require the API's 400 JSON validation response
  without an edge block or challenge. Stop on any success.
  Verify the app shell, synthetic login and authenticated deep link.
  Send `OPTIONS /api/v1/me` with the [app origin](../pages/README.md),
  requested method GET and requested header Authorization. Require 204,
  then send an authenticated GET with that origin and require 200.
  Both responses must grant the exact app origin and credentials.
  Repeat with an unapproved origin and the Pages aliases and require
  neither grant. Complete the [browser checks](../pages/browser.md).
  Verify the Google callback returns to the gated app in an approved
  browser. Require a signed audio range to return 206 with the expected
  bytes and working playback.
  Require zero interactive challenges, interstitials or challenge cookies
  on all probes, smoke flows and throughout the entire approved load run.
- **Monitor** — Only API `GET /health` may return the actual readiness JSON.
  Require 200 and `ok: true` when healthy. Verify denial of HEAD, OPTIONS,
  POST, a trailing slash, a query, other API paths and all app requests.
- **Outside network** — Repeat the path matrix on both hosts, including
  `GET /health`, preflight, callback, smoke and range requests. Require
  denial before origin. From both the monitor and outside network repeat
  the identical empty registration request without Origin and require an
  edge block. Never use valid account details for this probe.
  Repeat denials over available IPv4 and IPv6, including after allowed
  requests. Check branch, preview and immutable URLs independently.
  Include the low-volume workload denial probes below on both denied networks.

## Require challenge-free traffic throughout the workload

Require **zero challenges** across every approved probe, smoke test and
hosted load request, including warmup, retries, redirects, bursts and
session refreshes. Use clients without pre-existing challenge clearance.
Inspect each response in memory for the
[Cloudflare challenge header](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/)
and unexpected interstitials. Count challenges separately from expected
API throttling. Any challenge fails access acceptance even if total errors
stay below DEP-16's proposed 0.5% threshold. Do not solve challenges or
retry past them.

Require separate approval for the [DEP-16 workload](../../docs/deployment-user-stories.md#dep-16--measure-the-target-classroom-workload-p1)
from the dedicated runner IP. Use synthetic fixtures for 100 students
with 48 paced students and two teachers. Suppress all bulk mail including
retries. Use the approved hosted adaptation of the workload. Never point
the loopback harness directly at these hosts.

From both the outside network and the monitor IP, replay one harmless
request per representative workload route before and after the allowed
run. Include `GET /api/v1/assignments/accessible`,
`GET /api/v1/assignments/overview`, `POST /api/v1/auth/refresh` and
`POST /api/v1/assignments/<synthetic-id>/submissions`. Send no credentials
or cookies and use empty JSON for writes. Require an edge block and zero
origin deliveries for each probe using safe counters. Never run bulk
traffic from denied sources. Keep live workload evidence pending until
both the approved and denied checks pass.

## Verify cache isolation and logs

1. From an approved IP read `/api/v1/me` as synthetic student A. Immediately
   repeat the exact URL without credentials and then as student B. Require
   401 and B's identity respectively. Repeat a signed audio URL and range
   request. Require `Cache-Control: private, no-store` for JSON, full and
   partial audio. Revoke the synthetic student's course access with approval
   and require the same unexpired signed URL and range to be refused. Confirm
   every request reached the origin. Reject cache hits, stale responses,
   reused private bytes, or an unexplained Age header. Never save signed URLs.
2. Before using any genuine credential, restrict all retained diagnostics
   to operational metadata. Omit URLs, paths, query strings, user identifiers,
   request and response headers, bodies, cookies and referrers. Check API,
   connector, proxies, Workers, analytics, [Security Events](https://developers.cloudflare.com/waf/analytics/security-events/),
   [HTTP request logs](https://developers.cloudflare.com/logs/reference/log-fields/zone/http_requests/),
   exports, alerts and downstream sinks. Disable risky capture where possible.
   Do not enable verbose logging or request tracing.
3. Use unique harmless markers in synthetic authorization and cookie headers,
   path segments, signed URL stand-ins and query keys `token`, `key`, `code`
   and `state`. Include denied requests, successful route probes, parser
   failures and expired or invalid synthetic media requests. Use a controlled
   inert endpoint for probes that might trigger real external effects.
   Check every retained destination in place after ingestion. Include
   encoded forms. Require zero matches. Do not export raw logs to check them.
   Sampling or missing visibility cannot establish redaction. If the plan
   retains sensitive fields that cannot be suppressed or verified, stop
   and keep hosted acceptance open pending a reviewed solution.

Record the revision, UTC window, rule versions, network labels, tested
IP families, route templates, response statuses, cache decisions, safe
origin counts and marker pass/fail only. Keep #216 open until the complete
hosted checks succeed. A rollback must keep both gates enforced.
