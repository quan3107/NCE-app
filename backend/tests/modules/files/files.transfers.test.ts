/**
 * tests/modules/files/files.transfers.test.ts covers STU-05/06 using the
 * actual router, presigner and promotion logic with isolated storage and rows.
 */
import { createHash, randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import express from 'express'
import request from 'supertest'
import { afterEach, expect, it, vi } from 'vitest'
import { errorHandler } from '../../../src/middleware/errorHandler.js'
import { fileRouter } from '../../../src/modules/files/files.routes.js'

const db = vi.hoisted(() => ({
  file: { findFirst: vi.fn(), create: vi.fn() },
  assignment: { findMany: vi.fn() },
  submission: { findMany: vi.fn() },
}))
vi.mock('../../../src/prisma/client.js', () => ({ prisma: db }))
vi.mock('../../../src/modules/file-upload-config/file-upload-config.service.js', () => ({
  getRoleFileUploadConfig: async () => ({
    limits: { max_file_size: 1024 },
    allowedMimeTypes: new Set(['audio/wav']),
    allowedExtensions: new Set(['.wav']),
  }),
}))
vi.mock('../../../src/config/r2.js', () => ({
  getR2Settings: () => ({
    bucket: 'rehearsal-test',
    endpoint: 'https://storage.invalid',
    accessKeyId: 'fixture',
    secretAccessKey: 'synthetic-only',
  }),
}))

const app = express()
app.use(express.json(), fileRouter, errorHandler)
const owner = { 'x-user-id': randomUUID(), 'x-user-role': 'student' }
const peer = { 'x-user-id': randomUUID(), 'x-user-role': 'student' }
const teacher = { 'x-user-id': randomUUID(), 'x-user-role': 'teacher' }
const bytes = Buffer.from('synthetic storage bytes')
const metadata = {
  mime: 'audio/wav',
  size: bytes.length,
  checksum: createHash('sha256').update(bytes).digest('hex'),
}
const input = { ...metadata, fileName: 'sample.wav' }

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

it('binds staging to the owner and authorizes each private read independently', async () => {
  const objects = new Map<string, Buffer>()
  const send = vi
    .spyOn(S3Client.prototype, 'send')
    .mockImplementation(async (command) => {
      if (command instanceof GetObjectCommand) {
        const body = objects.get(command.input.Key!)!
        return {
          Body: Readable.from([body]),
          ContentLength: body.length,
          ContentType: metadata.mime,
        }
      }
      if (command instanceof PutObjectCommand) {
        const chunks: Buffer[] = []
        for await (const chunk of command.input.Body as Readable) chunks.push(chunk)
        objects.set(command.input.Key!, Buffer.concat(chunks))
        return {}
      }
      if (command instanceof DeleteObjectCommand) {
        objects.delete(command.input.Key!)
        return {}
      }
      throw new Error('Unexpected storage operation')
    })
  db.assignment.findMany.mockResolvedValue([])
  db.submission.findMany.mockResolvedValue([])
  db.file.findFirst.mockResolvedValue(null)
  db.file.create.mockImplementation(async ({ data }) => data)

  await request(app).post('/sign').send(input).expect(401)
  const { body: signed } = await request(app)
    .post('/sign')
    .set(owner)
    .send(input)
    .expect(200)
  const { bucket, objectKey, uploadToken } = signed
  const put = new URL(signed.uploadUrl)
  expect(put.origin).toBe('https://rehearsal-test.storage.invalid')
  expect(put.pathname).toBe('/' + objectKey)
  expect(objectKey.startsWith('pending/' + owner['x-user-id'] + '/')).toBe(true)
  expect(put.searchParams.get('X-Amz-Expires')).toBe('900')
  expect(put.searchParams.get('X-Amz-SignedHeaders')?.split(';')).toContain(
    'content-type',
  )
  expect(signed.headers['Content-Type']).toBe(metadata.mime)
  objects.set(objectKey, bytes)

  const payload = { bucket, objectKey, uploadToken, ...metadata }
  const finish = (actor: typeof owner, body = payload) =>
    request(app).post('/complete').set(actor).send(body)
  await finish(peer).expect(400)
  await finish(owner, { ...payload, objectKey: 'uploads/unrelated' }).expect(400)
  expect(send).not.toHaveBeenCalled()

  const { body: file } = await finish(owner).expect(201)
  expect(file.objectKey).toBe(objectKey.replace(/^pending\//, 'uploads/'))
  expect(objects.get(file.objectKey)).toEqual(bytes)
  expect(objects.has(objectKey)).toBe(false)
  db.file.findFirst.mockResolvedValue(file)

  for (const route of ['download', 'content']) {
    const path = '/' + file.id + '/' + route
    await request(app).get(path).expect(401)
    await request(app).get(path).set(peer).expect(403)
    await request(app).get(path).set(teacher).expect(403)
    const response = await request(app).get(path).set(owner).expect(200)
    const get = new URL(response.body.url)
    expect(get.origin).toBe(put.origin)
    expect(get.pathname).toBe('/' + file.objectKey)
    expect(get.searchParams.get('X-Amz-Expires')).toBe('300')
    expect(get.searchParams.get('response-cache-control')).toBe('private, no-store')
  }

  db.submission.findMany.mockResolvedValue([{ payload: { files: [{ id: file.id }] } }])
  await request(app)
    .get('/' + file.id + '/download')
    .set(teacher)
    .expect(200)
  await request(app)
    .get('/' + file.id + '/download')
    .set(peer)
    .expect(403)
  db.submission.findMany.mockResolvedValue([])
  await request(app)
    .get('/' + file.id + '/download')
    .set(teacher)
    .expect(403)

  vi.setSystemTime(new Date(signed.expiresAt))
  await finish(owner).expect(400)
  expect(db.file.create).toHaveBeenCalledTimes(1)
})
