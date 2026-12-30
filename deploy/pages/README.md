<!-- deploy/pages/README.md explains how to keep the rehearsal SPA behind the tester gate. -->
# Publish the rehearsal frontend through Cloudflare Pages

This is a manual runbook for an **approved hosted rehearsal** after DEP-06a
and [DEP-07](../../docs/deployment-user-stories.md#dep-07--connect-the-backend-through-cloudflare-tunnel-p0).
Merging a PR does not authorize provisioning, DNS changes or an upload.
Use synthetic users only. Stop on any failed, skipped or uncertain gate.

## Confirm the environment

Record the approved account, separate rehearsal project, revision, tester
and runner egress IPs, app origin and API base in the release record.
Use separate HTTPS hosts under the same registrable domain. Check the public
suffix and domain ownership, not just the last two labels. For example,
`https://app.example.test` pairs with `https://api.example.test/api/v1`.
The examples never resolve to a release target.

These are different origins on the same site. In the production-mode
rehearsal API, put the exact app origin first in `CORS_ALLOWED_ORIGINS`
without a trailing slash. Verify credentialed preflight and actual
responses allow that origin explicitly. Reject grants to other origins,
including Pages aliases. The browser must send credentials. Keep the
API's [host-only cookie](../../backend/src/modules/auth/auth.cookies.ts)
`refreshToken` with `Secure`, `HttpOnly`, `SameSite=Lax`, path
`/api/v1/auth` and no `Domain`. Never share the cookie with the frontend.
See [cookie scope](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie)
and [environment separation](../environments.md).

## Establish the gate before uploading NCE

1. Use a reviewed, pinned Wrangler installation in a clean directory.
   Check account identity. Create an empty [Direct Upload project](https://developers.cloudflare.com/pages/get-started/direct-upload/)
   with `wrangler pages project create` and designate `main` as its production
   branch. Here production means the stable **rehearsal** URL. Record the
   actual assigned Pages hostname. Direct Upload cannot switch to Git
   integration. Do not configure automatic uploads or push preview builds.
2. In Pages, add the [custom domain](https://developers.cloudflare.com/pages/configuration/custom-domains/)
   through the dashboard before the first upload. Use a proxied record in
   the approved zone. Allow Cloudflare to complete certificate validation
   without serving app content. Check [domain verification constraints](https://developers.cloudflare.com/pages/platform/known-issues/)
   before adding Access policies. Never relax the application gate to
   troubleshoot validation. Require valid certificates and HTTPS on both
   custom hosts. Remove conflicting redirects and cache overrides.
3. Enforce DEP-07 on both custom hosts. Block by default at the edge.
   Allow only approved tester and runner IPs, plus the separate monitor
   IP solely for `GET /health` on the API. Check tunnel isolation, proxy
   trust, private cache bypass and log redaction before browser tests.
   Do not allow the monitor to fetch the app or register an account.
4. Configure the account [Bulk Redirect](https://developers.cloudflare.com/pages/how-to/redirect-to-custom-domain/)
   from the actual project `<assigned>.pages.dev` to the HTTPS app origin.
   Use 301, preserve query string, subpath matching, preserve path suffix
   and include subdomains. Enable the rule. Never redirect to the API.
5. Independently [restrict previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/)
   under Settings → General → Enable access policy. Preview URLs are
   public by default. Block direct preview access for everyone, with no
   bypass policies. Check the policy's actual hostname coverage. This
   setting alone does not protect the production alias or custom domain.
   Inventory all branch aliases and immutable deployment URLs, including
   old hashes and production deployment links. Never assume a new release
   removes an old URL.
6. With explicit approval, first upload an inert static placeholder with
   a unique marker and an asset, using the same project and branch.
   Serve no NCE files. Repeat the probes below before and after each
   application upload. If a URL escapes the gate, stop publication,
   restrict access immediately and repeat the entire check.

## Probe both sides of the gate

Use clean, uncached clients on approved tester and runner networks and
an unrelated denied network. Check HTTP and HTTPS, `/`, a nested path
with a harmless query and a real asset. Inspect the first response, then
every hop and final body. HTTP must never serve content in cleartext.

- The custom app must return the expected marker or release and asset
  over HTTPS to approved clients. Verify expected content types and digests. Denied clients must be blocked even
  after an approved request warms the cache.
- The production alias must redirect to the exact HTTPS custom origin
  with path and query intact, then enforce the same allow and deny results.
- Every alternate URL, including the new deployment hash, must deny
  direct content or redirect through the same gate. Check existing
  previews, branch aliases and historical links individually. Record
  absent aliases from the project inventory and recheck on creation.
- Repeat the DEP-07 API probes including denied registration and the
  monitor restriction. An app shell, login page or redirect alone is
  insufficient evidence.

## Prepare and upload one checked directory

After the checked build from #203 has landed, use a fresh isolated checkout of the reviewed commit and the locked
frontend dependencies. Inject only the public API base and the independent
approval from the environment record. Never derive approval from the build
input. No provider credentials, backend environment, dotenv files or old
output belong on the builder. From the repository root in Bash run

```bash
set -euo pipefail
revision=$(git rev-parse HEAD)
test -z "$(git status --porcelain)"
set -C
test ! -e frontend/build && test ! -L frontend/build || exit 1
npm --prefix frontend ci --ignore-scripts --no-audit --no-fund
NCE_APPROVED_API_BASE_URL="${approved_api:?}" VITE_API_BASE_URL="${candidate_api:?}" \
  npm --prefix frontend run build
test -d frontend/build && test ! -L frontend/build || exit 1
directory=$(realpath frontend/build)
test -z "$(find "$directory" ! -type d ! -type f -print -quit)"
test -s "$directory/index.html"
test ! -e "$directory/404.html"
grep -rFl -- "$approved_api" "$directory/assets" >/dev/null
(cd "$directory" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 sha256sum) > release.sha256
```

Keep the manifest outside the upload. Inspect every entry and reject
links, unexpected files, source maps, credentials, Workers, Functions,
redirects and configuration. Expect only the root index and static
assets. A top-level 404 overrides [SPA fallback](https://developers.cloudflare.com/pages/configuration/serving-pages/).
Check [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)
including 20,000 files on Free and 25 MiB per file. Require the
[artifact checks](../artifacts/README.md) on a disposable synthetic build
and verify the exact release separately for the intended API and absence
of private material. A URL match alone does not prove runtime behavior.
Discard any failed candidate and start fresh.

Transfer only the immutable `frontend/build` tree and separate manifest
to an isolated uploader. Recompute and compare the complete manifest.
Confirm the revision against the release record. Use an empty working
directory outside the repository with no Wrangler configuration or
Functions. Supply a scoped token only to this uploader and verify
`CLOUDFLARE_ACCOUNT_ID` and the existing project with Wrangler. Refuse
any prompt to create a project. Record the prior successful production
deployment ID. With explicit publication approval, use the absolute path
of the verified directory and the recorded revision in
[Wrangler](https://developers.cloudflare.com/workers/wrangler/commands/pages/)

```bash
wrangler pages deploy "${directory:?}" --project-name "${project:?}" \
  --branch main --commit-hash "${revision:?}"
```

Never upload the source tree, benchmark output or manifest. Record the
new deployment ID, revision, manifest digest, timestamp and redacted
probe results. Repeat the gate and browser checks against the active
deployment. On failure keep access restricted and restore the previous
verified [production deployment](https://developers.cloudflare.com/pages/configuration/rollbacks/).
Leave hosted acceptance open until these checks pass on the real hosts.
