/**
 * tests/scripts/probeBucket.test.ts — exercise R2 ownership and cleanup offline.
 * Replace the transport before any synthetic credentials are used.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { verifyBucket } from '../../scripts/deployment/probeBucket.js'

const target = ['a'.repeat(32), 'eu', 'synthetic-rehearsal']
const send = vi.fn()
const failure =
  /^R2 verification failed\. Check the reserved prefix for incomplete cleanup\.$/

beforeEach(() => {
  vi.stubEnv('R2_ACCOUNT_ID', target[0])
  vi.stubEnv('R2_JURISDICTION', target[1])
  vi.stubEnv('R2_BUCKET', target[2])
  vi.stubEnv('R2_ACCESS_KEY_ID', 'synthetic-id')
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'x'.repeat(32))
  send.mockReset().mockRejectedValue(new Error('synthetic provider details'))
  vi.spyOn(S3Client.prototype, 'send').mockImplementation(send)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

const put = { $metadata: { httpStatusCode: 200 }, ETag: 'etag' }
const removed = { $metadata: { httpStatusCode: 204 } }
const absent = { name: 'NotFound', $metadata: { httpStatusCode: 404 } }
function success() {
  send
    .mockResolvedValueOnce(put)
    .mockImplementationOnce(async () => ({
      ETag: 'etag',
      Body: { transformToByteArray: async () => send.mock.calls.at(-2)![0].input.Body },
    }))
    .mockResolvedValueOnce(removed)
}

it('verifies two unique creates, exact bytes and cleanup on the same key', async () => {
  for (let i = 0; i < 2; i++) {
    success()
    send.mockRejectedValueOnce(absent)
    await verifyBucket(target)
    const commands = send.mock.calls.slice(i * 4).map(([command]) => command)
    expect(commands.map((command) => command.constructor)).toEqual([
      PutObjectCommand,
      GetObjectCommand,
      DeleteObjectCommand,
      HeadObjectCommand,
    ])
    const { Key, IfNoneMatch } = commands[0].input
    expect(Key).toMatch(/^release-checks\/[a-f0-9-]{36}$/)
    expect(IfNoneMatch).toBe('*')
    for (const command of commands) {
      expect(command.input).toMatchObject({ Key, Bucket: target[2] })
    }
  }
  expect(send.mock.calls[0][0].input.Key).not.toBe(send.mock.calls[4][0].input.Key)
})

it('rejects missing or mismatched targets before sending', async () => {
  for (const invalid of [
    [],
    ...target.map((_, i) => target.map((value, j) => (i === j ? 'other' : value))),
  ]) {
    await expect(verifyBucket(invalid)).rejects.toThrow(failure)
  }
  expect(send).not.toHaveBeenCalled()
})

it('never deletes after an unconfirmed create', async () => {
  await expect(verifyBucket(target)).rejects.toThrow(failure)
  expect(send).toHaveBeenCalledTimes(1)
})

it.each(['read error', 'wrong content', 'missing body', 'delete failed'])(
  'attempts cleanup and blocks release on %s',
  async (issue) => {
    send.mockResolvedValueOnce(put)
    if (issue === 'read error') send.mockRejectedValueOnce(new Error('private details'))
    else
      send.mockResolvedValueOnce(
        issue === 'missing body'
          ? {}
          : {
              ETag: 'etag',
              Body: {
                transformToByteArray: async () =>
                  issue === 'delete failed'
                    ? send.mock.calls[0][0].input.Body
                    : Buffer.from('wrong'),
              },
            },
      )
    if (issue !== 'delete failed')
      send.mockResolvedValueOnce(removed).mockRejectedValueOnce(absent)
    await expect(verifyBucket(target)).rejects.toThrow(failure)
    expect(send.mock.calls[2][0]).toBeInstanceOf(DeleteObjectCommand)
  },
)

it('does not accept an existing object or an ambiguous HEAD error', async () => {
  success()
  send.mockResolvedValueOnce({})
  await expect(verifyBucket(target)).rejects.toThrow(failure)
  send.mockClear()
  success()
  await expect(verifyBucket(target)).rejects.toThrow(failure)
})
