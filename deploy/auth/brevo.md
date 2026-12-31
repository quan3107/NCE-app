<!-- deploy/auth/brevo.md gates rehearsal fixtures on sender, egress, recipient and daily allowance approval. -->
# Check rehearsal mail before fixtures

Keep #243 open until provider evidence is available. These offline tests
use synthetic settings and intercept delivery. Run from `backend/` with
locked dependencies, Node 24 and no dotenv files.

```bash
NODE_ENV=test npm exec --offline -- vitest run \
  tests/scripts/checkRehearsalMail.test.ts tests/utils/rehearsalMail.test.ts
```

## Before enabling mail or creating any fixtures

1. Require separate approval for the account, sender, outbound addresses,
   controlled test mailboxes and test window. Use a dedicated rehearsal
   key. In [Brevo's sender settings](https://help.brevo.com/hc/en-us/articles/208836149-Create-a-new-sender-From-name-and-From-email)
   confirm the exact From name and address, verified status, domain
   authentication and transactional sending access. Stop on any mismatch.
   Never copy provider keys into a plan, command line, frontend or log.
2. Verify the public **outbound** addresses of the API and in-process
   jobs from the actual network and NAT configuration, including IPv6 and
   failover. Ingress tunnel addresses do not establish egress. Confirm the
   [API key IP policy](https://help.brevo.com/hc/en-us/articles/5740111683858-Authorize-and-block-IP-addresses-for-API-and-SMTP-security)
   blocks unknown IPs and covers only independently approved ranges.
   Check automatic additions for broader subnets. Review SMTP separately.
   Stop on shared or changing egress, unexplained ranges or missing evidence.
   Never disable blocking to pass. Account-wide changes require separate
   approval and an inventory of every caller.
3. Require the [recipient controls](../environments.md#before-creating-rehearsal-accounts)
   for both reset and worker mail. Verify every fixture address independently,
   including teacher and peer. Use dedicated synthetic inboxes with no
   forwarding or distribution lists. Suppress all bulk mail and retries.
   Inspect pending work before connecting restored data to any sender.
4. From the approved record prepare a private JSON file outside Git.
   Use the exact ordered recipient list and sender, independent of the
   environment being checked. This example uses synthetic values.

```json
{
  "senderName": "Practice Class",
  "senderEmail": "teacher@example.invalid",
  "recipients": "student@example.invalid,teacher@example.invalid",
  "accountUsed": 250,
  "pending": 10,
  "planned": 4,
  "retries": 4,
  "otherTraffic": 12,
  "reserve": 20
}
```

5. In an isolated release checkout run the check from `backend/` with
   only the effective API settings `NODE_ENV=production`,
   `NCE_MAIL_ENVIRONMENT=rehearsal`, `NCE_REHEARSAL_RECIPIENTS`,
   `BREVO_SENDER_NAME` and `BREVO_SENDER_EMAIL` injected privately.
   It needs neither an API key nor network access. Use the installed
   source tools as in [preflight](../preflight/README.md). Compare the
   rendered and running settings before fixtures and after each change
   or restore. Use the full deployed Compose overlays throughout.

```bash
node --import tsx scripts/deployment/checkRehearsalMail.ts < "${approved_mail_plan:?}"
```

A nonzero result blocks sends. A pass checks only settings and arithmetic.
It cannot verify the provider, reserve quota or enforce a runtime cap.

## Count every recipient

Confirm the [free allowance](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan)
and current provider day before each batch. Count account-wide consumption,
pending sends including provider backlog, proposed sends, possible additional
attempts and other expected campaign and transactional traffic. Require
positive unused headroom. Use separate non-overlapping counts. Stop if usage
is stale, concurrent sends are unbounded or the provider terms differ.

The example commits 280 of 300 sends and holds 20 in reserve. Four planned
sends could cover two reset links, one announcement and one reminder to
one learner. The two queued messages allow up to two additional attempts
each at the default three attempts. Check effective retry settings.
A 50-student announcement counts 50 sends before retries. The DEP-16
fixture can queue 1,200 reminders alone. Never send those through Brevo.

After approval verify the first controlled delivery in provider events and
the inbox. Reconcile counts after every test, including failed, pending and
uncertain outcomes. Stop on disagreement, unexpected mail or budget pressure.
Do not retry uncertain deliveries. Transactional mail can queue beyond the
daily allowance. Reconcile backlog before assuming a new day is clear.
Record only release, UTC window, approved labels, policy results and counts.

## Interrupted notification delivery

If a worker stops after claiming an email, leave the row in `sending`.
The next delivery pass at least 15 minutes after `lastAttemptAt` moves it
to `delivery_unknown` with reason `delivery_state_unknown` and clears the
retry time. A missing acknowledgment leaves provider acceptance uncertain.

Do not reset the row, enqueue a replacement or resend automatically. Have
an authorized operator reconcile the attempt time and intended recipient
with provider events in the approved environment. If the evidence is
inconclusive, leave it unresolved for manual review. Record only counts
and the outcome in the rehearsal report. Keep addresses and event data private.
