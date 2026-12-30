<!-- deploy/storage/README.md connects only the rehearsal API to its own private R2 bucket. -->
# Private rehearsal storage

Keep #223 open for the real bucket. Merging this configuration authorizes
no account, bucket, DNS or credential changes. Run the local checks with
synthetic values from a clean checkout.

```bash
node deploy/tunnel/check.mjs
cd backend
NODE_ENV=test node_modules/.bin/vitest run tests/config/r2.test.ts tests/scripts/probeBucket.test.ts tests/scripts/preflight.test.ts
```

## Prepare only after approval

1. Record the approved rehearsal account, jurisdiction, new bucket name
   and gated frontend origin independently. Use Standard storage. Never
   reuse the [historical test bucket](../../docs/r2-storage-verification.md),
   credentials, a production target or real student data. Keep separate
   accounts or buckets, tokens and release records for future production.
2. Keep [public access](https://developers.cloudflare.com/r2/buckets/public-buckets/)
   off. Verify no public development URL, custom domain, public proxy,
   Worker binding or policy grants access. Use the target's S3 endpoint.
   Require access denial for an unsigned request to a known synthetic
   object even from the permitted browser origin. CORS grants no storage
   permission. Verify exact-origin CORS and pending-only expiry before use.
3. Create a dedicated [Object Read & Write credential](https://developers.cloudflare.com/r2/api/tokens/)
   limited to this single bucket. Confirm scope in the provider controls
   without attempting access to other environments. Do not grant bucket
   administration. Record expiry and rotate before it expires.

## Isolate credentials

Use the private persistent directory and clean Docker context from the
[private runbook](../README.md). In its settings file specify only the
non-secret storage identifiers `R2_ACCOUNT_ID`, `R2_JURISDICTION` and
`R2_BUCKET`. Place the access key ID and secret in separate regular files
named `r2_access_key_id` and `r2_secret_access_key` there, one value per
file. Keep them outside Git, build contexts and logs. Use owner-read-only
mode 0400 or 0440 with a dedicated reader group. Ensure the mapped API
UID can read the bind-mounted files. Do not use symlinks or inline R2
credentials together with these mounts. The API and its in-process jobs
share credentials. PostgreSQL, the connector and frontend receive none.

Require the [hosted preflight](../preflight/README.md) and approved
[bucket probe](../bucket-check/README.md) with the same mounts and
effective `R2_ACCESS_KEY_ID_FILE` and `R2_SECRET_ACCESS_KEY_FILE` paths
as the API. Independently compare the approved identifiers. Verify
readability as the API user without printing values. A failed or missing
check blocks release. Changing the secret invalidates in-flight upload
intents. Drain them before rotation and verify again after replacement.

## Use the full stack consistently

Follow the [tunnel runbook](../tunnel/README.md) including the external
egress firewall, access gate, log checks and explicit approvals. For the
storage rehearsal replace its `hosted_compose` function with this one
**before** starting services. Keep all three files in this order for
every hosted operation including recreation. Reuse the saved project,
settings directory and volume. Running the base or tunnel stack alone
can recreate the API without storage.

```bash
hosted_compose() {
  rehearsal_docker compose --env-file "${d:?}/settings" -p "${project:?}" \
    -f deploy/compose.yaml -f deploy/tunnel/compose.yaml \
    -f deploy/storage/compose.yaml "$@"
}
hosted_compose config --quiet
```

After startup verify the API can read its credentials and check the live
bucket with authorized synthetic transfers. Never publish the expanded
configuration. Record only revision, environment label, time, scope and
check outcomes. On mismatch stop uploads, retain private access controls
and investigate before retrying. Do not delete the bucket or volume.
