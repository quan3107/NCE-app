/**
 * tests/app.hosted-cors.test.ts exercises the real credentialed middleware
 * on HTTPS rehearsal origins without opening any provider connections.
 */
import request from 'supertest'
import { afterAll, expect, it, vi } from 'vitest'

const primary = 'https://app.example.test'
const secondary = 'https://staff.example.test'
vi.stubEnv('CORS_ALLOWED_ORIGINS', primary + ',' + secondary)
afterAll(() => vi.unstubAllEnvs())
const { app } = await import('../src/app.js')

it.each([primary, secondary])(
  'permits preflight and actual requests for %s',
  async (origin) => {
    const path = '/api/v1/me'
    const preflight = await request(app)
      .options(path)
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'authorization')
      .expect(204)
    expect(preflight.headers['access-control-allow-headers']).toContain('authorization')
    // CORS does not grant a session. A browser must be able to read the 401.
    const actual = await request(app).get(path).set('Origin', origin).expect(401)
    for (const { headers } of [preflight, actual]) {
      expect(headers['access-control-allow-origin']).toBe(origin)
      expect(headers['access-control-allow-credentials']).toBe('true')
      expect(headers.vary).toContain('Origin')
    }
  },
)

it.each([
  'https://preview.pages.dev',
  primary + '.invalid',
  'http://app.example.test',
  'null',
])('withholds both grants for %s', async (origin) => {
  const path = '/api/v1/me'
  const preflight = await request(app)
    .options(path)
    .set('Origin', origin)
    .set('Access-Control-Request-Method', 'GET')
  const actual = await request(app).get(path).set('Origin', origin).expect(401)
  for (const { headers } of [preflight, actual]) {
    expect(headers['access-control-allow-origin']).toBeUndefined()
    expect(headers['access-control-allow-credentials']).toBeUndefined()
  }
})
