// tests/modules/files/restoredPlayback.test.ts checks the isolated DEP-13 fixture.
// Keep production signing code, replacing the endpoint only inside this test.
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { app } from '../../../src/app.js'

const store = vi.hoisted(() => ({ origin: '' }))
vi.mock('../../../src/config/r2.js', () => ({
  getR2Settings: () => ({
    endpoint: store.origin,
    bucket: 'restored-offline',
    accessKeyId: 'synthetic',
    secretAccessKey: randomBytes(32).toString('hex'),
  }),
}))

it.runIf(process.env.NCE_PLAYBACK_DRILL === 'true')(
  'allows only the enrolled learner to play both recovered recordings',
  async () => {
    const dir = '/media'
    const key = 'nce/rehearsal/dictation.ogg'
    const read = (path: string) => readFileSync(join(dir, path))
    expect(process.env.NCE_ASSET_ROOT).toBe('/media/assets')
    expect(process.env.NCE_WORKERS_PAUSED).toBe('true')
    expect(new URL(process.env.DATABASE_URL!).hostname).toBe('127.0.0.1')
    const { student, peer } = JSON.parse(read('logins.json').toString())
    const course = read('course').toString().trim()
    expect(course).toMatch(/^[a-f0-9-]{36}$/)
    const rows = JSON.parse(read('files.json').toString())
    expect(rows).toHaveLength(1)
    const [row] = rows
    expect(row.id).toMatch(/^[a-f0-9-]{36}$/)
    expect(row.bucket).toBe('restored-offline')
    const objectBytes = read('objects/' + row.id)
    const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
    expect(digest(objectBytes) === row.sha256 && objectBytes.length === row.size).toBe(
      true,
    )
    const lessonBytes = read('assets/' + key)
    expect(Math.min(objectBytes.length, lessonBytes.length)).toBeGreaterThan(0)

    // The restore address comes from the independently reconciled manifest.
    // Only the request path selects bytes. The URL allowlist simulates access.
    const destination = new Map<string, Buffer>()
    const restoredPath = '/restored-offline/' + row.key
    let permitted = ''
    const server = createServer((req, res) => {
      if (!permitted || req.method !== 'GET' || req.url !== permitted) {
        res.writeHead(403).end()
        return
      }
      const stored = destination.get(req.url.split('?')[0])
      if (!stored) {
        res.writeHead(404).end()
        return
      }
      res.writeHead(200, { 'content-type': row.mime }).end(stored)
    })
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })
    try {
      const address = server.address()
      if (!address || typeof address === 'string')
        throw new Error('Missing loopback listener')
      store.origin = 'http://127.0.0.1:' + address.port
      const lesson = '/api/v1/courses/' + course + '/nce-assets/content'
      const audio = lesson + '?key=' + encodeURIComponent(key)
      const content = (id: string) => '/api/v1/files/' + id + '/content'
      for (const path of [audio, content(row.id)])
        await request(app).get(path).expect(401)
      for (const account of [student, peer]) {
        expect(account.email.endsWith('@example.invalid')).toBe(true)
        const login = await request(app)
          .post('/api/v1/auth/login')
          .send(account)
          .expect(200)
        const get = (path: string) =>
          request(app)
            .get(path)
            .set('Authorization', 'Bearer ' + login.body.accessToken)
        const user = login.body.user
        expect(user.role).toBe('student')
        expect(user.id).toMatch(/^[a-f0-9-]{36}$/)
        expect(user.id !== row.owner).toBe(true)
        if (account === peer) {
          await get(audio).expect(403)
          await get(content(row.id)).expect(403)
          continue
        }
        const list = await get('/api/v1/courses/' + course + '/assignments').expect(200)
        expect(list.body).toHaveLength(1)
        const [assignment] = list.body
        expect(assignment.courseId === course && assignment.type === 'listening').toBe(
          true,
        )
        expect(assignment.title).toBe('Station announcement')
        expect(Number.isFinite(Date.parse(assignment.publishedAt))).toBe(true)
        const { sections } = assignment.assignmentConfig
        expect(sections).toHaveLength(1)
        expect(sections[0].id).toBe('station')
        const { audioFileId } = sections[0]
        expect(audioFileId === row.id).toBe(true)
        const metadata = await get(audio).expect(200)
        expect(metadata.body.url.startsWith(lesson + '/audio?')).toBe(true)
        const unsignedLesson = new URL(metadata.body.url, store.origin)
        expect(unsignedLesson.searchParams.has('token')).toBe(true)
        unsignedLesson.searchParams.delete('token')
        await request(app)
          .get(unsignedLesson.pathname + unsignedLesson.search)
          .expect(401)
        const recording = await request(app)
          .get(metadata.body.url)
          .buffer(true)
          .parse((response, done) => {
            const chunks: Buffer[] = []
            response.on('data', (chunk) => chunks.push(chunk))
            response.on('end', () => done(null, Buffer.concat(chunks)))
          })
          .expect(200)
        expect(recording.body.equals(lessonBytes)).toBe(true)
        const location = await get(content(audioFileId)).expect(200)
        const url = new URL(location.body.url)
        expect(url.origin === store.origin && !url.username && !url.password).toBe(true)
        expect(url.pathname === '/' + row.bucket + '/' + row.key).toBe(true)
        expect(url.searchParams.has('X-Amz-Signature')).toBe(true)
        permitted = url.pathname + url.search
        const missing = await fetch(url, { redirect: 'error' })
        expect(missing.status).toBe(404)
        expect(destination.has(restoredPath)).toBe(false)
        destination.set(restoredPath, Buffer.from(objectBytes))
        const file = await fetch(url, { redirect: 'error' })
        expect(file.status).toBe(200)
        expect(file.headers.get('content-type')).toBe(row.mime)
        const played = Buffer.from(await file.arrayBuffer())
        expect(played.equals(objectBytes) && digest(played) === row.sha256).toBe(true)
        const unsigned = await fetch(store.origin + url.pathname, { redirect: 'error' })
        expect(unsigned.status).toBe(403)
      }
    } finally {
      server.close()
    }
  },
)
