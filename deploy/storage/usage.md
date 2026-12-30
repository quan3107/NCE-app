<!-- deploy/storage/usage.md checks measured Standard usage before continuing rehearsal traffic. -->
# Measure R2 usage

Keep #229 open until an authorized operator records real measurements.
The report has no network access. It reads aggregate JSON on standard
input and needs no provider token. From the project root run

```bash
node --test deploy/storage/usage.test.mjs
printf '%s\n' '{"dailyPeakBytes":[3000000000,6000000000],"classA":600,"classB":900}' | node deploy/storage/usage.mjs
```

This synthetic two-day example contributes 9 billion byte-days, or
0.3 GB-month so far, rounded up to one unit. It provides no forecast.

## Collect after approval

1. Confirm the [private target](README.md), Standard storage, billing
   boundaries and current [R2 allowances](https://developers.cloudflare.com/r2/pricing/).
   Use account-wide totals across all Standard buckets sharing the
   allowance. Stop if the provider terms or 30-day period differ.
   Infrequent Access and other services have separate charges.
2. Use the provider billing dashboard and [R2 metrics](https://developers.cloudflare.com/r2/platform/metrics-analytics/)
   with read-only access. Record stored bytes and operation counters
   before and after each approved transfer drill. Allow reporting lag.
   Record the test bucket deltas separately for attribution. Include
   metadata, pending objects, incomplete multipart storage and temporary
   copies when reconciling storage. A current size or sum of uploaded
   file sizes cannot establish a daily peak.
3. Prepare a private JSON file outside Git with exactly the three fields
   above. Supply one account-wide peak in bytes per consecutive completed
   billing day from day one, oldest first. Aggregate simultaneous usage
   across buckets before taking each daily maximum. Supply cumulative
   Class A and B **request counts** for those same days, before allowance
   deductions or billing-unit rounding. Use nonnegative safe integers.
   Never substitute zeros for gaps or sum cumulative readings. Check dates,
   coverage and account independently. The tool cannot detect missing days
   or the wrong account. If only sampled analytics are available, label the
   result an estimate. Missing or unreconciled data blocks acceptance.

```bash
node deploy/storage/usage.mjs < "${private_measurements:?}"
```

## Interpret the result

Compare the sum of peak bytes divided by 30 billion with 10 GB-month
using decimal GB. Operations have separate allowances of one million
Class A and ten million Class B per month. Status compares raw usage
before rounding. Cloudflare rounds up billing units, so even one extra
request can incur an additional million-request unit. A partial report
only counts observed days. Include remaining storage time and expected
traffic before any further work. Even idle storage can exhaust headroom.

Exit 0 means all three observed values are below 80%. Exit 1 means invalid
input. Exit 2 means at least one warning (80% or more), reached allowance
(`at`) or excess (`over`). Pause uploads and benchmarks at a warning,
if projected usage reaches that point or if data is uncertain. Check
provider billing and get approval before continuing. Budget notifications
and this local check cannot cap charges. Record only revision, day range,
aggregate readings, statuses and discrepancies. Keep account identifiers,
object keys, signed URLs and credentials out of shared evidence.

## Reconcile requests

For each normal [file transfer](../../backend/src/modules/files/r2-storage.ts),
signing is local. The browser PUT to staging and verified PUT to the
accepted key each count as Class A. Verification GET counts as Class B.
The staging DELETE is free. Each further GET, range GET or HEAD reaching
R2 adds read traffic. For example, 100 students submitting three recordings
once each would generate 600 writes and 300 verification reads before
playback. Check actual counts for retries, probes, listings, downloads,
other workloads and error responses. Use provider measurements for the
comparison. Local protected lesson files do not consume R2 storage.
