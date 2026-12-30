/**
 * tests/modules/files/files.lifecycle.test.ts checks the proposed R2 rule
 * against actual signed upload intents and the adapter's accepted key.
 */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { signFileUpload } from '../../../src/modules/files/files.service.js'
import { finalObjectKey } from '../../../src/modules/files/r2-storage.js'
import { readUploadToken } from '../../../src/modules/files/upload-intent.js'

vi.mock('../../../src/prisma/client.js', () => ({ prisma: {} }))
vi.mock('../../../src/config/r2.js', () => ({
  getR2Settings: () => ({
    bucket: 'rehearsal-test',
    endpoint: 'https://storage.invalid',
    accessKeyId: 'synthetic',
    secretAccessKey: 'synthetic-only',
  }),
}))
vi.mock('../../../src/modules/file-upload-config/file-upload-config.service.js', () => ({
  getRoleFileUploadConfig: async () => ({
    limits: { max_file_size: 1024 },
    allowedMimeTypes: new Set(['audio/wav']),
    allowedExtensions: new Set(['.wav']),
  }),
}))

it('selects staging after the intent and PUT windows without selecting accepted files', async () => {
  const rule = JSON.parse(
    readFileSync(
      new URL('../../../../deploy/storage/pending-rule.json', import.meta.url),
      'utf8',
    ),
  )
  // Reject a broader filter, any additional action or a shorter lifetime.
  expect(rule).toStrictEqual({
    ID: 'expire-abandoned-pending-objects',
    Status: 'Enabled',
    Filter: { Prefix: 'pending/' },
    Expiration: { Days: 2 },
  })
  const owner = randomUUID()
  const start = Date.now()
  const signed = await signFileUpload(
    {
      fileName: 'pending.wav',
      mime: 'audio/wav',
      size: 24,
      checksum: 'a'.repeat(64),
    },
    owner,
    'student',
  )
  const intent = readUploadToken(signed.uploadToken, owner)
  const putSeconds = Number(new URL(signed.uploadUrl).searchParams.get('X-Amz-Expires'))
  const expiryMs = rule.Expiration.Days * 86_400_000
  expect(putSeconds).toBe(900)
  expect(intent.expiresAt).toBe(Date.parse(signed.expiresAt))
  expect(expiryMs).toBeGreaterThan(intent.expiresAt - start)
  expect(expiryMs).toBeGreaterThan(putSeconds * 1000)

  const accepted = finalObjectKey(intent)
  expect(accepted).toBe('uploads/' + owner + '/' + intent.id + '/pending.wav')
  const keys = [
    intent.objectKey,
    accepted,
    'pending-backup/file',
    'pending',
    'Pending/sample',
    'uploads/pending/file',
    'release-checks/sample',
    'nce/rehearsal/dialogue.ogg',
  ]
  expect(keys.filter((key) => key.startsWith(rule.Filter.Prefix))).toEqual([
    intent.objectKey,
  ])
})
