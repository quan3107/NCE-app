/**
 * tests/config/r2.test.ts verifies isolated credential inputs and safe
 * failures without constructing a provider client.
 */
import { randomUUID } from 'node:crypto'
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getR2Settings } from '../../src/config/r2.js'

const id = randomUUID()
const secret = randomUUID()
let root: string
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'nce-r2-'))
  vi.stubEnv('R2_ACCOUNT_ID', 'a'.repeat(32))
  vi.stubEnv('R2_BUCKET', 'rehearsal-test')
  vi.stubEnv('R2_JURISDICTION', 'eu')
  vi.stubEnv('R2_ACCESS_KEY_ID', undefined)
  vi.stubEnv('R2_SECRET_ACCESS_KEY', undefined)
  vi.stubEnv('R2_ACCESS_KEY_ID_FILE', join(root, 'id'))
  vi.stubEnv('R2_SECRET_ACCESS_KEY_FILE', join(root, 'secret'))
  writeFileSync(join(root, 'id'), id + '\n', { mode: 0o400 })
  writeFileSync(join(root, 'secret'), secret + '\n', { mode: 0o400 })
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

it('uses only the selected pair and keeps inline-only development compatible', () => {
  expect(getR2Settings()).toMatchObject({
    accessKeyId: id,
    secretAccessKey: secret,
    bucket: 'rehearsal-test',
  })
  vi.stubEnv('R2_ACCESS_KEY_ID_FILE', undefined)
  vi.stubEnv('R2_SECRET_ACCESS_KEY_FILE', undefined)
  vi.stubEnv('R2_ACCESS_KEY_ID', id)
  vi.stubEnv('R2_SECRET_ACCESS_KEY', secret)
  expect(getR2Settings()).toMatchObject({ accessKeyId: id, secretAccessKey: secret })
})

function expectBlocked() {
  expect(getR2Settings).toThrowError(
    expect.objectContaining({
      statusCode: 503,
      message: 'File storage is not configured. Contact the administrator.',
    }),
  )
}

it('rejects mixed and incomplete sources without exposing paths or values', () => {
  vi.stubEnv('R2_ACCESS_KEY_ID', id)
  expectBlocked()
  vi.stubEnv('R2_SECRET_ACCESS_KEY', secret)
  expectBlocked()
  vi.stubEnv('R2_ACCESS_KEY_ID', undefined)
  vi.stubEnv('R2_SECRET_ACCESS_KEY', undefined)
  symlinkSync(join(root, 'secret'), join(root, 'link'))
  for (const path of [
    undefined,
    '',
    'relative',
    root,
    join(root, 'missing'),
    join(root, 'link'),
    join(root, 'id'),
  ]) {
    vi.stubEnv('R2_SECRET_ACCESS_KEY_FILE', path)
    expectBlocked()
  }
})

it('rejects insecure permissions and malformed credential files', () => {
  const file = join(root, 'secret')
  chmodSync(file, 0o644)
  expectBlocked()
  chmodSync(file, 0o600)
  for (const text of ['', 'short', secret + '\nextra', secret.repeat(120)]) {
    writeFileSync(file, text)
    expectBlocked()
  }
})
