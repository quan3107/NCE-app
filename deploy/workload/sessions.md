<!-- DEP-16 runner preflight and credential boundary. -->
# Check the external client

Complete the [host controls](README.md) with `before session`. Obtain
approval for the exact disposable HTTPS API origin, source IP, release,
window and request volume. Verify DNS, routing, certificate trust and logs
at the edge and origin. Confirm the real source address reaches the limiter.
No address simulation, challenge bypass, production accounts or browser
sessions. Stop if these checks fail.

From a separate clean runner with Node 24.22, use a private, absolute,
non-symlink directory (0700) with the three transferred files (0600).
Keep all inputs together for this run only. Use a clean environment with
no database settings, proxies, tracing or custom fetch hooks. Set
`X07_APPROVED_ORIGIN` from the approval independently of `X07_ORIGIN`,
the deployment origin. Both must match exactly, e.g.
`https://api.rehearsal.example.test` without a path or trailing slash.
Set `X07_EVIDENCE_DIR` to this runner directory. Execute from repository root.

```bash
node deploy/workload/runner.mjs
```

The session check logs in 48 students and two teachers, rotates one
student and one teacher twice and checks every identity before and after.
Only refresh sends the actor's current secure cookie. Each request has a
30-second deadline. Redirects, challenges, unexpected identities or a
classmate or unrelated teacher reading the owner's grade invalidate the
run. A started directory cannot be reused. On failure stop the runner,
preserve private evidence and withhold acceptance. After success return
only `receipts.json` for host verification. Dispose of credentials and
private inputs securely after reconciliation. Never publish raw responses.

Local smoke checks can use an isolated loopback TLS terminator and a private,
short-lived test CA trusted just by that runner. This exercises cookie
rotation and API isolation. It cannot validate external address forwarding,
edge policies, public trust or sustained token renewal.
