// deploy/release/images.test.mjs exercises publication without a registry or credentials.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { publish } from './images.mjs'

const rev = 'a'.repeat(40)
const digest = 'sha256:' + 'b'.repeat(64)
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'image-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const env = {
    GITHUB_REPOSITORY: 'quan3107/NCE-app',
    REVISION: rev,
    GITHUB_SHA: rev,
    GITHUB_OUTPUT: join(dir, 'result'),
  }
  const calls = []
  function run(bin, args) {
    if (bin === 'git') {
      if (args[0] === 'rev-parse') return rev
      assert.deepEqual(args, [
        '-c',
        'tar.umask=0022',
        'archive',
        '--format=tar',
        rev,
        'backend',
      ])
      return 'archive'
    }
    if (bin === 'tar') {
      assert.deepEqual(args.slice(0, 4), ['--no-same-owner', '-xpf', '-', '-C'])
      return
    }
    assert.equal(bin, 'docker')
    calls.push(args)
    if (args[1] === 'build') {
      writeFileSync(
        args[args.indexOf('--metadata-file') + 1],
        JSON.stringify({ 'containerimage.digest': digest }),
      )
    } else
      return JSON.stringify({
        manifests: ['amd64', 'arm64', 'unknown'].map((architecture) => ({
          platform: { architecture, os: 'linux' },
          digest,
        })),
      })
  }
  return { env, calls, run }
}
test('publish both images and pass only the verified digests', (t) => {
  const { env, calls, run } = fixture(t)
  publish(env, run)
  assert.equal(calls.length, 4)
  for (const [i, name] of [
    [0, 'api'],
    [2, 'owner'],
  ]) {
    const uri = 'ghcr.io/quan3107/nce-app-' + name
    assert.ok(calls[i].includes(uri + ':' + rev))
    assert.ok(calls[i].includes('linux/amd64,linux/arm64'))
    assert.ok(calls[i].includes('--push'))
    assert.equal(calls[i + 1].at(-1), uri + '@' + digest)
    assert.equal(existsSync(calls[i].at(-1)), false)
  }
  assert.equal(
    readFileSync(env.GITHUB_OUTPUT, 'utf8'),
    'api_digest=' + digest + '\nowner_digest=' + digest + '\n',
  )
})
test('reject a different checkout before publication', (t) => {
  const { env, calls, run } = fixture(t)
  assert.throws(() =>
    publish({ ...env, REVISION: 'c'.repeat(40), GITHUB_SHA: 'c'.repeat(40) }, run),
  )
  assert.deepEqual(calls, [])
})
test('never forward a partial pair after a failed owner inspection', (t) => {
  for (const result of [
    '{}',
    '{"manifests":[]}',
    JSON.stringify({
      manifests: [{ platform: { os: 'linux', architecture: 'amd64' }, digest }],
    }),
  ]) {
    const { env, calls, run } = fixture(t)
    assert.throws(() =>
      publish(env, (bin, args) => (calls.length === 3 ? result : run(bin, args))),
    )
    assert.equal(existsSync(env.GITHUB_OUTPUT), false)
  }
})
