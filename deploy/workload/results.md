<!-- DEP-16 local evidence for sizing. Keep hosted acceptance separate. -->
# Classroom workload rehearsal, December 31, 2026

**Local measurement only.** All 48 students and both teachers started at least one
successful activity in every minute of both runs. These results do not
establish the capacity of an Oracle VM or a paid VPS. Repeat on an approved host before deciding whether to migrate.

## Paced results

Compare equal five-minute windows against the [adopted October 1 result](../../docs/e2e-x07-performance-fixes.md)
and [October 21 baseline](../../docs/performance/x07/baseline-20261021/README.md).
The last column is a separate endurance run. All latencies are milliseconds.

| Metric | Oct 1 | Oct 21 | Dec 31, 5 min | Dec 31, 60 min |
| --- | ---: | ---: | ---: | ---: |
| API requests | 5874 | 5886 | 5837 | 70101 |
| Requests/s | 19.58 | 19.62 | 19.46 | 19.47 |
| Activities | 2722 | 2727 | 2703 | 32461 |
| Unexpected requests / activity errors | 0 / 0 | 0 / 0 | 0 / 0 | 0 / 0 |
| API p50 | 12.89 | 12.84 | 22.70 | 23.96 |
| API p95 | 34.94 | 37.42 | 152.34 | 90.40 |
| API p99 | 51.92 | 54.46 | 170.87 | 164.73 |
| Draft saves | 434 | 434 | 431 | 5195 |
| Draft p95 | 40.31 | 45.50 | 179.61 | 174.18 |
| Teacher dashboard activity p95 | 68.92 | 90.28 | 171.00 | 184.31 |

December five-minute API p95 was 4.36× October 1 and 4.07× October 21.
Draft p95 was 4.46× and 3.95× respectively. Throughput stayed close.
Treat the latency increase as a shortfall against both references.
October used a separate Node HTTP agent per user. December used Node
fetch over HTTPS with a shared connection pool and a separate cookie jar
for each actor. The TLS proxy, database relay, application revision and
host load also differ.
One run cannot attribute the change to application code. Only 18 teacher dashboard
samples entered the short run, so nearest-rank p95 equals its maximum.

- UTC windows ran from 16:31:45.214 to 16:36:45.214 and
  16:38:39.469 to 17:38:39.469. Each used a fresh database copy.
- A 30-second ramp and 60-second warmup preceded each window. We used
  [the original activity mix](../../docs/performance/x07/load.mjs) with
  deterministic 3–8 second pauses after activities. Fifty paced sessions
  do not mean 50 continuously outstanding requests.
- We counted requests and activities by start and used nearest-rank percentiles.
  Draft saves are an API subset. We excluded setup, probes, rotations, file
  operations and CSV. October allowed either 200 or 404 for student grade
  reads. December required the expected status and checked the submission
  ID and score or the missing-grade response. The zero-error totals use
  different checks.
- The five-minute run required zero renewals. The hour used 200 successful
  rotations across 50 identities. The first wave started ten minutes after ramp-up began.
  Renewals were scheduled 2.6 seconds apart and repeated every 13 minutes.
  Staggering is a property of this runner. Real browser sessions may align.
- Both windows stayed below the **proposed** p95 ceilings of 500 ms
  for ordinary requests and 1000 ms for draft saves. Unexpected requests
  accounted for 0% of ordinary traffic in both runs (proposal below 0.5%).
  Targets still await approval. Keep X-07 and production acceptance open.

## Resource evidence

| Run | UTC sample bounds | Samples | Mean CPU | Peak RAM GiB | Peak DB connections | RX / TX MiB |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| 5 min | 16:31:43.474–16:36:45.919 | 152 | 5.58% | 13.33 | 10 | 468.84 / 468.84 |
| 60 min | 16:38:37.564–17:38:40.668 | 1800 | 3.29% | 13.29 | 10 | 7804.70 / 7804.70 |

Two-second samples bracket the measured windows. CPU includes I/O wait.
RAM is host total less available. Database counts include idle connections
and exclude the sampler. An earlier comparison reported zero connections
because the owner could not see other roles’ backend types. We discarded that
series and repeated using PostgreSQL’s per-database connection count.
The isolated loopback interface includes TLS, proxy and database relay
traffic. RX and TX overlap. Neither is billable egress. Sampled peaks may
miss brief spikes.

## Separate shared-address and burst checks

At 16:37:25 UTC, one isolated client address sent 50 simultaneous refreshes. Thirty succeeded
and 20 returned HTTP 429 with a 60-second wait. All 20 recovered with the
same unspent cookies after 61.32 seconds from launch. Five failed logins
across five synthetic users then blocked a valid sixth login for 900 seconds.
It succeeded 901.11 seconds after denial. No clock, address, limiter or
restart override. A classroom sharing one address can see legitimate
requests throttled even when ordinary API timings are acceptable.

Each row below is a separate concurrent wave. The table gives request ranges and
whole-wave elapsed time in milliseconds, outside ordinary API p95.

| Wave | Requests | Min–max | Elapsed |
| --- | ---: | ---: | ---: |
| Upload signing | 4 | 37.73–51.63 | 53.87 |
| Upload bytes | 4 | 7.66–10.77 | 11.69 |
| POST /api/v1/files/complete | 4 | 60.74–70.00 | 70.29 |
| Download authorization | 4 | 11.70–15.17 | 15.62 |
| Download bytes | 4 | 0.72–0.86 | 1.11 |
| Teacher analytics CSV | 2 | 88.40–161.89 | 161.90 |
| Deadline submissions | 48 | 398.62–434.80 | 445.70 |

Four 1024-byte synthetic PDF-shaped payloads passed promotion and exact
download comparison. The API signed the requests and validated checksums
using a local in-memory HTTPS object endpoint. These timings **exclude live R2**.
Each teacher exported their own courses. The submission wave began
2.997 seconds before the 16:55:30.099 UTC deadline. All 48 arrived on time. The first
student and teacher saw the same official 70-point grade and feedback.

## Integrity and scope

[Fixture and host checks](README.md) verified 100 students, two teachers,
one administrator, four courses, 200 enrollments, 120 assignments, 4800
historical submissions, 3400 grades and 100 original activity days. Only
48 students and the two teachers generated traffic. Each paced run started
with 48 drafts saved through the API. Including setup, warmup and unchanged
saves, the host reconciled 580 and 5344 acknowledgments against 48 final drafts
per run and their ordered revisions. The hour retained 5248 prior revisions and 48 current drafts. The remaining 48 acknowledgments were unchanged saves. The separate burst matched 48
submissions, one grade and four object records. Session and shared-address
checks changed no work or grades. Each run verified the owner’s grade,
classmate and unrelated-teacher denial, and identity before and after.
The burst also checked peer denial for files and the new grade. All
historical grades remained intact. No email sends or retries were attempted.

- Application revision `a581df2b` remained unchanged across the measurement
  commits. [Preflight](sessions.md) used `526759d7`,
  [comparison](paced.md) `d538006b`, the hour and [shared address](shared.md)
  `ea0e63f8`, and [bursts](burst.md) `258eaf61`.
- These are runner revisions. The host checked the hour after the burst
  changes landed. Those changes did not change paced verification.
- Local Omarchy workstation, Core Ultra 5 225H, 14 logical CPUs, about
  30.3 GiB RAM. Node 24.22.0 production-mode API. PostgreSQL 17.11 in
  Docker with two CPUs, 2 GiB RAM, 87 verified migrations and normal runtime
  role. HTTPS terminated locally with a temporary trusted certificate.
  October used direct HTTP keepalive with separate loopback source addresses. Both December paced runs used one real loopback source address per run.
- Client, proxy, API and database shared a workstation. Isolated network
  namespaces had loopback only. The shared-IP and burst tests overlapped
  parts of the hour in separate API processes, network namespaces and
  database copies on the same PostgreSQL instance. Host figures include
  other activity. No dedicated VPS resource inference is possible.
- Workers paused, outbound mail blocked, AI off. No browser, physical phone,
  hosted release, public edge, external runner or real provider traffic.
  Repeat [DEP-16](../../docs/deployment-user-stories.md#dep-16--measure-the-target-classroom-workload-p1)
  with those hosted controls and an approved external client. Keep #333
  through #338 open. Stop acceptance for any lost work, corrupted grade
  or unauthorized data, regardless of timing.
