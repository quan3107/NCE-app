/**
 * tests/app.cache.test.ts exercises the real API cache policy, including
 * streaming and rejected requests that never reach a JSON controller.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { app } from '../src/app.js'
import { signNceAssetToken } from '../src/modules/auth/auth.tokens.js'
import { getNceAssetContentFile } from '../src/modules/nce-attempts/nce-attempts.service.js'

vi.mock('../src/modules/nce-attempts/nce-attempts.service.js', () => ({
  getNceAssetContentFile: vi.fn(),
  listStudentNcePath: vi.fn(async () => ({ lessons: [] })),
}))

const policy = 'private, no-store'
const student = '55555555-5555-4555-8555-555555555555'
const courseId = '11111111-1111-4111-8111-111111111111'
const course = '/api/v1/courses/' + courseId

it('applies the policy to protected data, rejected repeats and parser errors', async () => {
  const path = course + '/nce-path'
  await request(app)
    .get(path)
    .set('x-user-id', student)
    .set('x-user-role', 'student')
    .expect(200, { lessons: [] })
    .expect('Cache-Control', policy)
  await request(app).get(path).expect(401).expect('Cache-Control', policy)
  await request(app)
    .post('/api/v1/auth/login')
    .type('json')
    .send('{')
    .expect(400)
    .expect('Cache-Control', policy)
})

it('preserves cross-origin playback and byte ranges without caching signed audio', async () => {
  const root = mkdtempSync(join(tmpdir(), 'nce-audio-'))
  try {
    const path = join(root, 'sample.mp3')
    writeFileSync(path, 'abcdef')
    vi.mocked(getNceAssetContentFile).mockResolvedValue({
      path,
      mime: 'audio/mpeg',
      size: 6,
    })
    const key = 'nce/sample.mp3'
    const token = signNceAssetToken({
      userId: student,
      role: 'student',
      status: 'active',
      courseId,
      key,
    })
    const audio = course + '/nce-assets/content/audio'
    const play = () => request(app).get(audio).query({ key, token })
    await play()
      .expect(200)
      .expect('Cache-Control', policy)
      .expect('Cross-Origin-Resource-Policy', 'cross-origin')
      .expect('Content-Length', '6')
    await play()
      .set('Range', 'bytes=1-3')
      .expect(206)
      .expect('Cache-Control', policy)
      .expect('Content-Range', 'bytes 1-3/6')
      .expect('Content-Length', '3')
    await request(app)
      .get(audio)
      .query({ key })
      .expect(401)
      .expect('Cache-Control', policy)
    expect(getNceAssetContentFile).toHaveBeenCalledTimes(2)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
