<!-- deploy/tunnel/README.md separates offline checks from approved hosted connectivity. -->
# Rehearse API ingress with Cloudflare Tunnel

The [base Compose file](../compose.yaml) remains offline. The optional
[overlay](compose.yaml) adds a remotely managed connector and outbound
networks. **Do not start it as part of the offline rehearsal.** A merge
does not authorize DNS, provider access, a public route or a reboot.

## Check the topology locally

Run `node deploy/tunnel/check.mjs` on Linux with Docker Compose v2 or
later. The check renders both configurations with synthetic inputs and
checks rejection of a missing image pin. It does not start services,
read the private settings file, pull an image or test a real connection.

PostgreSQL remains on the internal default network with the API. The
connector shares only the internal ingress network with the API. Reserve
`172.30.78.0/29` after checking for host, VPN and Docker route conflicts.
The connector uses `.2` and the API uses `.3`. Trust only `172.30.78.2`.
No service publishes a port. Keep other containers off these networks.
A Docker administrator still controls every container and secret.

## Before a separately approved hosted rehearsal

1. Require a disposable host, synthetic data, a dedicated account/project
   boundary and the approved frontend and API origins. Complete the
   [database rehearsal](../database/migrate.md) and [API preflight](../preflight/README.md).
   Verify the mounted paths and effective hosted values including
   `TRUST_PROXY=172.30.78.2`. Use the named local Docker context and
   persistent project and volume from the [private runbook](../README.md).
   Do not copy the offline placeholder credentials to the hosted release.
2. Require default-deny rules on **both** custom hosts, cache bypass,
   log checks and alias protection per DEP-07f and the
   [Pages gate](../pages/README.md). Verify edge denial with an inert
   target before routing to NCE. Keep the API behind the gate even when
   the frontend is absent. Do not use Quick Tunnels or a public origin.
3. Deny inbound access at the provider and host firewalls except approved
   administration. Include IPv6 and Docker forwarding paths. Permit the
   connector's [documented outbound traffic](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/tunnel-with-firewall/)
   including DNS and TCP/UDP 7844. A separate API bridge enables approved
   provider calls. Docker bridges alone do not limit destinations. Apply
   host egress restrictions before starting, and allow only the intended
   DNS and provider endpoints. Leave database egress blocked.
4. Create a dedicated remotely managed tunnel **without routes**. Restrict
   who can edit its configuration. Store the token outside Git in the
   private directory as `tunnel_token`. Give only its mapped connector UID
   65532 read access, accounting for user namespace mapping. Use a private
   parent and restrictive file permissions. [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/)
   bind the file. Keep the token out of shell arguments, settings,
   environment, images and evidence. Revoke it if exposed.
5. Add `NCE_CONNECTOR_DIGEST` to the private settings file as 64 lowercase
   hexadecimal digits from the approved official cloudflare/cloudflared
   image digest, omitting `sha256:`. Verify architecture and provenance.
   Require a supported version at least 2025.4.0 for
   [file-based tokens](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/configure-tunnels/cloudflared-parameters/run-parameters/).
   Verify entrypoint, flags, UID and read-only operation on the actual
   pinned release. Rotate the pin through reviewed updates.

## Connect only after approval

Reuse the verified `rehearsal_docker` function, `d` and `project` from
the private runbook in a dedicated Bash shell with tracing disabled.
Keep both files in this order for every hosted operation. Starting this
configuration can recreate the API and enable provider traffic.

```bash
set -euo pipefail
hosted_compose() {
  rehearsal_docker compose --env-file "${d:?}/settings" -p "${project:?}" \
    -f deploy/compose.yaml -f deploy/tunnel/compose.yaml "$@"
}
hosted_compose config --quiet
hosted_compose up -d --wait api
hosted_compose up -d --wait cloudflared
hosted_compose ps
```

Inspect network membership and actual source addresses without dumping
environment variables. Verify connector health in Cloudflare independently.
A running process alone does not prove connectivity. Publish exactly one
[application route](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/routing-to-tunnel/)
for the approved HTTPS API hostname to `http://api:4000` over the isolated
same-host bridge. Use the tunnel's proxied DNS record. No wildcards, IP
routes, direct address records, metrics endpoints, database or SSH routes.
Require unmatched hosts to fail closed. Use the registered Google callback.

## Verify isolation, privacy and recovery

- From independent external clients confirm direct TCP connections to the
  host's API and database ports (4000 and 5432) fail on every public IPv4
  and IPv6 address. Check there are no published ports or separate public
  listeners. Verify permitted API health and denied registration through
  the edge, then the [client IP checks](https://github.com/quan3107/NCE-app/issues/214).
- The connector uses fatal verbosity, loopback metrics and no Docker log
  retention. Do not enable request tracing, debug, log files or remote
  [log streams](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/monitor-tunnels/logs/).
  Check effective settings and all collectors, including provider-side
  diagnostics. Use unique synthetic markers in headers, cookies and test
  query values. Require no marker or full request URL in retained output.
  Lack of local Docker logs cannot establish remote privacy. Block live
  acceptance if any destination is unverified. Use deployment status,
  health and restart counts for diagnostics.
- Record boot identity, image digest, revision, connector status, time,
  external probe results and healthy API and worker evidence. Verify Docker
  starts on boot and services are running with `unless-stopped`. Obtain
  explicit approval for one supervised reboot of the disposable guest.
  After reboot verify the boot identity changed, then observe automatic
  reconnection **without** start, up or restart commands. Record elapsed
  time and repeat health, worker, direct port, IP, gate and privacy checks.
- On failure keep the edge block in force. Withdraw the public route and
  DNS with approval, stop the connector and revoke the dedicated token.
  Restore the last verified private API configuration with the same
  project and volume, removing external networks from the API. Never
  delete the database volume. Keep #215 open until all live checks pass.
