<!-- deploy/database/owner.md keeps privileged tooling separate from the API. -->

# Build the one-off owner image

Use the clean release checkout on the deployment architecture. Keep secrets
outside the checkout. From the repository root in the [private rehearsal](../README.md)
shell, use the verified local builder and record both revision and image ID.

```bash
revision=$(git rev-parse HEAD)
test -z "$(git status --porcelain)"
rehearsal_docker buildx build --builder default --load \
  -f backend/owner.Dockerfile -t "nce-owner:$revision" backend
owner_image=$(rehearsal_docker image inspect "nce-owner:$revision" --format '{{.Id}}')
rehearsal_docker run --pull=never --rm --network none "$owner_image" node --version
```

Expect Node 24. The separate build context allowlist includes the locked CLI
tools, migrations and reference sources. Prisma generates its client during the
build. Test defaults load only in test mode. No developer files, demo seed
sources, database credentials or Git checkout are required in the image.
Run the trusted Git history comparison on the release checkout.

Use a fresh container per command, with `--rm`, a read-only root filesystem
and disposable writable `/tmp`. The image runs as `node` and starts no service.
Use only the documented npm scripts for owner operations. They invoke
`scripts/runOwnerJob.ts`. Never pass a URL on the command line or add owner
settings to the API. Supply a private `DIRECT_URL` only to the one-off job.
Run `verify:ielts-config` separately with only the runtime `DATABASE_URL`.

The isolated Compose rehearsal uses loopback inside PostgreSQL's network
namespace. **Every non-loopback target**, including `postgres`, requires
authenticated TLS. Provide a server certificate matching the requested name,
mount its trusted CA read-only and set `DIRECT_DATABASE_CA_CERT_PATH` to that
file inside the container. Use the direct endpoint without SSL query flags.
The launcher sets strict Prisma TLS and verify-full for node-postgres. Stop
on missing trust, hostname mismatch or connection failure. Never publish a
database port, weaken verification or use a pooler to work around a failure.
