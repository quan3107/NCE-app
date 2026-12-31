#!/bin/bash
# deploy/monitor/rotation.test.sh exercises Docker rotation with synthetic output only.
# Use a cached image on the local daemon. No service or existing volume is touched.
set -euo pipefail
umask 077
docker_local() { docker --context default "$@"; }
test "$(docker_local context inspect default -f '{{.Endpoints.docker.Host}}')" = unix:///var/run/docker.sock
dir=$(mktemp -d)
id=
cleanup() {
  if [[ $id =~ ^[0-9a-f]{64}$ ]]; then docker_local rm -fv "$id" >/dev/null; fi
  rm -r -- "$dir"
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP
id=$(docker_local run -d --pull never --network none --read-only --cap-drop ALL \
  --user 65534:65534 --security-opt no-new-privileges \
  --tmpfs /var/lib/postgresql/data:rw,size=1m --tmpfs /tmp:rw,size=1m,mode=1777 \
  --log-driver local --log-opt max-size=10m --log-opt max-file=3 \
  --entrypoint /bin/sh postgres:17 -ec '
    echo first-synthetic-record
    for n in $(seq 1 60); do
      if test -e /tmp/start; then break; fi
      sleep 1
    done
    test -e /tmp/start
    awk "BEGIN {for(i=0;i<36000;i++) printf \"%01024d\\n\",i}"
    echo last-synthetic-record
  ')
[[ $id =~ ^[0-9a-f]{64}$ ]]
for n in {1..20}; do
  docker_local logs "$id" > "$dir/before"
  if grep -Fxq first-synthetic-record "$dir/before"; then break; fi
  sleep 1
done
grep -Fxq first-synthetic-record "$dir/before"
docker_local exec "$id" touch /tmp/start
test "$(timeout 90s docker --context default wait "$id")" = 0
docker_local logs "$id" > "$dir/after"
grep -Fxq last-synthetic-record "$dir/after"
if grep -Fxq first-synthetic-record "$dir/after"; then exit 1; fi
# More than two full segments remain, with only framing overhead near a boundary.
bytes=$(wc -c < "$dir/after")
(( bytes > 16*1024*1024 && bytes <= 31*1024*1024 ))
echo 'Synthetic log rotation passed'
