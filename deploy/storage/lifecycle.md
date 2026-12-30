<!-- deploy/storage/lifecycle.md limits the expiry drill to private rehearsal staging objects. -->
# Expire abandoned staging objects

The [example rule](pending-rule.json) is **one** S3-compatible rule,
not a replacement for a bucket's lifecycle configuration. The API issues
a 15-minute PUT and completion intent. It verifies bytes, writes to
`uploads/`, commits metadata and then tries to remove `pending/`.
Incomplete attempts, failed checks or cleanup failures can leave staging
bytes. Two days gives the upload and retry window a wide margin.

From `backend/` with installed dependencies, generate the Prisma client
for the shared types and run the tests with mocked database access.

```bash
NODE_ENV=test npm run prisma:generate
NODE_ENV=test node_modules/.bin/vitest run tests/modules/files/files.lifecycle.test.ts tests/modules/files/files.recovery.test.ts
```

The local check compares the configured prefix and lifetime with a real
synthetic intent, SDK signature and accepted key. Recovery tests exercise
failed inserts and overlapping completions. No local clock advance proves
provider deletion.

## Approved bucket only

1. Require explicit lifecycle and synthetic object approval after the
   [private bucket checks](README.md). Verify account, jurisdiction and
   bucket independently. Review and preserve the entire current policy
   privately. Stop on production data, unrelated owners, a conflicting
   rule ID, an unscoped object expiration or any rule that could remove
   accepted objects. Check existing staging inventory before changing
   rules. Older matching objects may already qualify.
2. In the [R2 lifecycle settings](https://developers.cloudflare.com/r2/buckets/object-lifecycles/)
   add only the named enabled rule. Set the literal case-sensitive prefix
   to `pending/` with the slash, no wildcard and no leading slash.
   Expire objects after two days. Do not change storage tiers or remove
   the existing multipart-abort policy. Use a separate authorized operator
   for configuration. The API remains limited to object access.
3. Read back **all** rules. Compare the filter and action to the example
   and verify no other object expiry covers `uploads/` or `release-checks/`.
   A multipart abort does not clean up completed single PUTs. If incorrect,
   stop new writes and have the approved operator disable the unsafe rule
   immediately. Restoring policy cannot recover deleted data.
4. Create two distinct authorized synthetic uploads after verification.
   Complete one normally. For the other, PUT but never call completion.
   Verify both objects exist, check the accepted application's file ID,
   sizes and SHA-256 and confirm the abandoned key has no committed row.
   Check the staging expiration metadata and require **no expiration** on
   the accepted object. Check both during the valid upload window.
5. Recheck after the provider's expiration time and processing delay.
   Cloudflare describes removal as typically within 24 hours of expiry.
   Use fresh authorized object checks. Require absence of the abandoned
   key, distinguishing a missing object from expired credentials or
   denial. Require the same accepted file ID, a newly authorized download,
   the original bytes and no expiration on the accepted object. Never
   manually delete the staging control to simulate lifecycle success.

Keep #228 open until the live observation succeeds. Record times,
revision, rule ID, counts and comparison results only. Keep keys,
credentials and signed URLs private. Investigate orphaned final objects
separately. Never expand the rule to `uploads/` to clean them up.
