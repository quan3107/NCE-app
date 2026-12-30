<!-- deploy/tunnel/client-ip.md explains the single-hop IP contract for auth throttling. -->
# Verify the client address at the API

Use only the approved Cloudflare Tunnel in front of the API. Reserve
`172.30.78.2` on the private connector network for `cloudflared` and set
`TRUST_PROXY=172.30.78.2` in the API container. Verify the subnet is unused
before provisioning. If it conflicts, stop and review the network and
trust value together. Never widen trust to the subnet, a hop count or
all private addresses. The default loopback policy remains for offline use.

[Express](https://expressjs.com/en/guide/behind-proxies.html) trusts the
socket peer first, then reads `X-Forwarded-For` from right to left until
the first untrusted address. The auth limiter uses `req.ip`. Require the
rightmost entry to be the client's actual egress IP, as appended by
[Cloudflare](https://developers.cloudflare.com/fundamentals/reference/http-headers/).
Do not add another reverse proxy, Worker or IP-rewriting transform.
Keep Pseudo IPv4 overwrite and visitor-IP removal off. A missing or
rewritten chain can collapse many users into one bucket. Never authorize
an IP using a client-supplied header. Apply the tester gate at the edge.

## Offline check

From `backend/` run `npm exec --offline -- vitest run tests/app.connector.test.ts`.
The harness substitutes only the socket address. It checks which address
reaches the real limiter with synthetic IPv4 and IPv6 forwarding chains
and an untrusted direct peer. Empty registration forms fail validation.
No account, database or hosted route is needed.

## Hosted acceptance

After separate approval and edge isolation, run the following checks
against the synthetic rehearsal API only. Never run them against users.

1. Confirm the running connector's address on the API-facing network and
   the API's effective trust list both match the single reservation. Check
   the two approved egress IPs are distinct. Keep the explicit registered
   Google callback configured. Do not log headers, request bodies or URLs.
2. In a quiet window with fresh counters, verify the configured registration
   limit and window. From the first approved network send empty JSON objects
   to `POST /api/v1/auth/register` within one window. Vary synthetic
   forwarded claims. Expect validation errors until the configured count,
   then the API's 429 with `AUTH_RATE_LIMITED`. Stop on any success,
   challenge or unexpected response. Never send valid registration data.
3. Within the same window the second approved network must still get the
   validation response. Verify the first network recovers after expiry.
   Repeat for IPv6 if used. Confirm denied clients cannot reach the API.
   Distinguish an edge denial from an API rate limit. Do not weaken edge
   controls if they prevent a conclusive result.
4. Record revision, UTC window, network labels, counts and statuses only.
   Leave acceptance open if the actual forwarding chain or isolation
   cannot be verified.
