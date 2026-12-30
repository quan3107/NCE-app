<!-- deploy/artifacts/README.md describes a synthetic leak regression before release. -->

# Check release artifacts

Use a disposable checkout and a clean build environment with Git, Python
3.11+, Docker BuildKit and the project's Node version. Use only synthetic
settings. Keep shell tracing off. From the repository root in Bash, verify
the index matches the revision, then inject a unique private setting into
the disposable inputs. Never overwrite existing files.

```bash
set -euo pipefail
umask 077
set -C
test -z "$(git status --porcelain)"
test ! -e backend/.env && test ! -e frontend/.env.local || exit 1
test ! -e backend/keys || exit 1
evidence=$(mktemp -d)
marker="nce-check-$(openssl rand -hex 16)"
mkdir backend/keys
printf 'BREVO_API_KEY=%s\n' "$marker" > backend/.env
printf '%s\n' "$marker" > backend/keys/check.pem
printf 'BREVO_API_KEY=%s\n' "$marker" > frontend/.env.local
npm --prefix frontend ci --ignore-scripts --no-audit --no-fund
docker build -t nce-backend:local-canary backend > "$evidence/build.log" 2>&1
docker image save nce-backend:local-canary -o "$evidence/image.tar"
NCE_APPROVED_API_BASE_URL=https://api.example.test/api/v1 \
VITE_API_BASE_URL=https://api.example.test/api/v1 \
  npm --prefix frontend run build >> "$evidence/build.log" 2>&1
python3 -B deploy/artifacts/test_check.py
```

In the same shell, capture complete rehearsal deployment and startup output
separately in `$evidence/deployment.log`. Inject the same marker in a
synthetic private setting for that offline rehearsal. Keep the gate blocked
if that capture is unavailable. For a local regression only, capture an
expected network-isolated startup rejection instead. Omit this block when
using a complete deployment log. A negative startup test cannot qualify
a hosted release.

```bash
if docker run --rm --network none --env-file backend/.env nce-backend:local-canary \
  > "$evidence/deployment.log" 2>&1; then exit 1; fi
grep -q 'Invalid environment configuration' "$evidence/deployment.log"
```

Then run the full check from the repository root.

```bash
NCE_CANARY="$marker" python3 -B deploy/artifacts/check.py \
  "$evidence/image.tar" frontend/build "$evidence/build.log" "$evidence/deployment.log"
```

Check that the selected public API base appears in the bundle. Never run
the fixture against a live provider. Dispose of the checkout and evidence
after recording only revision, surfaces checked and pass or fail.

Block acceptance on a failed command, absent evidence or marker match.
The tests independently contaminate all four surfaces. The checker reads
the Git index, one saved image including configuration and lower layers,
the built frontend and separate nonempty logs. Use raw or gzip Docker
layers. The scanner checks uncompressed tar bytes including headers and
matches each layer to the image configuration's digest. Local entry scripts,
stylesheets, icons and preload links in `index.html` must exist and be nonempty.

This is an exact marker check on trusted local build output. It does not
authenticate artifacts, reconstruct the dynamic import graph, prove log
completeness, detect unrelated or transformed secrets, inspect Git history
or replace repository secret scanning. Review the deployment inputs and log
redaction separately.
