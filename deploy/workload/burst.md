<!-- DEP-16 isolates transfer costs, teacher export and deadline contention. -->
# Check separate bursts

Use [host controls](README.md) and [approved runner controls](sessions.md)
on a new disposable installation with synchronized clocks (under one
second skew). Use a private synthetic bucket with no real data. Obtain
separate approval for the release, traffic, temporary deadline change,
object writes, reads, retention and cleanup before using real storage.
The runner cannot establish that these approvals exist. Use no live
storage for local checks.

1. Confirm mail delivery is blocked and complete setup. Prepare the runner
   in advance with the synthetic users and fixture. Set `X07_STORAGE_ORIGIN`
   to the exact approved HTTPS origin of signed requests, including the
   bucket prefix if virtual hosted. Set `X07_STORAGE_BUCKET` to the approved
   dedicated bucket name. Never provide an account key to the client.
2. Set `X07_BURST=isolated-transfer-window` on host and runner. Run
   `node deploy/workload/host.mjs before burst` with the API stopped.
   This changes only Course 1 Essay 26 on this disposable copy and takes
   a new baseline. The deadline is two minutes from setup. Start the API,
   send the private run descriptor and execute the runner immediately.
3. The first four students each send one distinct 1,024-byte synthetic
   PDF-shaped payload, then complete, authorize and download in separate
   parallel waves. Require byte equality and denial to a fifth learner.
   Two teachers export CSV concurrently. Keep every wave outside ordinary
   API latency. The deadline wave launches 48 concurrent submissions
   targeting three seconds before cutoff. Require launch in the last five seconds before cutoff. Record late acknowledgments separately.
   Teacher one grades the first submission and the owner and peer check it.
4. Return receipts to the host. Require `after` verification, including
   all 48 submissions, one grade and four file locations. Stop on any
   mismatch. If the client fails, let requests drain. Return private
   `partial.json` if produced, then run `after`. It must fail even if the
   acknowledged rows match. A matching `diagnostic.json` indicates those
   writes matched. Missing evidence or any extra rows require investigation.
   Inspect private `burst.json` for per-request samples, elapsed
   time by wave and deadline offset. Report counts and ranges for small
   samples. Never publish signed URLs, object paths, credentials or CSV.
   Clean up only the approved disposable resources after verification.

Local in-memory storage exercises application promotion, checksums, metadata
and access control. It cannot validate provider policy, actual R2 latency,
CORS, signature expiry, large transfers or real-world throughput.
