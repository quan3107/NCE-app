/**
 * tests/app.connector.test.ts checks the IP consumed by the real auth
 * limiter with synthetic socket peers and deliberately invalid form data.
 */
import { createServer } from 'node:http'
import request from 'supertest'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'

const connector = '172.30.78.2'
vi.stubEnv('TRUST_PROXY', connector)
vi.stubEnv('AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS', '3')
afterAll(() => vi.unstubAllEnvs())
const { app } = await import('../src/app.js')
const { authRateLimiter } = await import('../src/modules/auth/auth.rate-limit.js')
const attempts = vi.spyOn(authRateLimiter, 'recordRouteAttempt')
beforeEach(() => {
  authRateLimiter.reset()
  attempts.mockClear()
})
afterAll(() => attempts.mockRestore())

function registration(peer: string, forwarded: string, claimed: string) {
  const server = createServer((req, res) => {
    // Only the test harness controls this transport property. Express
    // must still resolve the address and apply the actual route limiter.
    Object.defineProperty(req.socket, 'remoteAddress', { value: peer })
    app(req, res)
  })
  return request(server)
    .post('/api/v1/auth/register')
    .set('X-Forwarded-For', forwarded)
    .set('CF-Connecting-IP', claimed)
    .set('X-Real-IP', claimed)
    .set('Forwarded', 'for=' + claimed)
    .send({})
}

it.each(['203.0.113.10', '2001:db8::10'])(
  'counts the nearest untrusted address %s behind the connector',
  async (client) => {
    expect(app.get('trust proxy')).toEqual([connector])
    for (let attempt = 1; attempt <= 4; attempt++) {
      const claimed = '192.0.2.' + attempt
      await registration(connector, claimed + ', ' + client, claimed).expect(
        attempt === 4 ? 429 : 400,
      )
      expect(attempts).toHaveBeenLastCalledWith('register', client)
    }
    const other = '198.51.100.20'
    await registration(connector, other, client).expect(400)
    expect(attempts).toHaveBeenLastCalledWith('register', other)
  },
)

it('ignores forwarding headers from an adjacent untrusted peer', async () => {
  const peer = '172.30.78.4'
  for (let attempt = 1; attempt <= 4; attempt++) {
    const claimed = '192.0.2.' + attempt
    await registration(peer, claimed, claimed).expect(attempt === 4 ? 429 : 400)
    expect(attempts).toHaveBeenLastCalledWith('register', peer)
  }
})
