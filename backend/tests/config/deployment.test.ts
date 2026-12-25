/**
 * tests/config/deployment.test.ts — check the image guard and real API together.
 * A valid development identity must never authorize a production request.
 */
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync } from 'node:fs'
import request from 'supertest'
import { afterEach, expect, it, vi } from 'vitest'
import { applyBackendTestEnvDefaults } from '../setup/testEnvDefaults.js'

const originalEnv = process.env

afterEach(() => {
  process.env = originalEnv
  vi.resetModules()
})

it('preloads the deployment guard in the image before the server', () => {
  expect(readFileSync('Dockerfile', 'utf8')).toContain(
    'CMD ["node", "--import", "./dist/config/deployment.js", "dist/server.js"]',
  )
})

it.each([undefined, '', 'development', 'test', 'Production'])(
  'rejects image startup with NODE_ENV=%s',
  async (mode) => {
    process.env = mode === undefined ? {} : { NODE_ENV: mode }
    await expect(import('../../src/config/deployment.js')).rejects.toThrow(
      'requires NODE_ENV=production',
    )
  },
)

it('rejects a valid header-only identity on the production API', async () => {
  process.env = {}
  applyBackendTestEnvDefaults()
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })
  Object.assign(process.env, {
    NODE_ENV: 'production',
    JWT_PRIVATE_KEY: pair.privateKey,
    JWT_PUBLIC_KEY: pair.publicKey,
    JWT_PRIVATE_KEY_PATH: '/dev/null/private',
    JWT_PUBLIC_KEY_PATH: '/dev/null/public',
  })
  await import('../../src/config/deployment.js')
  const { app } = await import('../../src/app.js')
  await request(app)
    .get('/api/v1/me')
    .set('x-user-id', 'ab4351cd-9ad0-4e8b-8488-df5453a43f19')
    .set('x-user-role', 'admin')
    .expect(401)
}, 30000)
