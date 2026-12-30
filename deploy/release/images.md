<!-- deploy/release/images.md describes the registry boundary for rehearsal. -->
# Rehearsal images

After approval, the release workflow must use an ephemeral runner with Buildx,
arm64 emulation and a temporary Docker config. Log into ghcr.io with the job's
short-lived package write token on stdin. Never provide credentials as build
arguments or copy the Docker config to the host.

Run `node deploy/release/images.mjs` from the checkout root with REVISION equal
to GITHUB_SHA. The build uses the selected Git tree, the [API](../../backend/Dockerfile)
and [owner](../../backend/owner.Dockerfile) recipes and their separate context filters.
GHCR stores `ghcr.io/quan3107/nce-app-api` and `ghcr.io/quan3107/nce-app-owner`.
Use full commit tags for discovery only. Rebuilding can change a tag.
Keep both index digests from the same approved run with the release record.
A partial upload can leave tags behind but supplies no deployment outputs.

Keep packages private and give the host read-only pull access separately.
Verify visibility, package access, quotas, native pulls and image labels before
acceptance. This step does not deploy the frontend or carry database credentials.
