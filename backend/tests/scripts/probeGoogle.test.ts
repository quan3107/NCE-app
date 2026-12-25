/**
 * tests/scripts/probeGoogle.test.ts — inspect OAuth initiation without contacting Google.
 * Exercise both synthetic failure responses and the production Express handler.
 */
import { generateKeyPairSync } from 'node:crypto'
import request from 'supertest'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { verifyGoogle } from '../../scripts/deployment/probeGoogle.js'
import { applyBackendTestEnvDefaults } from '../setup/testEnvDefaults.js'

const api = 'https://api.example.test'
const path = '/api/v1/auth/google'
const callback = api + path + '/callback'
const endpoint = 'https://accounts.google.com/o/oauth2/v2/auth'
const redirect = 'redirect_uri=' + encodeURIComponent(callback)
const failure = /^Google authorization destination could not be verified$/
const get = vi.fn()
const original = process.env

beforeEach(() => {
  get.mockReset()
  vi.stubGlobal('fetch', get)
})

afterEach(() => {
  vi.unstubAllGlobals()
  process.env = original
  vi.resetModules()
})

it.each([
  '',
  callback + '?other',
  callback + '#test',
  api,
  callback.replace('https:', 'http:'),
  callback.replace('api.', 'user@api.'),
])('rejects invalid registrations before making any request %#', async (value) => {
  await expect(verifyGoogle(value)).rejects.toThrow(failure)
  expect(get).not.toHaveBeenCalled()
})

it.each([
  undefined,
  endpoint + '?state=private',
  endpoint + '?' + redirect + '&' + redirect,
  endpoint + '?' + redirect + '#fragment',
  endpoint + '?' + redirect + '-different',
  endpoint.replace('google.com', 'google.com.invalid') + '?' + redirect,
  endpoint.replace('accounts', 'user@accounts') + '?' + redirect,
  endpoint + '/other?' + redirect,
])('blocks missing or ambiguous evidence %#', async (authorizationUrl) => {
  get.mockResolvedValueOnce(Response.json({ authorizationUrl }))
  await expect(verifyGoogle(callback)).rejects.toThrow(failure)
})

it('fails if only the forwarded-header request selects another callback', async () => {
  get
    .mockResolvedValueOnce(Response.json({ authorizationUrl: endpoint + '?' + redirect }))
    .mockResolvedValueOnce(
      Response.json({
        authorizationUrl: endpoint + '?redirect_uri=http://conflict.invalid/',
      }),
    )
  await expect(verifyGoogle(callback)).rejects.toThrow(failure)
  expect(get).toHaveBeenCalledTimes(2)
})

it('never follows redirects or discloses provider errors', async () => {
  get
    .mockResolvedValueOnce(Response.redirect('https://example.test/?state=private'))
    .mockRejectedValueOnce(new Error('private'))
  await expect(verifyGoogle(callback)).rejects.toThrow(failure)
  await expect(verifyGoogle(callback)).rejects.toThrow(failure)
  expect(get).toHaveBeenCalledTimes(2)
})

it('checks both responses from the production login start route', async () => {
  process.env = {}
  applyBackendTestEnvDefaults()
  const pair = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })
  Object.assign(process.env, {
    NODE_ENV: 'production',
    GOOGLE_REDIRECT_URI: callback,
    JWT_PRIVATE_KEY: pair.privateKey,
    JWT_PUBLIC_KEY: pair.publicKey,
    JWT_PRIVATE_KEY_PATH: '/dev/null/private',
    JWT_PUBLIC_KEY_PATH: '/dev/null/public',
  })
  const { app } = await import('../../src/app.js')
  get.mockImplementation(async (url: string, options: RequestInit) => {
    if (
      url !== api + path ||
      options.redirect !== 'manual' ||
      options.credentials !== 'omit'
    )
      throw new Error()
    const result = await request(app)
      .get(path)
      .set(options.headers as Record<string, string>)
    return Response.json(result.body, { status: result.status })
  })
  await verifyGoogle(callback)
  expect(get).toHaveBeenCalledTimes(2)
  expect(get.mock.calls[0][1].headers).toEqual({})
  expect(get.mock.calls[1][1].headers).toEqual({
    'x-forwarded-host': 'conflict.invalid',
    'x-forwarded-proto': 'http',
  })
}, 30000)
