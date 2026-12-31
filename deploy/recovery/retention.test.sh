#!/bin/bash
# deploy/recovery/retention.test.sh prunes only a new throwaway repository.
set -euo pipefail
umask 077
dir=$(mktemp -d /tmp/nce-retention-XXXXXXXX)
trap 'rm -rf -- "$dir"' EXIT
vault() {
  env -i HOME="$dir" PATH="$PATH" restic --no-cache -r "$dir/repository" \
    --password-file "$dir/password" "$@"
}
openssl rand -hex 32 > "$dir/password"
vault init >/dev/null
for n in {1..11}; do
  mkdir "$dir/run-$n"
  # Distinct paths exercise the real capture's changing tmpfs directory.
  openssl rand -out "$dir/run-$n/data" 1048576
  vault backup --host nce-rehearsal --tag database "$dir/run-$n" >/dev/null
done
before=$(du -sb "$dir/repository" | cut -f1)
vault snapshots --json | jq -e 'length==11' >/dev/null
vault snapshots --json | jq -r 'sort_by(.time)[-8:][].id' | sort > "$dir/expected"
# Grouping by paths would silently retain every unique staging directory.
vault forget --host nce-rehearsal --tag database --group-by host --keep-last 8 >/dev/null
vault prune --max-unused 0 >/dev/null
vault check --read-data >/dev/null
vault snapshots --json | jq -e 'length==8' >/dev/null
vault snapshots --json | jq -r '.[].id' | sort | cmp - "$dir/expected"
after=$(du -sb "$dir/repository" | cut -f1)
(( after < before ))
printf '11 to 8 snapshots, %s to %s bytes\n' "$before" "$after"
