/**
 * tests/config/apiCredentials.test.ts — keep owner settings out of the server.
 * Exercise the actual entry point without starting listeners or opening a database.
 */
import { afterEach, expect, it, vi } from 'vitest'
import { assertApiCredentials } from '../../src/config/apiCredentials.js'

const original = process.env

afterEach(() => {
  process.env = original
  vi.resetModules()
  vi.doUnmock('node:fs')
})

it.each([
  'DIRECT_URL',
  'DIRECT_DATABASE_CA_CERT_PATH',
  'POSTGRES_PASSWORD',
  'POSTGRES_PASSWORD_FILE',
])('rejects %s on the deployed server before normal config parsing', async (name) => {
  process.env = { NODE_ENV: 'production', [name]: 'synthetic-private-value' }
  vi.resetModules()
  await expect(import('../../src/server.js')).rejects.toThrow(
    /^Remove database owner settings from the deployed API$/,
  )
  expect(() => assertApiCredentials({ [name]: '' })).toThrow(
    'Remove database owner settings',
  )
})

it('checks the Compose password file independently of environment variables', async () => {
  const lstatSync = vi.fn().mockReturnValue({})
  vi.resetModules()
  vi.doMock('node:fs', () => ({ lstatSync }))
  const { assertApiCredentials: check } =
    await import('../../src/config/apiCredentials.js')
  expect(() => check({})).toThrow('Remove the database password mount')
  expect(lstatSync).toHaveBeenCalledWith('/run/secrets/postgres_password', {
    throwIfNoEntry: false,
  })
  lstatSync.mockReturnValue(undefined)
  expect(() =>
    check({ DATABASE_URL: 'synthetic', JOB_DATABASE_URL: 'other' }),
  ).not.toThrow()
})
