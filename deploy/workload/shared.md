<!-- DEP-16 bounded shared-IP rehearsal for a disposable fixture only. -->
# Verify one shared address

Follow [the private preflight](sessions.md) with a **fresh** installation,
one API process, default auth limits and `before shared`. Use a dedicated,
approved synthetic address and window with no other clients. Verify the
edge and API see that address. Never run from a network serving real users.
Do not run alongside paced traffic on this process. Set
`X07_SHARED` to `isolated-synthetic-address` only after these checks.

Start the normal runner once. Budget 18 minutes. It sends one concurrent
wave of 50 refreshes. Require 30 successes and 20 application 429s. Wait
61 seconds before reusing the original cookies for all 20. Then one wrong
password for each of five synthetic users must block a valid sixth login.
The API provides retry seconds in JSON error details. Check the throttle
code, posted delay and actual elapsed time. During the wait, renew all
sessions once at normal spacing using the independent refresh route. Wait
at least 901 seconds from the lockout response before the single valid
login retry. Require final identity, grade isolation, matching receipts
and host verification.

Retain private `refresh.json`, `lock.json` and `shared.json` for diagnosis.
Publish only aggregate counts and waits. On any discrepancy stop and
withhold acceptance. Never shorten waits, disable throttling, rotate
addresses, override headers or restart the server to clear counters.
Compare with [the earlier clock-controlled checks](../auth/shared-ip.md).
External forwarding and edge behavior still need a hosted rehearsal.
