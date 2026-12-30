// tests/modules/auth/auth.https.database.test.ts checks the real session routes over local TLS.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { config } from '../../../src/config/env.js'
import { createDatabaseTestOwnerPool } from '../../prisma/databaseTestClient.js'

const origin = 'https://app.example.test'
const enabled = process.env.CI === 'true' || process.env.RUN_DATABASE_TESTS === 'true'

function refreshCookie(headers: string[], clearing = false) {
  // Only assert booleans and counts so failure reports don't print cookie values.
  const cookies = headers.filter((header) => header.startsWith('refreshToken='))
  expect(cookies.length).toBe(2)
  for (const header of cookies) {
    const parts = header.split('; ')
    for (const flag of ['Secure', 'HttpOnly', 'SameSite=Lax'])
      expect(parts.includes(flag)).toBe(true)
    expect(/; Domain=/i.test(header)).toBe(false)
  }
  const legacy = cookies.find((value) => value.split('; ').includes('Path=/'))
  const current = cookies.find((value) => value.split('; ').includes('Path=/api/v1/auth'))
  const expired = (value?: string) =>
    value?.startsWith('refreshToken=;') && value.includes('Expires=Thu, 01 Jan 1970')
  expect(expired(legacy)).toBe(true)
  expect(Boolean(current)).toBe(true)
  if (clearing) expect(expired(current)).toBe(true)
  else expect(/^refreshToken=[^;]+;/.test(current!)).toBe(true)
  return current!.split(';')[0]
}

it.runIf(enabled)(
  'rotates a host-only secure session and revokes the family on logout',
  async () => {
    // Load isolated test signing keys first. Only the API cookie policy needs production mode.
    await import('../../../src/modules/auth/auth.tokens.js')
    vi.doMock('../../../src/config/env.js', () => ({
      config: { ...config, nodeEnv: 'production', cors: { allowedOrigins: [origin] } },
    }))
    const { app } = await import('../../../src/app.js')
    const id = randomUUID()
    const email = id + '@example.invalid'
    const password = randomUUID()
    const owner = createDatabaseTestOwnerPool()
    const directory = mkdtempSync(join(tmpdir(), 'session-https-'))
    const key = join(directory, 'key.pem')
    const cert = join(directory, 'cert.pem')
    try {
      execFileSync(
        'openssl',
        [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-days',
          '1',
          '-subj',
          '/CN=localhost',
          '-addext',
          'subjectAltName=IP:127.0.0.1',
          '-keyout',
          key,
          '-out',
          cert,
        ],
        { stdio: 'ignore' },
      )
      await owner.query(
        `INSERT INTO users(id,email,password_hash,full_name,role,status,"updatedAt")
       VALUES($1,$2,$3,'Session Check','student','active',now())`,
        [id, email, await bcrypt.hash(password, 4)],
      )
      const ca = readFileSync(cert)
      const server = createServer({ cert: ca, key: readFileSync(key) }, app)
      server.listen(0, '127.0.0.1')
      try {
        await once(server, 'listening')
        const api = request(server)
        const post = (path: string) =>
          api
            .post('/api/v1/auth/' + path)
            .ca(ca)
            .set('Origin', origin)
        const me = (token: string) =>
          api
            .get('/api/v1/me')
            .ca(ca)
            .set('Authorization', 'Bearer ' + token)
        const login = await post('login').send({ email, password })
        expect(login.status).toBe(200)
        expect(login.body.user.id).toBe(id)
        expect(login.headers['access-control-allow-origin']).toBe(origin)
        expect(login.headers['access-control-allow-credentials']).toBe('true')
        expect('refreshToken' in login.body).toBe(false)
        const first = refreshCookie(login.headers['set-cookie'])
        // Discard the login access token, as on a page reload.
        const refreshed = await post('refresh').set('Cookie', first).send({})
        expect(refreshed.status).toBe(200)
        expect('refreshToken' in refreshed.body).toBe(false)
        const second = refreshCookie(refreshed.headers['set-cookie'])
        expect(first === second).toBe(false)
        const profile = await me(refreshed.body.accessToken)
        expect(profile.status).toBe(200)
        expect(profile.body.profile.id).toBe(id)
        const logout = await post('logout').set('Cookie', second).send({})
        expect(logout.status).toBe(204)
        refreshCookie(logout.headers['set-cookie'], true)
        expect((await me(refreshed.body.accessToken)).status).toBe(401)
        expect((await post('refresh').set('Cookie', second).send({})).status).toBe(401)
      } finally {
        server.close()
      }
    } finally {
      rmSync(directory, { recursive: true, force: true })
      try {
        await owner.query('DELETE FROM audit_logs WHERE actor_user_id=$1', [id])
        await owner.query('DELETE FROM auth_sessions WHERE user_id=$1', [id])
        await owner.query('DELETE FROM users WHERE id=$1', [id])
      } finally {
        await owner.end()
      }
    }
  },
  20_000,
)
