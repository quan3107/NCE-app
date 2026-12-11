<!--
Where: X-07 performance evidence. What: October 21 current-checkout baseline.
Why: Preserve fresh measurements separately from the adopted October 1 reference.
-->

# Current checkout performance baseline

Measured October 21, 2026 on `main` at `3286d6fab254565fb187fc385bd49625b1e25791`, with the existing local documentation/root lockfile edits preserved. Production application code was unchanged. Small harness changes support a new evidence directory/container and date-rebased fixtures. This is the current local measurement; the October 1 adopted comparison is retained in [`../fixes-20261001/`](../fixes-20261001/).

**The five-minute API workload completed 5,886 requests and 2,727 activities across 50 accounts with zero unexpected request or activity errors. Request p95/p99 was 37.4/54.5 ms. Under the browser throttle, public LCP median was 2.228 s, teacher dashboard ready median 2.669 s and student dashboard ready median 3.676 s.**

Browser readiness is close to the October 1 samples. API p95/p99 and draft-save p95 are higher in this run. A single short run, a newer Chromium version and a fresh database do not establish a statistically significant code regression. X-07 full acceptance still needs approved targets, a physical-device baseline and hosted storage transfer evidence.

## API results

The measured window started at **10:00:33.702 UTC** and lasted 300 seconds. A 30-second ramp and 60-second warmup preceded it. All 50 accounts produced measured requests. There were 48 students and two teachers, with deterministic 3–8 second pauses after completed activities. This is a paced workload, not 50 continuously outstanding requests or a saturation test.

| Measurement                          | October 1 reference | October 21 current |    Change |
| ------------------------------------ | ------------------: | -----------------: | --------: |
| Measured requests                    |               5,874 |              5,886 |       +12 |
| Completed activities                 |               2,722 |              2,727 |        +5 |
| Requests/second                      |               19.58 |              19.62 |     +0.04 |
| Unexpected request / activity errors |               0 / 0 |              0 / 0 | unchanged |
| Request p50                          |            12.89 ms |           12.84 ms |     −0.4% |
| Request p95                          |            34.94 ms |           37.42 ms |     +7.1% |
| Request p99                          |            51.92 ms |           54.46 ms |     +4.9% |
| Maximum request latency              |            78.81 ms |           90.01 ms | +11.19 ms |
| Draft-save p95                       |            40.31 ms |           45.50 ms |    +12.9% |
| Teacher dashboard activity p95       |            68.92 ms |           90.28 ms |    +31.0% |
| Response-body transfer, decimal MB   |              114.84 |             114.98 |  +0.13 MB |

There were **434 successful draft-save requests**, all returning 201. Teacher dashboard activity has only **19 measured samples**, so its nearest-rank p95 is its maximum; its median was 33.44 ms. The run-wide observed peak was 19 requests in flight. Expected missing-grade 404 responses are permitted by the harness and are distinct from unexpected errors. The final drain tail was approximately 66 ms.

All measured HTTP used normal password authentication, the `nce_runtime` database login and application access/RLS checks. The generator, API and PostgreSQL shared this machine over HTTP keepalive loopback, without synthetic API-network latency or CPU throttling. API pool size and transaction acquisition defaults were unchanged.

Full endpoint sample counts, percentiles, status counts and activity breakdowns: [API summary](api-summary.json).

## Browser load results

Chromium ran against the built frontend through Vite preview and the compiled production API. Each route had one unthrottled reference and **three cold navigations** under the synthetic profile. Conditions: 1365×900 viewport, cache disabled, 4× CPU slowdown, 150 ms added latency, 1.6 Mbps download and 750 Kbps upload. Non-loopback browser requests were blocked, including hosted Google Fonts.

| Browser measurement            | October 1 reference | October 21 current |
| ------------------------------ | ------------------: | -----------------: |
| Public LCP median              |             2.308 s |        **2.228 s** |
| Public content ready median    |             2.209 s |            2.170 s |
| Student dashboard ready median |             3.736 s |        **3.676 s** |
| Student dashboard LCP median   |             2.116 s |            2.052 s |
| Teacher dashboard ready median |             2.669 s |        **2.669 s** |
| Teacher dashboard LCP median   |             2.200 s |            2.200 s |

All 12 page-load samples completed without recorded page errors or readiness failures. Teacher dashboard idle windows emitted no further requests and did not drain submission history. LCP and data readiness measure different events: the student dashboard's LCP does not mean all assignment data is ready.

[Individual samples, transfers, long tasks, request counts and excluded assets](browser-load-summary.json).

## Interaction results

All **20 scripted interactions** completed without recorded operation failures. Each interaction is one exploratory sample, not a p95, field INP value or statistical comparison.

| Interaction                                                 | October 21 wall time | Additional observation                                                     |
| ----------------------------------------------------------- | -------------------: | -------------------------------------------------------------------------- |
| Teacher submissions queue ready                             |              0.534 s | 50 rendered rows; no long task in this sample.                             |
| Queue Next / Previous                                       |      0.375 / 0.374 s | One summary request each; disjoint pages and exact first-page restoration. |
| Student grades ready                                        |              0.890 s | One bounded grade-batch request.                                           |
| Teacher analytics ready / filter                            |      1.088 / 0.266 s | Initial navigation included a 206 ms long task.                            |
| Teacher assignments ready                                   |              0.904 s | Bounded summary reads retained.                                            |
| Large Reading open / enter edit                             |      1.949 / 0.373 s | Enter-edit maximum interaction event 88 ms.                                |
| Reading typing                                              |              1.514 s | Includes deliberate 50 ms/key pacing; maximum event 40 ms, no long task.   |
| Switch to Passage 3                                         |              0.147 s | Maximum event 104 ms and one 94 ms long task.                              |
| Upload dialog open                                          |              2.647 s | Includes route/dialog dependency loading.                                  |
| Select 2 MiB PDF through native path and show storage error |              0.267 s | Correct local unconfigured-storage feedback; no long task.                 |
| Audit page 2 / return to page 1                             |      0.865 / 0.403 s | 50 rows each, zero overlap and restored first page.                        |

Audit Next was slower than the old single sample (0.390 s), while Previous was faster than its old 0.912 s sample. Preserve these observations without interpreting either as a stable regression/improvement. Student dashboard readiness, upload-dialog opening and analytics/Reading long tasks remain useful candidates for future profiling once targets are agreed.

Screenshots were inspected for the public page, teacher dashboard, queue page 2 and Reading editor. Content remained readable, summary counts were populated, pagination retained real rows and the editor displayed its passage/question controls. This is a focused desktop visual check, not comprehensive UX/mobile acceptance.

[All action timings, event durations, long tasks and request counts](browser-action-summary.json).

## Upload profiling

A separate profiling run after the API workload compared Playwright buffer injection with native file-path selection for the same 2 MiB PDF. Both browser-computed SHA-256 values matched the exact source bytes.

Native path selection completed in 284.5 ms with **no observed long task**; file read took 28.5 ms and SHA-256 took 6.8 ms. Buffer injection took 831.7 ms and included a 517 ms long task. This continues to distinguish test injection overhead from application hashing. Storage signing returned the expected local 503; successful hosted upload/download transfer and concurrency were not measured.

[Isolated profile summary](profile-summary.json). Full CPU profiles remain in the local evidence directory.

## Fixture and integrity checks

The fresh disposable PostgreSQL fixture began the timed harness with **103 users (100 students, two teachers, one admin), four courses, 200 enrollments, 120 assignments, 4,800 historical submissions plus 48 drafts, and 3,400 grades**. The PostgreSQL container retained the original two-CPU/two-GiB limit. Forty-eight drafts were prepared through the actual API before browser/load measurements so the initial collection shape matched the adopted reference.

Post-run checks confirmed:

- Exactly 4,848 submissions, 48 drafts belonging to 48 students, 3,400 grades and zero files. All 48 drafts contain the workload content prefix; current payload schema version remains 1.
- All four persisted Reading configurations exactly match the authoritative fixture builder, despite browser editing exercises being cancelled.
- Admin collection traversal returns 120 assignments and 4,848 distinct submissions; teacher traversal returns 60 assignments and 2,448 distinct submissions. Legacy collection pages remain bounded to 100 rows.
- Staff summary traversal retains 50-row bounds and complete totals: 700 pending submissions per teacher and 1,400 for admin. Assignment/detail/count parity, graded-cursor continuation and grade batch/individual parity pass.
- Anonymous/student staff access, foreign teacher detail, foreign learner grade visibility and oversized requests remain denied or omitted as specified.
- Fifty valid password logins sharing one loopback source address all returned 200 with existing rate-limit defaults.
- All 86 migrations pass exact deployed-history verification; the schema governance and runtime-role boundary SQL probes pass against the disposable database.

[Contract evidence](fix-contracts.json), [post-run collections and persistence](supplement-summary.json).

## Environment and comparison limits

The current environment is Node 26.8.1, Chromium **154.0.8037.97**, PostgreSQL **17.11**, Linux 7.2.8-9-omarchy, Intel Core Ultra 5 225H (14 logical CPUs) and approximately 32.5 GB host memory. Only PostgreSQL was container-limited; the API and browser ran on the host. [Environment and lockfile/harness hashes](environment.json).

Material differences from the October 1 reference:

- Chromium was **152.0.7977.82** previously. Current application builds and installed dependencies reflect the October 6 checkout.
- Previous raw temporary credentials/evidence had disappeared. A new `nce-x07-performance-20261021` container was created; the original stopped container and its volume were preserved.
- Fixture timestamps and the load generator's analytics range were shifted **20 days forward** to preserve their original relative ages and open submission windows. Past deadlines are October 10; future work is due October 30. Publication/participation/submission/grade dates were shifted consistently. The default zero-shift harness behavior is preserved.
- Auth sessions and audit history were freshly initialized rather than inherited from the earlier long-lived rehearsal. Supporting-table populations can affect timing even when the main fixture counts match.
- Shared-machine activity, CPU frequency and background work are uncontrolled. One warmed five-minute API run and three cold route samples do not establish production tail latency, saturation capacity or a statistically significant causal effect.

AI was disabled, Google/Brevo used dummy local configuration, R2 credentials were excluded, and hosted fonts/assets were blocked in the browser. No hosted load, external email or live provider measurement was performed. Physical-device, hosted font delivery and successful hosted storage transfer evidence remain outstanding. **No numerical SLO or full X-07 PASS is assigned.**

## Reproduction and retained artifacts

Raw evidence is retained at `/tmp/nce-x07-performance-20261021`: setup/build logs, environment/preflight, HTTP/activity rows, load/interactions, screenshots, CPU profiles, database summaries and verification logs. Credentials and private keys are mode-600 local files and are excluded from these repository summaries. Temporary evidence may be cleared by the OS; the repository numeric artifacts here preserve the results.

Only this rehearsal's API/preview processes and new container were stopped after verification. Its database/volume and evidence remain available. The original September container, DG-07 container and pre-existing worktree edits were preserved. No application code, dependency resolution, commit or push was made.

The new directory contains [the preparation helper](prepare.mjs), which records environment provenance and creates the matching 48 drafts through real authenticated requests. Choose a fresh evidence directory and unique container name when creating another rehearsal; ports 3018/4008/55448 must be free. Adjust the date shift for that run and retain changed conditions.

```bash
export X07_EVIDENCE_DIR=/tmp/nce-x07-performance-YYYYMMDD
export X07_CONTAINER_NAME=nce-x07-performance-YYYYMMDD
export X07_FIXTURE_DATE_SHIFT_DAYS=20 # Oct 21 minus Oct 1; adjust for another date
node docs/performance/x07/setup.mjs
node docs/performance/x07/baseline-20261021/prepare.mjs
node docs/performance/x07/verify-fixes.mjs
node docs/performance/x07/browser.mjs
node docs/performance/x07/browser.mjs --extra-only
node docs/performance/x07/load.mjs
node docs/performance/x07/supplement.mjs
X07_FIXTURE_DIR="$X07_EVIDENCE_DIR" X07_EVIDENCE_DIR="$X07_EVIDENCE_DIR/profile-isolated" \
  node docs/performance/x07/profile.mjs
X07_SUMMARY_DIR=docs/performance/x07/baseline-YYYYMMDD \
  node docs/performance/x07/summarize.mjs
node docs/performance/x07/setup.mjs stop
```

Both production builds and the real API/browser/database verification passed. Harness syntax checks and diff whitespace checks pass. The three existing harness files already fail repository Prettier formatting at `HEAD`; that existing style was preserved to avoid rewriting measured source. New evidence/helper/report formatting is checked separately. Full application unit suites were not repeated for a measurement-only task; no application code changed.
