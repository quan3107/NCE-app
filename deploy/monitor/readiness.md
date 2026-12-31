<!-- deploy/monitor/readiness.md describes independent monitoring before gated access. -->
# Check API readiness outside the VM

Run `node --test deploy/monitor/readiness.test.mjs` locally. The tests use
synthetic responses only. No timer or external alert is active.

After approval, run on an independent Linux monitor with Node 24 and
the dedicated fixed [monitor IP](../edge/README.md). Verify source NAT,
DNS, TLS, both address families, clocks and the full denial matrix first.
Disable unexpected proxies, custom dispatchers and TLS overrides. Verify
the API cache bypass and confirm a request reaches the origin. Keep the
exception limited to the raw, exact GET. Never whitelist a broader range,
supply cookies or solve a challenge to make a check pass.

Configure a trusted, lowercase HTTPS API origin without a path, port or
trailing slash in `NCE_MONITOR_ORIGIN`. From the reviewed release run

```bash
bash deploy/monitor/readiness.sh
```

Schedule every minute as an unprivileged user on the monitor. Pass the
absolute wrapper path under the approved release to Bash, without a
standalone symlink. Set a trusted PATH including Node 24 and GNU coreutils.
The wrapper locates the probe beside itself. Require
exit zero and the exact line `NCE ready`. The five-second deadline includes
the body. The outer timeout bounds process shutdown. A 200 must carry fresh
JSON with both readiness flags and the API timestamp within 30 seconds.
Treat cookies, redirects, auth prompts and a [Cloudflare challenge](https://developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/)
as access failures. Verify the status and body checks against a controlled
offline fixture before sign-off.

On any other result notify the on-call owner immediately through an
independent alert service outside NCE, Oracle and the application mail
account. Forward only UTC time, environment alias and fixed failure label.
The wrapper maps timeout or forced kill (124 or 137) to `timeout` and
other missing or unexpected output to `probe-failed`. Apply the same
fallbacks at the scheduler if the wrapper itself dies or never starts.
Send successful heartbeats to a second independent service. Page on two
missing intervals, test both delivery paths and escalate to the alternate
operator if unacknowledged after five minutes. Keep incidents open until
two fresh probes pass. For access or cache failures check edge policy.
For timeout check monitor connectivity, tunnel and origin. For unready
check local health, database and IELTS reference data. Never infer worker
or backup health from this result. Live access and paging remain open.
