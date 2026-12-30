<!-- deploy/release/transport.md records the private rehearsal transport prerequisites. -->
# Private release transport

Keep public SSH closed in both firewalls. Use a separate Cloudflare Tunnel
hostname for loopback SSH, distinct from the API and frontend. Configure a
self-hosted Access application with a Service Auth policy allowing only the
rehearsal [service token](https://developers.cloudflare.com/cloudflare-one/access-controls/service-credentials/service-tokens/).
Deny every other identity. Do not reuse the API service credentials.
Test denial without credentials from an approved source before enablement.

Install Node 24 and the reviewed transport module at
`/opt/nce/release/transport.mjs`. Use a dedicated unprivileged `nce-release`
account with a locked password, no Docker membership, no other keys, no write
access to its home, SSH files, host settings or release installation. Keep
all of these and their parents root-owned. Use a root-managed authorized
keys file with a single line of this form, replacing the public key field.

```text
restrict,command="/usr/bin/node /opt/nce/release/transport.mjs receive" ssh-ed25519 PUBLIC_KEY
```

Require public key auth for this account. Disable forwarding, PTY, user RC
and user environment, forbid tunnels and do not accept custom environment
variables. Disable other key sources for it, including certificate authority
access. Validate the effective sshd configuration with an independent
recovery console available. Permit only the fixed controller with zero
arguments in sudoers, under env_reset and without SETENV or a sudo PTY.
Validate with visudo. The controller must revalidate its exact stdin, take
a host lock and reject revisions and images without independent approval.

```text
Defaults:nce-release !use_pty
nce-release ALL=(root) NOPASSWD: /opt/nce/release/run ""
```

Use the approved runner's pinned cloudflared binary and the two Access
variables TUNNEL_SERVICE_TOKEN_ID and TUNNEL_SERVICE_TOKEN_SECRET.
Record NCE_APPROVED_SSH_HOST independently in the protected environment.
Require it to match the selected repository variable NCE_SSH_HOST before
starting the proxy. Supply NCE_API_HOST and NCE_FRONTEND_HOST separately.
Use lowercase DNS names for all four values. Supply NCE_DEPLOY_KEY
as the dedicated private key and NCE_SSH_HOST_KEY as the bare Ed25519
algorithm and public key from the host console. Never learn the pin on
first connection. Rotate each environment's credentials separately.

Run `node deploy/release/transport.mjs send` with REVISION, API_DIGEST
and OWNER_DIGEST. Only the fixed release request travels to the host.
Absent or unexpected acknowledgment means an uncertain outcome. Check
maintenance and the host record before retrying. Verify pin mismatch, shell,
forwarding and wrong-token denial on the isolated target before acceptance.
