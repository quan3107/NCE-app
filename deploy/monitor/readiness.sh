#!/bin/bash
# deploy/monitor/readiness.sh maps even a killed probe to a fixed alert label.
set +x
set -eu
status=0
probe="$(dirname -- "${BASH_SOURCE[0]}")/readiness.mjs"
output=$(timeout --kill-after=2s 10s node "$probe" 2>&1) || status=$?
case "$status:$output" in
  '0:NCE ready') echo 'NCE ready'; exit 0 ;;
  124:*|137:*) label=timeout ;;
  '1:NCE readiness alert '*)
    label=${output#NCE readiness alert }
    case "$label" in
      access|cache|configuration|stale|timeout|transport-or-body|unexpected|unready) ;;
      *) label=probe-failed ;;
    esac ;;
  *) label=probe-failed ;;
esac
printf 'NCE readiness alert %s\n' "$label" >&2
exit 1
