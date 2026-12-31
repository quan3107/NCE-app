// tests/modules/auth/auth.google.rehearsal.database.test.ts follows the real link and sign-in routes with a fake verified profile.
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcrypt'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { config } from '../../../src/config/env.js'
import { createDatabaseTestOwnerPool } from '../../prisma/databaseTestClient.js'

const enabled = process.env.RUN_DATABASE_TESTS === 'true' || process.env.CI === 'true'
const path = '/api/v1/auth/google'
const callback = 'https://api.example.test' + path + '/callback'
const origin = 'https://app.example.test'
const returnTo = origin + '/auth/oauth'

it.runIf(enabled).each(['student', 'teacher', 'admin'])(
  'requires a password link before Google restores the original %s',
  async (role) => {
    vi.resetModules()
    const id = randomUUID()
    const email = id + '@example.invalid'
    const password = randomUUID()
    const profile = {
      providerSubject: randomUUID(),
      providerIssuer: 'https://accounts.google.com',
      normalizedEmail: email,
      emailVerified: true,
      fullName: 'Provider Name',
    }
    const fetchGoogleProfile = vi.fn(async () => profile)
    vi.doMock('../../../src/modules/auth/auth.google.profile.js', () => ({
      fetchGoogleProfile,
    }))
    vi.doMock('../../../src/config/env.js', () => ({
      config: {
        ...config,
        cors: { allowedOrigins: [origin] },
        google: {
          ...config.google,
          redirectUri: callback,
          testFixture: { enabled: false },
        },
        // Two callbacks plus link inspection and confirmation share a single IP counter.
        authRateLimit: {
          ...config.authRateLimit,
          ipAttempts: { maxAttempts: 30, windowMs: 60_000 },
        },
      },
    }))
    const { app } = await import('../../../src/app.js')
    // resetModules gives each role a separate runtime client and pool.
    const { shutdownPrisma } = await import('../../../src/prisma/client.js')
    const browser = request.agent(app)
    const owner = createDatabaseTestOwnerPool()
    async function authorize(status: string) {
      const start = await browser.get(path).set('Origin', origin).query({ returnTo })
      expect(start.status).toBe(200)
      const url = new URL(start.body.authorizationUrl)
      expect(url.origin + url.pathname).toBe(
        'https://accounts.google.com/o/oauth2/v2/auth',
      )
      expect(url.searchParams.getAll('redirect_uri')).toEqual([callback])
      const result = await browser
        .get(path + '/callback')
        .query({ code: randomUUID(), state: url.searchParams.get('state') })
        .redirects(0)
      expect(result.status).toBe(303)
      expect(result.headers.location === returnTo + '?googleAuth=' + status).toBe(true)
      expect(fetchGoogleProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({ redirectUri: callback }),
      )
    }
    try {
      await owner.query(
        `INSERT INTO users(id,email,password_hash,full_name,role,status,"updatedAt")
       VALUES($1,$2,$3,'Original User',$4,'active',now())`,
        [id, email, await bcrypt.hash(password, 4), role],
      )
      await authorize('link_required')
      const refresh = () => browser.post('/api/v1/auth/refresh').send({})
      expect((await refresh()).status).toBe(401)
      const inspection = await browser.get(path + '/link')
      expect(inspection.status).toBe(200)
      expect(inspection.body.email === email).toBe(true)
      const consent = await browser
        .post(path + '/link')
        .send({ challengeId: inspection.body.challengeId, consent: true, password })
      expect(consent.status).toBe(204)
      expect((await refresh()).status).toBe(401)
      const sessions = async () => {
        const { rows } = await owner.query(
          `SELECT id, family_id, rotated_from_id, replaced_at IS NOT NULL AS replaced,
             (revoked_at IS NULL AND replaced_at IS NULL AND "deletedAt" IS NULL
              AND expires_at > now()) AS active
           FROM auth_sessions WHERE user_id=$1`,
          [id],
        )
        return rows
      }
      expect(await sessions()).toHaveLength(0)
      await authorize('success')
      const initial = await sessions()
      expect(initial).toHaveLength(1)
      const original = initial[0]
      expect(original).toMatchObject({
        active: true,
        replaced: false,
        rotated_from_id: null,
      })
      const restored = await refresh()
      expect(restored.status).toBe(200)
      expect(restored.body.user.id).toBe(id)
      expect(restored.body.user.role).toBe(role)
      const rotated = await sessions()
      expect(rotated).toHaveLength(2)
      expect(rotated).toContainEqual({ ...original, active: false, replaced: true })
      expect(rotated.filter((row) => row.active)).toMatchObject([
        {
          family_id: original.family_id,
          rotated_from_id: original.id,
          replaced: false,
        },
      ])
      const { rows } = await owner.query(
        'SELECT user_id FROM identities WHERE user_id=$1',
        [id],
      )
      expect(rows).toEqual([{ user_id: id }])
    } finally {
      try {
        await owner.query('DELETE FROM audit_logs WHERE actor_user_id=$1', [id])
        await owner.query('DELETE FROM auth_sessions WHERE user_id=$1', [id])
        await owner.query('DELETE FROM identities WHERE user_id=$1', [id])
        await owner.query('DELETE FROM users WHERE id=$1', [id])
      } finally {
        await Promise.all([owner.end(), shutdownPrisma()])
      }
    }
  },
  20_000,
)
