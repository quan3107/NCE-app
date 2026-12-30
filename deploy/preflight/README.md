<!-- deploy/preflight/README.md explains the offline hosted configuration gate. -->

# Hosted API preflight

Run this once per hosted release **before starting the API**. Use the exact
release source and lockfile, Node 24 and installed backend dependencies,
including `tsx`. The runtime image intentionally omits these tools. Use a
short-lived process with the API user, environment, mount paths and network
isolation. Never run it as the database owner or with the owner's mounts.
This gate makes no database or provider requests.

Start from [environment isolation](../environments.md). Inject only the
target's settings, with no shell tracing, preload options or development
dotenv files. Supply these six identifiers independently from the approved
release record. Do not derive them from the settings being checked.

- Use the database destination as `host:port/database`, without credentials.
  Use explicit ports and the same spelling in both PostgreSQL URLs. Percent
  encode reserved password characters. The only supported query string is
  `?sslmode=verify-full`. Keep unencrypted connections on a private,
  single-host network. Remove ambient `PG*` overrides.
- Use the exact Google registration, such as
  `https://api.example.test/api/v1/auth/google/callback`. Use canonical
  HTTPS frontend origins and an explicit, narrowly scoped `TRUST_PROXY`.
- Use the selected account ID, jurisdiction (`default` if omitted from
  API settings) and private bucket. Follow [R2 bucket naming rules](https://developers.cloudflare.com/r2/buckets/create-buckets/).
- Set `APPROVED_ORIGINS` to the exact ordered HTTPS allowlist from the
  release record, comma-separated without spaces or trailing slashes.
  Put the primary gated frontend first for password reset and notification
  links. Exclude Pages aliases. The sixth CLI argument is required even
  for one origin. Update older five-argument invocations before release.

From `backend/`, with those non-secret identifiers in shell variables, run

```bash
./node_modules/.bin/tsx scripts/deployment/preflight.ts \
  "$APPROVED_DATABASE" "$REGISTERED_CALLBACK" \
  "$APPROVED_ACCOUNT_ID" "$APPROVED_JURISDICTION" "$APPROVED_BUCKET" \
  "$APPROVED_ORIGINS"
```

Use absolute read-only mounts for both RSA PEM files and the audio directory.
Restrict the private file to its owner and optional dedicated reader group
(e.g. 0400 or 0440). Disable inline keys, TLS overrides, AI and OAuth fixtures.
Keep the same pair across routine releases. Check the approved public fingerprint
and mount permissions separately.

Stop on any failure. Record only revision, environment label and outcome.
The check verifies settings, matching RSA keys and readable paths. It cannot
verify actual mount flags, audio completeness, database permissions, bucket
privacy, provider credentials or the proxy network. Before release, confirm
the restricted database roles, [private bucket write/read and cleanup](../bucket-check/README.md),
and [Google authorization destination](../google-check/README.md). A passing health endpoint is
insufficient. The [offline Compose exercise](../README.md) has no external
network access and remains separate.

After the gate is in place, use an approved tester IP to compare
`OPTIONS` and credentialed `GET /api/v1/me` for each approved origin.
Require a successful preflight and authenticated response with the exact
origin, credentials enabled and `Vary: Origin`. Repeat from that IP with
an unapproved origin and require neither CORS grant. Verify synthetic
reset and notification links use the primary app, recording only the
origin. Never retain cookies, authorization headers or link tokens.
Repeat the [browser checks](../pages/browser.md) and separately verify
network denial for unapproved IPs. CORS alone cannot stop direct requests.

Run the synthetic CLI tests with
`./node_modules/.bin/vitest run tests/scripts/preflight.test.ts`.
