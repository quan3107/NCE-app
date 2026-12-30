// deploy/rollback/verify-build.test.mjs checks old manifests without trusting their paths.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const script = fileURLToPath(new URL('./verify-build.sh', import.meta.url))
const hash = (data) => createHash('sha256').update(data).digest('hex')

test('pin the saved bytes but accept either sort order for the same inventory', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'rollback-build-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const build = join(root, 'site')
  mkdirSync(build)
  const manifest = join(root, 'saved')
  const entries = ['a.js', 'Z.js', 'index.html'].map((name) => {
    writeFileSync(join(build, name), name)
    return hash(name) + '  ./' + name + '\n'
  })
  const legacy = entries.join('')
  const current = [entries[1], entries[0], entries[2]].join('')
  function verify(content, pinned = content) {
    writeFileSync(manifest, content)
    const result = spawnSync('bash', [script, build, manifest, 'sha256:' + hash(pinned)])
    assert.ifError(result.error)
    assert.equal(result.signal, null)
    return result.status
  }
  assert.equal(verify(legacy), 0)
  assert.equal(verify(current), 0)
  assert.notEqual(verify(legacy, current), 0)
  assert.notEqual(verify(legacy + entries[0]), 0)
  assert.notEqual(verify(legacy.slice(0, -1)), 0)
  rmSync(join(build, 'a.js'))
  assert.notEqual(verify(legacy), 0)
  writeFileSync(join(build, 'a.js'), 'changed')
  assert.notEqual(verify(legacy), 0)
  writeFileSync(join(build, 'a.js'), 'a.js')
  writeFileSync(join(build, 'extra'), 'extra')
  assert.notEqual(verify(legacy), 0)
  rmSync(join(build, 'extra'))
  symlinkSync('a.js', join(build, 'link'))
  assert.notEqual(verify(legacy), 0)
})
