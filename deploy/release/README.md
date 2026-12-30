<!-- deploy/release/README.md documents the manual rehearsal release path and its live gates. -->
# Approve a rehearsal release

Leave publication disabled until every prerequisite has been verified.
The [workflow](../../.github/workflows/rehearsal.yml) upgrades an existing
rehearsal backend. Ordinary pushes only run CI. The [Pages frontend](../pages/README.md)
retains its separate release process. Production and rollback are out of scope.

## Prepare once

1. Protect main and review changes to workflows, release tools and Docker
   inputs. Create GitHub environments `rehearsal-publish` for publication
   and `rehearsal` for activation. Restrict both
   to main and configure [required reviewers](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments).
   Disable bypass and assign the intended approver. Prevent self-review
   if a second approver is available. Do not rely on an auto-created
   environment. Scope all deployment secrets to `rehearsal` alone.
2. Prepare private [GHCR packages](images.md) with repository write access
   for the publishing job and separate pull-only host access. Verify costs
   and quotas. In `rehearsal-publish` set variables NCE_BINFMT_DIGEST and
   NCE_BUILDKIT_DIGEST to reviewed sha256-prefixed image digests for
   tonistiigi/binfmt and moby/buildkit. In `rehearsal` pin the Linux amd64 cloudflared
   release with NCE_CLOUDFLARED_VERSION (year.month.patch) and
   NCE_CLOUDFLARED_SHA256 (64 lowercase hex digits from the approved binary).
3. Configure [private SSH](transport.md) with repository variable NCE_SSH_HOST,
   environment variables NCE_API_HOST and NCE_FRONTEND_HOST and environment
   secrets NCE_APPROVED_SSH_HOST, NCE_SSH_HOST_KEY, NCE_DEPLOY_KEY,
   TUNNEL_SERVICE_TOKEN_ID and TUNNEL_SERVICE_TOKEN_SECRET. Keep the
   deployment and API hostnames separate. Never give Actions a database
   password, DIRECT_URL, tunnel connector token or backup key.
4. Commission the [existing stack](compose.md), [host controller](host.md)
   and all required site-specific hooks, including verified off-host
   recovery and a separate approved-network HTTPS client. Keep controller
   updates under independent host administration. The approval hook must
   bind both digests to the approved revision. The in-progress activation
   job name carries both digests for matching against trusted GitHub
   workflow metadata. Require the correct repository, workflow path, main
   SHA, manual event, first attempt, environment review and fresh job
   identity. Consume approval once. Never trust image tags alone.
5. Rehearse denial and interrupted recovery before authorizing a live run.
   Only then set repository variable NCE_RELEASE_ENABLED to `true`. Removing
   the variable blocks new releases. It does not stop an in-flight operation.

## Release

- Wait for successful main push CI. Review the release and migration
  impact. In Actions select **Rehearsal release**, branch main, target
  rehearsal and the full current main SHA. Dispatch once. Concurrent
  requests serialize and a newer pending request can replace an older one.
- Approve `rehearsal-publish` for the reviewed revision. After publication
  compare both digests in the activation job name to the published indexes
  before separately approving `rehearsal`. A changed main head,
  incomplete CI, missing review history or rerun blocks activation.
  The two jobs run on separate ephemeral runners. Only publication can
  write packages. Only the restricted SSH step receives the Access secrets.
- Check the run summary for the commit, CI gate, publication and activation
  results. A successful activation requires the exact host receipt. If a
  run is cancelled, fails or has no receipt, check private host state before
  another dispatch. Never assume no changes occurred. Follow the controller
  recovery instructions. Do not reopen traffic on the strength of CI alone.

## Local checks

From the repository root run `node --test deploy/release/*.test.mjs` with
Node 24, Bash, Git, Docker CLI and Compose available. Tests use synthetic
inputs and offline rendering. They cannot certify the protected environment,
registry, host firewall, Access, backup provider, external smoke or real
maintenance and recovery. Record those separately without raw logs or secrets.
