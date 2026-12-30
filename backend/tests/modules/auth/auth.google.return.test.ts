// tests/modules/auth/auth.google.return.test.ts verifies application destinations independently of provider exchange.
import request from 'supertest'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
import { app } from '../../../src/app.js'
import { config } from '../../../src/config/env.js'
import { sanitizeReturnTo } from '../../../src/modules/auth/auth.cookies.js'
import { resetAuthRateLimiter } from '../../../src/modules/auth/auth.rate-limit.js'

vi.hoisted(() => {
  vi.stubEnv(
    'CORS_ALLOWED_ORIGINS',
    'https://app.example.test,https://staff.example.test,http://127.0.0.1:3010',
  )
  vi.stubEnv(
    'GOOGLE_REDIRECT_URI',
    'https://api.example.test/api/v1/auth/google/callback',
  )
})
const complete = vi.hoisted(() => vi.fn())
vi.mock('../../../src/modules/auth/auth.google.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../src/modules/auth/auth.google.js')>()),
  completeGoogleAuthorization: complete,
}))

const path = '/api/v1/auth/google'
const origin = 'https://app.example.test'
const destination = origin + '/auth/oauth'
const cookie = (target: string) => 'googleOAuthReturnTo=' + encodeURIComponent(target)
afterAll(() => vi.unstubAllEnvs())
beforeEach(() => {
  resetAuthRateLimiter()
  complete.mockReset()
})

it('limits configured HTTP returns to non-production use', () => {
  const local = 'http://127.0.0.1:3010/auth/oauth'
  const original = config.nodeEnv
  try {
    expect(sanitizeReturnTo(local, null)).toBe(local)
    config.nodeEnv = 'production'
    expect(sanitizeReturnTo(local, null)).toBeNull()
    expect(sanitizeReturnTo(destination, null)).toBe(destination)
  } finally {
    config.nodeEnv = original
  }
})

it.each(['success', 'link_required', 'error'])(
  'returns %s to the requested application without a callback Origin',
  async (status) => {
    const client = request.agent(app)
    const started = await client
      .get(path)
      .set('Origin', origin)
      .query({ returnTo: destination })
    expect(started.status).toBe(200)
    if (status === 'error') complete.mockRejectedValueOnce(new Error('Cancelled'))
    else
      complete.mockResolvedValueOnce(
        status === 'success'
          ? { refreshToken: 'test-only' }
          : { status, token: 'test-only' },
      )
    const callback = await client.get(path + '/callback').redirects(0)
    expect(callback.status).toBe(303)
    const location = new URL(callback.headers.location)
    expect(location.origin + location.pathname).toBe(destination)
    expect(location.searchParams.getAll('googleAuth')).toEqual([status])
    expect(location.hash).toBe('')
  },
)

it.each([
  [
    'https://staff.example.test/auth/oauth',
    null,
    'https://staff.example.test/auth/oauth',
  ],
  ['/auth/oauth', origin, destination],
] as const)(
  'stores the exact approved absolute destination %#',
  async (returnTo, source, expected) => {
    const start = request(app).get(path).query({ returnTo })
    if (source) start.set('Origin', source)
    const result = await start
    expect(result.status).toBe(200)
    expect(
      result.headers['set-cookie'].some((header: string) =>
        header.startsWith(cookie(expected) + ';'),
      ),
    ).toBe(true)
  },
)

it('preserves initiation and JSON completion without a return destination', async () => {
  const client = request.agent(app)
  expect((await client.get(path)).status).toBe(200)
  complete.mockResolvedValueOnce({
    user: { id: 'local' },
    accessToken: 'synthetic',
    refreshToken: 'synthetic',
  })
  const result = await client.get(path + '/callback').redirects(0)
  expect(result.status).toBe(200)
  expect(result.headers.location).toBeUndefined()
  expect(result.body.user.id).toBe('local')
})

const rejected = [
  ['https://outside.invalid/auth/oauth', null],
  ['https://outside.invalid/auth/oauth', 'https://outside.invalid'],
  ['https://staff.example.test/auth/oauth', origin],
  ['https://user@app.example.test/auth/oauth', origin],
  ['https://app.example.test:8443/auth/oauth', null],
  ['https://app.example.test.other.invalid/auth/oauth', null],
  ['http://app.example.test/auth/oauth', null],
  [origin + '/student/dashboard', origin],
  [destination + '/', null],
  [destination + '?next=/login', origin],
  [destination + '#state', null],
  [destination + '?', null],
  ['//app.example.test/auth/oauth', origin],
  ['/auth/oauth', null],
  [destination, 'null'],
  ['', origin],
] as const

it.each(rejected)(
  'rejects unapproved initiation before setting any cookies %#',
  async (returnTo, source) => {
    const start = request(app).get(path).query({ returnTo })
    if (source) start.set('Origin', source)
    const result = await start.redirects(0)
    expect(result.status).toBe(400)
    expect(result.headers['set-cookie']).toBeUndefined()
    expect(result.headers.location).toBeUndefined()
  },
)

it('rejects duplicate return parameters even if the first is valid', async () => {
  const result = await request(app)
    .get(path)
    .query({ returnTo: [destination, destination] })
  expect(result.status).toBe(400)
  expect(result.headers['set-cookie']).toBeUndefined()
})

it.each(rejected)(
  'clears invalid callback state before provider exchange or session creation %#',
  async (returnTo, source) => {
    const callback = request(app)
      .get(path + '/callback')
      .set('Cookie', cookie(returnTo))
    if (source) callback.set('Origin', source)
    const result = await callback.redirects(0)
    expect(result.status).toBe(400)
    expect(result.headers.location).toBeUndefined()
    expect(complete).not.toHaveBeenCalled()
    const cleared = result.headers['set-cookie'].map(
      (header: string) => header.split(';')[0],
    )
    expect(cleared.sort()).toEqual([
      'googleOAuthReturnTo=',
      'googleOAuthState=',
      'googleOAuthVerifier=',
    ])
  },
)
