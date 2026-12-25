/**
 * scripts/deployment/probeBucket.ts — verify one approved private R2 target.
 * Use a reserved, single-writer prefix so cleanup cannot touch application uploads.
 */
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { getR2Settings } from '../../src/config/r2.js'

async function probe(target: string[]) {
  const settings = getR2Settings()
  if (
    target.length !== 3 ||
    target[0] !== settings.accountId ||
    target[1] !== settings.jurisdiction ||
    target[2] !== settings.bucket
  )
    return false

  const client = new S3Client({
    region: 'auto',
    endpoint: settings.endpoint,
    credentials: {
      accessKeyId: settings.accessKeyId,
      secretAccessKey: settings.secretAccessKey,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    // Do not retry a potentially committed create with an uncertain result.
    maxAttempts: 1,
  })
  const object = { Bucket: settings.bucket, Key: `release-checks/${randomUUID()}` }
  const payload = Buffer.from(randomUUID())
  const options = () => ({ abortSignal: AbortSignal.timeout(15000) })
  try {
    const put = await client.send(
      new PutObjectCommand({
        ...object,
        Body: payload,
        IfNoneMatch: '*',
        ContentType: 'application/octet-stream',
      }),
      options(),
    )
    // A collision or ambiguous PUT must never trigger an unconditional delete.
    if (put.$metadata.httpStatusCode !== 200) return false

    let matches = false
    try {
      const read = await client.send(
        new GetObjectCommand({
          ...object,
          IfMatch: put.ETag,
          Range: `bytes=0-${payload.length}`,
        }),
        options(),
      )
      const data = await read.Body?.transformToByteArray()
      matches = Boolean(
        put.ETag && read.ETag === put.ETag && data && payload.equals(data),
      )
    } finally {
      const deleted = await client.send(new DeleteObjectCommand(object), options())
      if (deleted.$metadata.httpStatusCode !== 204)
        throw new Error('Cleanup not confirmed')
    }

    try {
      await client.send(new HeadObjectCommand(object), options())
      return false
    } catch (error) {
      const result = error as { name?: string; $metadata?: { httpStatusCode?: number } }
      return (
        matches && result.name === 'NotFound' && result.$metadata?.httpStatusCode === 404
      )
    }
  } finally {
    client.destroy()
  }
}

export async function verifyBucket(target: string[]) {
  try {
    if (await probe(target)) return
  } catch {
    // Do not expose provider errors, credentials, endpoints or object content.
  }
  throw new Error(
    'R2 verification failed. Check the reserved prefix for incomplete cleanup.',
  )
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  verifyBucket(process.argv.slice(2)).then(
    () => console.log('R2 write, read and cleanup verified'),
    () => {
      console.error(
        'R2 verification failed. Check the reserved prefix for incomplete cleanup.',
      )
      process.exitCode = 1
    },
  )
}
