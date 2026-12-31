#!/bin/bash
# deploy/monitor/notification-age.test.sh checks the live predicate on synthetic rows.
# Use the disposable PostgreSQL 17 rehearsal only. No delivery or writes.
set -euo pipefail
[[ ${db_id:?} =~ ^[0-9a-f]{64}$ && ${cluster:?} =~ ^[1-9][0-9]{15,19}$ ]]
cd "$(dirname "$0")"
test "$(grep -Fc 'FROM public.notifications' jobs.sql)" = 1
check_age() {
  local created=$1 eligible=$2 modified=$3 expected=$4
  # Pin now() for the whole query. A read changes updatedAt but not eligibility.
  local fixture="(SELECT gen_random_uuid() AS id, 'queued'::text AS status,
    now()-interval '$created' AS \"createdAt\", now()-interval '$modified' AS \"updatedAt\",
    now()-interval '$modified' AS read_at, ($eligible)::timestamptz AS next_attempt_at,
    NULL::timestamptz AS last_attempt_at, NULL::timestamptz AS dead_lettered_at,
    0 AS attempt_count, NULL::timestamptz AS \"deletedAt\") AS fixture"
  local result
  result=$(sed "s|FROM public.notifications|FROM ${fixture//$'\n'/ }|" jobs.sql |
    timeout 15s docker --context default exec -i "$db_id" psql -XqAt -U postgres \
      -d nce -v ON_ERROR_STOP=1 -v cluster="$cluster" -f -) || return 1
  jq -e --argjson expected "$expected" \
    '(.faults | has("notification-stalled")) == $expected' <<< "$result" >/dev/null
}
check_age '299 seconds' NULL '0 seconds' false
check_age '300 seconds' NULL '1 second' true
check_age '10 minutes' NULL '0 seconds' true
check_age '1 day' 'now()' '0 seconds' false
check_age '1 day' "now()-interval '299 seconds'" '0 seconds' false
check_age '1 day' "now()-interval '300 seconds'" '0 seconds' true
echo 'Notification age checks passed'
