/**
 * frontend/tests/buildTarget.test.ts — exercise real Vite configuration on
 * a tiny disposable entry point without loading developer settings.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { after, test } from 'node:test';

const directory = mkdtempSync(join(tmpdir(), 'nce-build-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const api = 'https://api.example.test/api/v1';
const marker = randomUUID();
const approved = { NCE_APPROVED_API_BASE_URL: api, VITE_API_BASE_URL: api };
writeFileSync(join(directory, 'index.html'), '<p>%VITE_API_BASE_URL%</p>');
writeFileSync(join(directory, '.env.production'), `VITE_API_BASE_URL=${api}\n`);

function build(env: NodeJS.ProcessEnv, args: string[] = []) {
  const result = spawnSync(process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), 'build', directory,
    '--config', resolve('vite.config.ts'), ...args,
  ], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, ...env },
    timeout: 30000,
  });
  assert.ifError(result.error);
  assert.ok(!(result.stdout + result.stderr).includes(marker));
  return result;
}

test('rejects missing, mismatched and malformed inputs before emitting assets', () => {
  for (const input of [
    { NCE_APPROVED_API_BASE_URL: api },
    { VITE_API_BASE_URL: api },
    { ...approved, VITE_API_BASE_URL: 'https://other.example.test/api/v1' },
    { ...approved, VITE_EXTRA: marker },
    ...[
      'http://api.example.test/api/v1', 'https://127.0.0.1/api/v1',
      'https://api.example.test/api', api + '/', api + '?key=' + marker,
      api + '#fragment', api.replace('api.', 'user@api.'),
      api.replace('api.', 'bad-.'),
    ].map(value => ({ VITE_API_BASE_URL: value, NCE_APPROVED_API_BASE_URL: value })),
  ]) {
    const result = build(input);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /approved/);
    assert.equal(existsSync(join(directory, 'build')), false);
  }
});

test('isolates the loopback benchmark and ignores private build inputs', () => {
  const local = { VITE_API_BASE_URL: 'http://127.0.0.1:4008/api/v1' };
  assert.equal(build(local, ['--mode', 'x07']).status, 1);
  const args = ['--mode', 'x07', '--outDir', '.cache/x07'];
  assert.equal(build(approved, args).status, 1);
  assert.equal(build(local, args).status, 0);
  assert.equal(existsSync(join(directory, 'build')), false);
  assert.equal(build({ ...approved, BREVO_API_KEY: marker }).status, 0);
  const html = readFileSync(join(directory, 'build/index.html'), 'utf8');
  assert.ok(html.includes(api));
  assert.ok(!html.includes(marker));
});
