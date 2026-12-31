<!-- deploy/monitor/budget.md covers provider warnings and Oracle reclamation response. -->
# Check usage before sending or uploading

Use an independent operator host with Node 24. Test with
`node --test deploy/monitor/budget.test.mjs deploy/storage/usage.test.mjs`.
Run every five minutes and before any planned batch, restore or drill.

```bash
timeout 10s node deploy/monitor/budget.mjs < "${private_aggregates:?}"
```

Supply the following JSON shape with fresh **account-wide** values.
The example uses a fixed test clock and deliberately expires. Never
include account names, secrets, addresses or object identifiers.

```json
{"checkedAt":1800000000,"finishBy":1800000060,"storageStart":1799999000,"mailStart":1799999800,
 "dailyPeakBytes":[7000000000],"extraBytes":1000000000,
 "classA":799990,"extraA":10,"classB":7999990,"extraB":10,
 "accountUsed":200,"pending":4,"planned":10,"retries":6,"otherTraffic":10,"reserve":10}
```

- Use integer UTC epoch seconds for the provider billing period start,
  Brevo day start and oldest verified observation. Require the actual
  provider boundaries and complete coverage. Validate identities,
  reporting lag, periods and terms independently. Stop on gaps, unbounded
  concurrency or changed terms. Use positive headroom for uncertainty.
- Set `finishBy` to the latest UTC epoch second by which the current
  step will finish, including all in-flight requests and retries. Require
  a positive window of at most five minutes, within the 15-minute
  freshness limit and strictly before the next R2 peak-day boundary,
  R2 billing rollover and Brevo daily reset. For observation only, use
  the next second. Pause work before the earliest boundary and block
  automatic retries across it. Resume only after a fresh check with
  new account-wide totals, remaining work and other callers in the new
  window. Split long operations into bounded steps. If completion or
  safe pause cannot be guaranteed, do not start. The operator must
  enforce this deadline separately. A pass cannot authorize later work.
- Follow the [usage inventory](../storage/usage.md). Include the current
  partial day here, one peak per consecutive day since `storageStart`.
  Budget [R2 Standard](https://developers.cloudflare.com/r2/pricing/) against
  10 GB-month, one million Class A requests and ten million Class B requests
  per 30 days. Include metadata, incomplete multipart storage, pending
  uploads, copies, retention overlap and backups. Use cumulative raw
  operation counts. Include all shared buckets, tests, retries and recovery
  reads and writes. Run separately per independent billing account.
  Track non-R2 recovery storage against its own quota. Other storage
  classes or paid features need separate approval.
- Bound additional concurrent bytes with `extraBytes`, assuming they and
  today's peak persist to period end. Before any new copy the separate
  `storage-next` forecast conservatively carries the full projected peak
  through every day of the following period too. Include overlap from
  the retention plan and later additions in the bound. Recheck each
  affected period independently before committing to longer retention.
  A 12 GB recovery copy on an otherwise empty day 30 adds only 0.4 GB-month
  this period but triggers a 12 GB-month forecast next period. Never
  delete a required recovery point just to clear a warning.
  Supply upper bounds on remaining
  operations in `extraA` and `extraB` including unreported usage.
  Avoid double counting observed totals. Compare actuals before and after
  a drill. Reconcile completed days with the existing usage report.
- Count recipients under the [Brevo daily allowance](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)
  of 300. Use the [mail plan](../auth/brevo.md) counts including campaigns,
  test recipients, resets, retries, outstanding mail, other callers and
  a positive reserve. Run that separate sender gate too. Suppress all bulk
  mail, including the potential 1,200 classroom reminders.

At 80% of any allowance including planned consumption the check exits 2
and emits fixed categories. Pause optional jobs and tests and notify the
owner independently of Brevo. On any other failure, an observation older
than 15 minutes or ten minutes of missing checks, alert on unknown usage
and keep work blocked. Confirm fresh evidence and owner approval before
resuming. This advisory check neither reserves quota nor caps charges.

## Oracle notice response

Verify the tenancy administrator mailbox and an independent backup
operator outside Oracle. With approval configure [OCI announcement
subscriptions](https://docs.oracle.com/en-us/iaas/Content/General/Concepts/announcements_topic-Subscribing.htm)
across the tenancy and confirm receipt. Route provider mail including
reclamation notices immediately to the independent on-call channel.
Check spam rules, delivery failures and console announcements daily.
Test routing with a synthetic message and verify acknowledgement at both
destinations. Escalate an unacknowledged notice after five minutes.

[Idle instances can be reclaimed](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm).
Never assume notice will arrive. Keep external readiness and backup
alarms active. On notice verify it directly in the console, record the
deadline privately, alert the owner, freeze risky changes and verify
off-account data and media recovery. Prepare the replacement host.
Require separate approval for cutover, replacement or spending. No live
accounts, notifications or provider dashboards were used for this check.
