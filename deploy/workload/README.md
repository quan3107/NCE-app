<!-- DEP-16 keeps the disposable database, approved clients and published evidence separate. -->
# Measure the X-07 classroom

Use Node 24.22, locked dependencies, a compiled backend and one **new disposable**
PostgreSQL 17 installation per experiment. Use a dedicated workload database,
never the classroom, a customer installation or a restored production copy.
Follow [migration and bootstrap](../database/migrate.md) through reference data,
before creating accounts. For isolated local tests use the CI roles and
`nce_test`. Use only synthetic users. Neither the historical setup script
nor the old HTTP load generator is safe for a hosted target.

See [session checks](sessions.md), [paced traffic](paced.md),
[shared-IP recovery](shared.md), [bursts](burst.md) and
[the December local results](results.md).

## Block delivery first

Keep the API stopped until setup succeeds. Verify the release, cluster ID,
volume and private loopback owner connection independently. Use an isolated
network with outbound delivery blocked, dummy mail credentials, AI off,
`NCE_MAIL_ENVIRONMENT=rehearsal`, a single controlled recipient outside
`x07.example.test`, and `NCE_WORKERS_PAUSED=true` on every API start.
Remove other job consumers and schedules. Check these controls on the actual
process, including after restarts. The host command checks the operator's
confirmation and database evidence, not the runtime firewall or running API.
Discard this installation under the approved disposal procedure before
enabling workers or real credentials. Never release, restore or replay these
queues. Four courses × 50 learners × six approaching deadlines can create
1,200 reminders before retries. The host check rejects even one attempted
notification email. Worker costs and delivery behavior are outside these results.

## Prepare and verify on the database host

Use separate private shells, no tracing, no dotenv files and no secrets in
arguments. Run from the repository root. Supply `DIRECT_URL` privately only
to the short-lived host job using the owner on 127.0.0.1 in the database
network namespace. Keep the API and external runner free of owner settings.
Set `X07_CLUSTER` to the independently approved decimal system identifier.
Confirm the delivery controls above before setting the acknowledgment.

```bash
set -eu
umask 077
export X07_EVIDENCE_DIR="$(mktemp -d)"
export NCE_WORKERS_PAUSED=true X07_CONFIRM=disposable-mail-blocked
node deploy/workload/host.mjs prepare
node deploy/workload/host.mjs before compare
```

Choose exactly one of `session`, `compare`, `soak`, `shared` or `burst`.
The date shift keeps the September 26 age distribution. Check for 103 users,
four courses, 200 enrollments, 120 assignments, 4,800 historical submissions,
3,400 grades and 100 activity days. The runner prepares the 48 active drafts
for paced runs. Preserve the original [October evidence](../../docs/performance/x07/baseline-20261021/README.md).

Only transfer `run.json`, `fixture.json` and `actors.json` privately to the
approved runner. The last contains independent random credentials for the
48 students and two teachers only. Never commit these files or the raw
receipts. Keep the before snapshot on the host. Stop all traffic after the
run and copy back the matching private `receipts.json`. Run
`node deploy/workload/host.mjs after` in the original host shell.
Use a new directory and clean database copy for each repeat. Never mix runs.

Require successful runner exit, all mode checks, isolation and a matching
`verified.json` before using timings. The host compares ordered draft payloads
including replacements, student, assignment, status, version, new grade identity,
grader, scores and feedback. It fingerprints the original submissions and
grades, roster and assignments in consistent snapshots. A missing receipt,
cross-user access, altered grade or lost write blocks acceptance. Stop and
investigate failures with private evidence. Publish only aggregate results.
For read-only session and shared-address checks require no work or files.
The burst contract requires four completed files (one each for students
1–4, with metadata receipts ordered by file ID), 48 final submissions on
Course 1 Essay 26 and one official grade for the first learner by the
owning teacher. Keep the prepared fingerprint and verified run ID private.
The external release, runner, allowed networks and provider gates remain pending.
