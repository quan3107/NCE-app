<!-- deploy/monitor/maintenance.md covers Ubuntu host patching and private service logs. -->
# Maintain the rehearsal host

## Automatic Ubuntu security updates

These are operator checks for an approved Ubuntu server. Do not run
them on the workstation. Follow the release-specific [Ubuntu unattended
upgrades guide](https://ubuntu.com/server/docs/how-to/software/automatic-updates/).
After host and maintenance approval, confirm the Ubuntu release is
supported and the package sources and signing keys are trusted.

1. Inspect `dpkg-query -W unattended-upgrades`, `apt-config dump` and
   `systemctl list-timers apt-daily.timer apt-daily-upgrade.timer`
   privately. Do not export configuration, repository URLs or credentials.
   If absent, plan installation of `unattended-upgrades` from Ubuntu.
   With change approval enable daily package list refresh and unattended
   upgrades in the host's managed apt configuration. Verify both periodic
   intervals are 1, both timers have a next run and the effective allowed
   origins include the correct release security pocket. Review any other
   origins and exclusions explicitly.
2. Require `Unattended-Upgrade::Automatic-Reboot` false. Check other
   reboot automation, restart policies and maintenance windows. Automatic
   package installation can restart services. Verify a current recovery
   point and rehearse outside class time. On the approved test host run
   `sudo unattended-upgrade --dry-run --debug` privately. Review eligible
   packages, held updates and the last successful daily service run.
3. Monitor service failures immediately and overdue runs daily using
   an independent operator alert. Check the apt journals, pending security
   fixes, `/var/run/reboot-required` and the unattended-upgrades logs.
   On failure investigate package locks, clock, mirrors, free space and
   trust errors. Never bypass signatures. Obtain explicit approval for
   each named host reboot and follow the [restart checks](../README.md).
   Verify readiness, schedules and backup freshness after maintenance.
4. Track third-party Docker packages separately. Rebuild and test pinned
   application, PostgreSQL and connector images through the approved
   release process. Host updates alone cannot patch container contents.

## Local verification

Use Node 24, locked backend dependencies with the generated client and
a cached trusted PostgreSQL 17 image. From the release root run

```bash
set -euo pipefail
node deploy/tunnel/check.mjs
node --test deploy/release/compose.test.mjs
(cd backend && NODE_ENV=test node_modules/.bin/vitest run tests/config/logger.test.ts)
bash deploy/monitor/rotation.test.sh
```

The synthetic Compose checks cover both worker modes and keep connector
logging disabled. The [Docker local driver](https://docs.docker.com/engine/logging/drivers/local/)
rotates API and PostgreSQL output at 10m with at most three segments
per container. The isolated drill writes about 35 MiB of generated lines
through the same settings, verifies an initially readable marker ages
out and checks recent output survives. Allow space for rotation, temporary
readback and old containers. These limits are per container, not a disk
quota. Never inspect or edit driver files directly.

The Pino test checks final records for a synthetic marker in headers,
cookies, paths, tokens, OAuth parameters, malformed bodies and nested
errors. It also requires useful safe labels to survive. It covers the
application logger only. Rotation does not sanitize stdout or stderr.

## Hosted verification still required

- Before adoption inventory current logs and protect required evidence.
  Existing containers retain their driver. Plan recreation separately
  under release approval. For PostgreSQL verify a restorable backup,
  exact persistent volume and planned outage first. Never remove volumes.
  The normal API release does not recreate PostgreSQL. Inspect only
  `docker inspect -f '{{json .HostConfig.LogConfig}}' "$id"` for each
  verified full container ID. Check both limits and connector suppression.
- On an isolated disposable host repeat the synthetic rotation drill.
  Check actual retention and disk growth for all service instances,
  journald, apt, release and backup files separately. Verify host rotation
  schedules and retention, including old files. Restrict access and alert
  independently on failures and low space. Never flood a live service.
- Before using real data, repeat the [edge marker checks](../edge/README.md#verify-cache-isolation-and-logs)
  through all enabled sinks. Inspect application, PostgreSQL, migration,
  healthcheck, proxy, host, provider, rotated and exported records privately.
  Test failed SQL and malformed requests with disposable markers. Database
  error logs can contain SQL and values. Keep statement and parameter
  logging disabled, review error detail and suppress sensitive sinks
  before any real credentials. Block acceptance on exposure or unavailable
  evidence. Isolate affected logs and follow incident and rotation procedures.
  Retain only UTC time, release, service, check and pass/fail labels.
