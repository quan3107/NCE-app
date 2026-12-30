/**
 * deploy/pages/verify-failure.mjs runs a disposable local release drill.
 * Only the verified baseline is bound to loopback. No provider is contacted.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = fileURLToPath(new URL('../../frontend/', import.meta.url));
const approved = 'https://api.example.test/api/v1';

function build(output, api) {
  const result = spawnSync(process.execPath, [
    'node_modules/vite/bin/vite.js', 'build', '--outDir', output,
  ], {
    cwd: frontend,
    env: {
      PATH: process.env.PATH,
      NCE_APPROVED_API_BASE_URL: approved,
      VITE_API_BASE_URL: api,
    },
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.ifError(result.error);
  return result;
}

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fingerprint(directory) {
  const files = readdirSync(directory, { recursive: true }).sort();
  const entries = [];
  for (const file of files) {
    const path = join(directory, file);
    if (statSync(path).isFile()) entries.push([file, digest(readFileSync(path))]);
  }
  return digest(JSON.stringify(entries));
}

async function rehearse(root) {
  const baseline = join(root, 'baseline');
  const candidate = join(root, 'candidate');
  assert.equal(build(baseline, approved).status, 0, 'Baseline build failed');
  const html = readFileSync(join(baseline, 'index.html'), 'utf8');
  const entry = html.match(/<script [^>]*src="(\/assets\/[\w.-]+\.js)"/)?.[1];
  assert.ok(entry, 'Missing application script');
  const script = readFileSync(join(baseline, entry));
  assert.ok(script.includes(approved), 'Incorrect baseline API');
  const original = fingerprint(baseline);

  // Read from the serving directory on every request to detect replacement.
  const server = createServer((request, response) => {
    if (request.url !== '/' && request.url !== entry) {
      response.writeHead(404).end();
      return;
    }
    const file = request.url === '/' ? 'index.html' : entry;
    response.writeHead(200, { 'Cache-Control': 'no-store' });
    response.end(readFileSync(join(baseline, file)));
  });
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    async function verify() {
      for (const [path, bytes] of [['/', html], [entry, script]]) {
        const response = await fetch(origin + path, {
          cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000),
        });
        assert.equal(response.status, 200);
        assert.equal(digest(Buffer.from(await response.arrayBuffer())), digest(bytes));
      }
      assert.equal(fingerprint(baseline), original);
    }

    await verify();
    const failed = build(candidate, 'https://wrong.example.test/api/v1');
    assert.equal(failed.status, 1, 'Expected the candidate to fail');
    assert.match(failed.stderr, /independently approved HTTPS API/);
    assert.equal(existsSync(candidate), false, 'Rejected build created output');
    await verify();
    console.log('PASS: rejected mismatched API, unchanged baseline and HTTP 200 for index and script', original);
  } finally {
    server.close();
  }
}

const root = mkdtempSync(join(tmpdir(), 'nce-pages-'));
try {
  await rehearse(root);
} finally {
  rmSync(root, { recursive: true, force: true });
}
