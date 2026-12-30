// tests/modules/auth/auth.shared-ip.database.test.ts measures one-process throttling with valid local sessions.
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { afterEach, expect, it, vi } from 'vitest'
import { createDatabaseTestOwnerPool } from '../../prisma/databaseTestClient.js'

const enabled = process.env.CI === 'true' || process.env.RUN_DATABASE_TESTS === 'true'
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it.runIf(enabled)(
  'measures 48 students and two teachers sharing one login and refresh address',
  async () => {
    // Read the deployment defaults rather than the much smaller test overrides.
    for (const name of Object.keys(process.env)) {
      if (/^AUTH_(PASSWORD_LOGIN_|IP_RATE_LIMIT_|RATE_LIMIT_)/.test(name))
        vi.stubEnv(name, undefined)
    }
    const keys = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    })
    vi.stubEnv('JWT_PRIVATE_KEY', keys.privateKey)
    vi.stubEnv('JWT_PUBLIC_KEY', keys.publicKey)
    vi.stubEnv('JWT_PRIVATE_KEY_PATH', '/dev/null/private')
    vi.stubEnv('JWT_PUBLIC_KEY_PATH', '/dev/null/public')
    vi.stubEnv('NODE_ENV', 'production')
    const { app } = await import('../../../src/app.js')
    const { config } = await import('../../../src/config/env.js')
    expect(config.authRateLimit.ipAttempts).toEqual({ maxAttempts: 30, windowMs: 60_000 })
    expect(config.authRateLimit.passwordLogin).toEqual({
      maxFailures: 5,
      windowMs: 900_000,
      lockoutMs: 900_000,
    })
    const owner = createDatabaseTestOwnerPool()
    const ids = Array.from({ length: 102 }, () => randomUUID())
    const active = [...ids.slice(0, 48), ...ids.slice(100)]
    const password = randomUUID()
    const login = (id: string, value = password) =>
      request(app)
        .post('/api/v1/auth/login')
        .send({ email: id + '@example.invalid', password: value })
    const cookies = new Map<string, string>()
    function remember(
      id: string,
      response: {
        status: number
        body: { user: { id: string } }
        headers: Record<string, string[]>
      },
    ) {
      expect(response.status).toBe(200)
      expect(response.body.user.id).toBe(id)
      const cookie = response.headers['set-cookie']
        .find((header) => header.includes('Path=/api/v1/auth;'))
        ?.split(';')[0]
      if (!cookie || cookie === cookies.get(id))
        throw new Error('Expected a new scoped refresh cookie')
      cookies.set(id, cookie)
    }
    async function refresh(id: string) {
      const response = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', cookies.get(id)!)
        .send({})
      if (response.status === 429) {
        expect(response.body.details).toMatchObject({
          code: 'AUTH_RATE_LIMITED',
          retryAfterSeconds: 60,
        })
        return false
      }
      remember(id, response)
      return true
    }
    try {
      await owner.query(
        `INSERT INTO users(id,email,password_hash,full_name,role,status,"updatedAt")
       SELECT id,id::text||'@example.invalid',$2,'Local participant',
         CASE WHEN position<=100 THEN 'student' ELSE 'teacher' END::"UserRole",'active',now()
       FROM unnest($1::uuid[]) WITH ORDINALITY AS fixture(id,position)`,
        [ids, await bcrypt.hash(password, 4)],
      )
      // Freeze the limiter's clock during each batch. No hosting or latency claim.
      let now = Date.now()
      vi.spyOn(Date, 'now').mockImplementation(() => now)
      for (const id of active) remember(id, await login(id))
      const throttled: string[] = []
      for (const id of active) if (!(await refresh(id))) throttled.push(id)
      expect(throttled.length).toBe(20)
      now += 60_000
      for (const id of throttled) expect(await refresh(id)).toBe(true)
      // Separate normal rotations by 2.4 seconds per participant.
      now += 60_000
      for (const id of active) {
        expect(await refresh(id)).toBe(true)
        now += 2400
      }
      // A shared failure counter affects even a different, valid account.
      for (const id of active.slice(0, 5))
        expect((await login(id, randomUUID())).status).toBe(401)
      const blocked = await login(active[5])
      expect(blocked.status).toBe(429)
      expect(blocked.body.details).toMatchObject({
        code: 'AUTH_RATE_LIMITED',
        retryAfterSeconds: 900,
      })
      now += 900_000
      expect((await login(active[5])).status).toBe(200)
    } finally {
      try {
        await owner.query('DELETE FROM audit_logs WHERE actor_user_id=ANY($1::uuid[])', [
          ids,
        ])
        await owner.query('DELETE FROM auth_sessions WHERE user_id=ANY($1::uuid[])', [
          ids,
        ])
        await owner.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids])
      } finally {
        await owner.end()
      }
    }
  },
  60_000,
)
