<!-- deploy/release/retention.md defines the private rollback inventory for each attempt. -->
# Keep the previous release

The [host controller](host.md) upgrades an existing stack. Before first use,
commission and verify a working baseline under operator supervision. Keep the
current backend record in /var/lib/nce/release.current in controller format
(revision, API and owner index digests, successful attempt UUID). Record
the verified stable rehearsal [Pages deployment](../pages/README.md) separately
in pages.current (project slug, deployment UUID, full Git revision, SHA-256
of the exact manifest). Use one space between fields, lowercase hex, the
`sha256:` prefix for digests and a single trailing newline. Keep the parent
and all directories private (0700) and regular files 0600, owned by root.

Under the same release lock, block parallel frontend changes. Require the
approved staging adapter to confirm the active project, successful stable
deployment, rollback eligibility, running API label and digest, matching owner
image and backend health. Refuse uncertain state. Keep registry indexes and
both release checkouts available. Verify free disk space and the rehearsal
budget before exporting anything.

For each attempt create a fresh `/var/lib/nce/ATTEMPT/rollback` directory.
Never reuse it. The adapter must durably stage these regular files before
returning success.

- Write `pages` and `backend` from the independently observed active pair.
  Compare with the verified current records. Never infer one revision from
  the other.
- Preserve `frontend.tar` from the known working static build and its separate
  `manifest`. Recompute the full manifest in an isolated directory and compare
  it with the deployment record. Exclude environment files and credentials.
- Export `api.tar` and `owner.tar` with Docker image save from the exact
  digest-pinned references for the host architecture. Check local image IDs
  and revision labels against the approved release. Verify loadability on
  an isolated engine. Retain the upstream indexes for other architectures.

The controller compares both records and the manifest hash, then saves the
archive checksums and identities in an exclusive `previous.json` inside the
attempt directory. Missing evidence blocks preflight. To recheck the retained
bytes before recovery, run `node /opt/nce/release/retain.mjs ATTEMPT`.
This verifies continuity since staging. It cannot independently authenticate
provider metadata or certify that an archive was built from the claimed source.

For a separate Pages publication, hold the same lock and preserve the previous
stable deployment, build and manifest before replacing pages.current. Follow
[Pages failure checks](../pages/failure.md) and keep the previous pair until
the new pair passes verification and the recovery window is explicitly closed.
Exclude rollback artifacts from pruning. Never roll back by a mutable tag.
Leave provider retention, loads and hosted rollback availability open until
an approved rehearsal supplies evidence.
