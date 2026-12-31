<!-- DEP-16 keeps the two X-07 windows and resource evidence separate. -->
# Measure paced traffic

Use the [host](README.md) and [client](sessions.md) controls. Check both
clocks against UTC, with less than one second skew. Use separate clean
installations and directions below for `before compare` and `before soak`.
Start the API with workers paused. Verify the production 15-minute access
lifetime and default limits. Allow at least 70 minutes for the long run.

1. In the private host shell set `X07_INTERFACE` to the Linux traffic
   interface. Before entering the database network namespace on the Linux
   host, export `X07_HOST_PID=$$` and
   `X07_HOST_NETNS="$(readlink /proc/$$/ns/net)"` in a persistent host shell.
   Verify the intended interface routes the traffic. Keep that shell alive.
   Enter only the database network namespace, preserving the host PID
   namespace, procfs and these variables. Do not run inside the DB container.
   Require access to the original host process network counters. Local
   isolated tests instead select the shell in the loopback namespace.
   Start `node deploy/workload/host.mjs monitor &` and capture
   `sampler=$!` in that shell. Confirm samples are arriving. Never send
   database settings to clients.
2. Run `node deploy/workload/runner.mjs` once on the approved runner.
   A separate login, isolation and 48-draft setup precedes timing. Stop on
   failure. Never substitute partial timing for a complete run.
3. After the client finishes, allow at least six more seconds of samples.
   Stop the sampler with `kill -TERM "$sampler"` and `wait "$sampler"`.
   Return private `timing.json` and `receipts.json` to the original host
   directory. Stop API traffic. Run `node deploy/workload/host.mjs after`
   and require a matching verified report. Keep the original samples private.

The [X-07 action sequence](../../docs/performance/x07/load.mjs) uses 48
learners and two teachers, closed-loop 3–8 second pauses, 30 seconds to
ramp up and another 60 seconds to warm up. Measure five minutes and one
hour separately. A user counts throughout if they start at least one
successful activity in every measured minute. A missed minute is a shortfall.
Each session renews from minute ten, spaced by 2.6 seconds and repeated
every 13 minutes. Check 200 successful rotations across 50 actors in the
long run. Actual spacing can vary with request and think times.

Count requests and activities by start in the half-open measurement
window, waiting for completion. Report nearest-rank milliseconds, ordinary
unexpected requests divided by ordinary requests, draft saves separately
and as a subset of ordinary API, and rotations separately. Only missing
grades on known ungraded work expect 404. Read timeouts, connection resets and JSON HTTP
408/500/502/503/504 reads count as errors. Repeat failed read activities
after a normal pause. Exclude failed activities from participation.
A challenge, denial, failed write, authentication or integrity error stops the run.
An interrupted summary can omit outstanding requests and is diagnostic only.

Samples every two seconds bracket the measured window. Report whole-host
non-idle CPU including I/O wait, peak used memory (total less available),
peak connected database backends excluding the sampler (including any internal connections) and interface RX/TX deltas.
Report sample times and background load. A gap of six seconds or a counter
reset invalidates the series. Sampling can miss spikes. Shared hosts and
loopback traffic cannot establish dedicated capacity or billable egress.
Hosted acceptance and proposed performance thresholds remain open.
