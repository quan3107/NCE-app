/**
 * deploy/storage/continuity.test.mjs makes disposable fixture snapshots
 * and checks that a changed identity or a single lost byte blocks the drill.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

test('requires an API-only replacement with all private references and bytes intact', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nce-continuity-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const before = join(root, 'before')
  const after = join(root, 'after')
  mkdirSync(before)
  const bucket = 'synthetic-rehearsal'
  const files = {}
  const ownerId = randomUUID()
  for (const slot of ['attachment', 'listening', 'part1', 'part2', 'part3']) {
    const id = randomUUID()
    const bytes = Buffer.from(slot)
    files[slot] = {
      id,
      ownerId,
      referenceId: id,
      bucket,
      objectKey: 'uploads/' + ownerId + '/' + id + '/sample.wav',
      mime: 'audio/wav',
      size: bytes.length,
      checksum: createHash('sha256').update(bytes).digest('hex'),
    }
    writeFileSync(join(before, slot + '.bin'), bytes)
  }
  for (const asset of ['dialogue', 'dictation']) {
    const path = new URL(
      '../../backend/src/prisma/seeds/assets/' + asset + '.ogg.base64',
      import.meta.url,
    )
    const bytes = Buffer.from(readFileSync(path, 'utf8').replace(/^#.*$/gm, ''), 'base64')
    for (const source of ['mounted', 'played'])
      writeFileSync(join(before, asset + '-' + source + '.ogg'), bytes)
  }
  const original = { api: 'a'.repeat(64), postgres: 'b'.repeat(64), files }
  writeFileSync(join(before, 'snapshot.json'), JSON.stringify(original))
  cpSync(before, after, { recursive: true })
  const next = { ...original, api: 'c'.repeat(64) }
  const write = (data) =>
    writeFileSync(join(after, 'snapshot.json'), JSON.stringify(data))
  const args = [
    fileURLToPath(new URL('./continuity.mjs', import.meta.url)),
    bucket,
    before,
    after,
  ]
  function reject() {
    const result = spawnSync(process.execPath, args, { encoding: 'utf8' })
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.equal(
      result.stderr,
      'Storage continuity check failed. Inspect the private snapshots.\n',
    )
  }
  reject()
  write(next)
  assert.match(
    execFileSync(process.execPath, args, { encoding: 'utf8' }),
    /Verified new API/,
  )
  write({ ...next, postgres: 'd'.repeat(64) })
  reject()
  for (const change of [
    { referenceId: randomUUID() },
    { objectKey: 'pending/test' },
    { bucket: 'other' },
    { mime: 'audio/ogg' },
    { checksum: '0'.repeat(64) },
  ]) {
    write({ ...next, files: { ...files, part2: { ...files.part2, ...change } } })
    reject()
  }
  write(next)
  for (const name of [
    'attachment.bin',
    'listening.bin',
    'dialogue-mounted.ogg',
    'dictation-played.ogg',
  ]) {
    const path = join(after, name)
    renameSync(path, path + '.backup')
    reject()
    renameSync(path + '.backup', path)
  }
  writeFileSync(join(after, 'part3.bin'), 'part2')
  reject()
})
