// deploy/release/retain.test.mjs checks retention without registry, Pages or host credentials.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  unlinkSync,
  symlinkSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { retain, verify } from './retain.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'retention-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const id = randomUUID()
  const previous = randomUUID()
  const archive = id + '/rollback/'
  mkdirSync(join(dir, archive), { recursive: true, mode: 0o700 })
  const put = (path, data) => writeFileSync(join(dir, path), data, { mode: 0o600 })
  const revision = 'a'.repeat(40)
  const backend =
    [revision, 'sha256:' + '1'.repeat(64), 'sha256:' + '2'.repeat(64), previous].join(
      ' ',
    ) + '\n'
  const pages =
    [
      'app-rehearsal',
      randomUUID(),
      'b'.repeat(40),
      'sha256:' + createHash('sha256').update('bundle').digest('hex'),
    ].join(' ') + '\n'
  put('release.pending', backend.replace(previous, id))
  put('release.current', backend)
  put('pages.current', pages)
  put(archive + 'backend', backend)
  put(archive + 'pages', pages)
  put(archive + 'manifest', 'bundle')
  for (const name of ['frontend', 'api', 'owner']) put(archive + name + '.tar', name)
  return { dir, id, put, archive, previous, backend, pages }
}
test('pin independent releases and verify after the current pointers change', (t) => {
  const { dir, id, put, previous } = fixture(t)
  retain(id, dir)
  assert.throws(() => retain(id, dir), { code: 'EEXIST' })
  put('release.current', 'new')
  put('pages.current', 'new')
  const pair = verify(id, dir)
  assert.equal(pair.previous.attempt, previous)
  assert.equal(pair.frontend.revision, 'b'.repeat(40))
})
test('block stale identities, missing files and mismatched manifests', (t) => {
  for (const mismatch of ['pages', 'backend', 'manifest', 'absent', 'link', 'pending']) {
    const { dir, id, put, archive, previous, backend, pages } = fixture(t)
    if (mismatch === 'pages') put('pages.current', pages.replace('app-', 'wrong-'))
    if (mismatch === 'backend')
      put('release.current', backend.replace(previous, randomUUID()))
    if (mismatch === 'manifest') put(archive + 'manifest', 'stale')
    if (mismatch === 'pending') put('release.pending', backend)
    if (mismatch === 'absent' || mismatch === 'link') {
      const path = join(dir, archive, 'api.tar')
      unlinkSync(path)
      if (mismatch === 'link') symlinkSync('frontend.tar', path)
    }
    assert.throws(() => retain(id, dir))
    assert.ok(!existsSync(join(dir, id, 'previous.json')))
  }
})
test('reject damaged archives, invalid identifiers and traversal', (t) => {
  const { dir, id, put, archive } = fixture(t)
  retain(id, dir)
  put(archive + 'owner.tar', 'changed')
  assert.throws(() => verify(id, dir))
  assert.throws(() => verify('../' + id, dir))
  assert.throws(() => retain('invalid', dir))
})
