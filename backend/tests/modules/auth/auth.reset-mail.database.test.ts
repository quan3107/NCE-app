// tests/modules/auth/auth.reset-mail.database.test.ts consumes the exact link sent to an intercepted rehearsal inbox.
import { createHash, randomUUID } from 'node:crypto'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { afterEach, expect, it, vi } from 'vitest'
import { config } from '../../../src/config/env.js'
import { createDatabaseTestOwnerPool } from '../../prisma/databaseTestClient.js'

const enabled = process.env.CI === 'true' || process.env.RUN_DATABASE_TESTS === 'true'
const origin = 'https://app.example.test'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.runIf(enabled)(
  'delivers a single-use fragment link and rejects a separate expired link',
  async () => {
    const id = randomUUID()
    const email = id + '@example.invalid'
    const password = randomUUID()
    const replacement = randomUUID()
    const messages: Array<{ to: { email: string }[]; textContent: string }> = []
    // Intercept the HTTP transport before the app loads. Never retain request headers.
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      if (url !== 'https://api.brevo.com/v3/smtp/email' || options.method !== 'POST') {
        throw new Error('Unexpected transport')
      }
      messages.push(JSON.parse(String(options.body)))
      return new Response(null, { status: 201 })
    })
    vi.stubEnv('NCE_MAIL_ENVIRONMENT', 'rehearsal')
    vi.stubEnv('NCE_REHEARSAL_RECIPIENTS', email)
    vi.doMock('../../../src/config/env.js', () => ({
      config: {
        ...config,
        cors: { allowedOrigins: [origin, 'https://secondary.example.test'] },
      },
    }))
    const { app } = await import('../../../src/app.js')
    const owner = createDatabaseTestOwnerPool()
    async function issue() {
      const count = messages.length
      const start = Date.now()
      const response = await request(app)
        .post('/api/v1/auth/forgot-password')
        .set('Origin', 'https://secondary.example.test')
        .send({ email })
      expect(response.status).toBe(200)
      expect(messages.length).toBe(count + 1)
      const message = messages[count]
      expect(message.to).toEqual([{ email }])
      const token = message.textContent.match(
        /^https:\/\/app\.example\.test\/reset-password#token=([a-f0-9]{64})$/m,
      )?.[1]
      if (!token)
        throw new Error('Expected a fragment-only reset link on the primary frontend')
      expect(response.text.includes(token)).toBe(false)
      const { rows } = await owner.query(
        'SELECT password_reset_hash, password_reset_expires_at FROM users WHERE id=$1',
        [id],
      )
      expect(
        rows[0].password_reset_hash === createHash('sha256').update(token).digest('hex'),
      ).toBe(true)
      const issued = rows[0].password_reset_expires_at.getTime() - 30 * 60_000
      expect(issued).toBeGreaterThanOrEqual(start)
      expect(issued).toBeLessThanOrEqual(Date.now())
      return token
    }
    const reset = (token: string, value: string) =>
      request(app).post('/api/v1/auth/reset-password').send({ token, password: value })
    try {
      await owner.query(
        `INSERT INTO users(id,email,password_hash,full_name,role,status,"updatedAt")
       VALUES($1,$2,$3,'Recovery Student','student','active',now())`,
        [id, email, await bcrypt.hash(password, 4)],
      )
      const first = await issue()
      expect((await reset(first, replacement)).status).toBe(200)
      expect((await reset(first, password)).status).toBe(400)

      const second = await issue()
      expect(second === first).toBe(false)
      // Age only the new fixture row. Do not change the system or database clock.
      await owner.query(
        "UPDATE users SET password_reset_expires_at = now() - interval '1 minute' WHERE id=$1",
        [id],
      )
      expect((await reset(second, password)).status).toBe(400)
      const login = (value: string) =>
        request(app).post('/api/v1/auth/login').send({ email, password: value })
      expect((await login(password)).status).toBe(401)
      expect((await login(replacement)).status).toBe(200)
      expect(messages.length).toBe(2)
    } finally {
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
