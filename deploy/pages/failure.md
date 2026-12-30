<!-- deploy/pages/failure.md distinguishes a local build rejection from a failed Pages deployment. -->
# Rehearse frontend deployment failure

## Offline build rejection

Use the locked frontend dependencies in a clean checkout with the
approved-target build check installed. From the root run

```bash
node deploy/pages/verify-failure.mjs
```

The drill builds a synthetic baseline in a fresh temporary directory
and serves only its HTML and entry script on ephemeral loopback. It
requests both, then attempts a separate build with a different HTTPS API.
It requires the specific configuration rejection, no candidate output,
HTTP 200 and identical bytes for both resources before and after failure,
and the same digest across all baseline files. It removes its temporary
directory on exit. It never uploads, replaces a live site or reads the
usual release directory.

This verifies local isolation and rejection. It does not simulate the
Pages control plane or prove continuous availability during deployment.

## Hosted acceptance requires a separate approval

1. Wait for DEP-07, [gated publication](README.md) and successful
   [browser checks](browser.md) (#204 and #205). Use only synthetic data.
   Freeze other publications and verify the current production release is healthy
   and available as a rollback target. Record UTC time, project, current
   deployment ID, revision and verified manifest digest. Stop if rollback
   is unavailable or any gate fails.
2. From an approved network, start uncached probes of the custom HTTPS
   host before the attempt. Sample throughout and after it at an agreed
   low rate. Compare the status and body digest of the HTML, its entry
   script and a known deep link with the baseline. Require fresh HTTP
   200 responses, expected content types and no redirects. Verify login
   and the authenticated assignment reload against the approved API.
   Repeat the denied client and alias checks. Keep all access controls
   in place.
3. Use the same Direct Upload project and production branch. Require an
   approved, provider-supported way to cause a failed deployment without
   risking publication of a broken site. Use only a verified copy of the
   baseline for any attempt that might succeed. If no safe method exists,
   leave the drill pending and collect evidence from a naturally failed
   deployment with the same monitoring. Never break credentials, DNS,
   the access gate or the working release to force a failure.
4. Confirm Cloudflare recorded a **different deployment ID** in the
   production environment with terminal failure in
   [deployment details](https://developers.cloudflare.com/api/resources/pages/subresources/projects/subresources/deployments/methods/get/).
   A rejected local build, client validation error, missing authorization,
   preview failure or interrupted command alone cannot satisfy this check.
   An unexpected success also fails the drill, even for identical bytes.
5. Confirm the active production deployment ID is still the original.
   Check probe continuity, manifest, release identity and repeat the
   browser and access checks. Record times, both deployment IDs, revision,
   failure stage, status codes, body digests and any gaps in sampling.
   Remove credentials, cookies, query values and user data. Missing
   evidence, an outage or a changed release leaves acceptance open.

If the baseline remains healthy and active, leave it alone. Otherwise
stop the drill and keep the site restricted. With explicit recovery
approval, use Workers & Pages → project → Deployments, select the
recorded successful production release and confirm
[Rollback to this deployment](https://developers.cloudflare.com/pages/configuration/rollbacks/).
Deleted releases and previews are ineligible. Verify the production
identity, files, access controls and browser workflow again. Record
recovery separately. A rollback cannot count as uninterrupted service.
