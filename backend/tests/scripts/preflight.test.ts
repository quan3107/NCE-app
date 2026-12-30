/**
 * tests/scripts/preflight.test.ts — exercise the hosted CLI in fresh processes.
 * Never inherit developer settings or open a connection during these checks.
 */
import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, expect, it } from 'vitest'

const root = mkdtempSync(join(tmpdir(), 'nce-preflight-'))
const database = 'postgres:5432/nce'
const callback = 'https://api.example.test/api/v1/auth/google/callback'
const account = 'a'.repeat(32)
const bucket = 'private-test'
const frontend = 'https://app.example.test'
const targets = [database, callback, account, 'default', bucket, frontend]
const env: NodeJS.ProcessEnv = {
  NODE_ENV: 'production',
  DATABASE_URL: `postgres://nce_runtime:synthetic-one@${database}`,
  JOB_DATABASE_URL: `postgres://nce_job_runner:synthetic-two@${database}`,
  GOOGLE_REDIRECT_URI: callback,
  GOOGLE_CLIENT_ID: 'synthetic-client',
  GOOGLE_CLIENT_SECRET: randomUUID(),
  BREVO_API_KEY: randomUUID(),
  BREVO_SENDER_EMAIL: 'mail@example.test',
  BREVO_SENDER_NAME: 'Rehearsal',
  TRUST_PROXY: 'loopback',
  CORS_ALLOWED_ORIGINS: frontend,
  R2_ACCOUNT_ID: account,
  R2_BUCKET: bucket,
  R2_ACCESS_KEY_ID: randomUUID(),
  R2_SECRET_ACCESS_KEY: randomUUID(),
  JWT_PRIVATE_KEY_PATH: join(root, 'private'),
  JWT_PUBLIC_KEY_PATH: join(root, 'public'),
  NCE_ASSET_ROOT: join(root, 'audio'),
}

function pair() {
  return generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })
}

beforeAll(() => {
  const keys = pair()
  mkdirSync(join(root, 'audio'))
  mkdirSync(join(root, 'nested'))
  symlinkSync(join(root, 'audio'), join(root, 'nested', 'link'), 'dir')
  writeFileSync(join(root, 'private'), keys.privateKey, { mode: 0o600 })
  writeFileSync(join(root, 'permissive'), keys.privateKey, { mode: 0o600 })
  chmodSync(join(root, 'permissive'), 0o644)
  writeFileSync(join(root, 'public'), keys.publicKey)
  writeFileSync(join(root, 'indented'), ' ' + keys.publicKey)
  writeFileSync(join(root, 'combined'), keys.publicKey + keys.privateKey, { mode: 0o600 })
  writeFileSync(join(root, 'unrelated'), pair().publicKey)
  writeFileSync(join(root, 'malformed'), 'synthetic-private', { mode: 0o600 })
}, 30000)

afterAll(() => rmSync(root, { recursive: true, force: true }))

function run(overrides: NodeJS.ProcessEnv, approved = targets) {
  return spawnSync(
    process.execPath,
    ['--import', 'tsx', 'scripts/deployment/preflight.ts', ...approved],
    {
      encoding: 'utf8',
      env: { ...env, ...overrides },
      timeout: 15000,
    },
  )
}

function reject(overrides: NodeJS.ProcessEnv, approved = targets) {
  const result = run(overrides, approved)
  expect(result.status).toBe(1)
  expect(result.stdout === '').toBe(true)
  expect(
    /^Hosted preflight failed at (API environment|approved targets|database identities|Google callback|private storage|key and audio mounts)\n$/.test(
      result.stderr,
    ),
  ).toBe(true)
}

it('checks complete synthetic settings without a database or providers', () => {
  const result = run({})
  expect(result.status).toBe(0)
  expect(result.stderr === '').toBe(true)
}, 20000)

it('rejects an unusable signature even when both PEMs parse and match', () => {
  const preload = join(root, 'unusable-signature.mjs')
  writeFileSync(
    preload,
    [
      '// Simulate a signing failure only in the preflight subprocess.',
      "import crypto from 'node:crypto'",
      "import { syncBuiltinESMExports } from 'node:module'",
      "import { mock } from 'node:test'",
      "mock.method(crypto, 'sign', () => Buffer.alloc(256))",
      'syncBuiltinESMExports()',
    ].join('\n'),
  )
  const result = run({ NODE_OPTIONS: '--import=' + pathToFileURL(preload).href })
  expect(result.status).toBe(1)
  expect(result.stdout === '').toBe(true)
  expect(result.stderr === 'Hosted preflight failed at key and audio mounts\n').toBe(true)
}, 20000)

it.each(Object.keys(env))(
  'rejects missing %s',
  (name) => reject({ [name]: undefined }),
  20000,
)

it.each([
  { NODE_ENV: 'development' },
  { DIRECT_URL: 'synthetic-owner' },
  { PGOPTIONS: 'synthetic' },
  { JWT_PRIVATE_KEY: 'synthetic' },
  { JWT_PUBLIC_KEY_PATH: join(root, 'unrelated') },
  { JWT_PUBLIC_KEY_PATH: join(root, 'indented') },
  { JWT_PUBLIC_KEY_PATH: join(root, 'combined') },
  // The raw OS paths work through the symlink. The API resolves .. first.
  { JWT_PRIVATE_KEY_PATH: `${root}/nested/link/../private` },
  { JWT_PUBLIC_KEY_PATH: `${root}/nested/link/../public` },
  { NCE_ASSET_ROOT: `${root}/nested/link/../audio` },
  { JWT_PRIVATE_KEY_PATH: join(root, 'permissive') },
  { JWT_PRIVATE_KEY_PATH: join(root, 'absent') },
  { PORT: '65536' },
  { JWT_PRIVATE_KEY_PATH: join(root, 'malformed') },
  { JWT_PUBLIC_KEY_PATH: join(root, 'private') },
  { NCE_ASSET_ROOT: join(root, 'absent') },
  { NCE_ASSET_ROOT: join(root, 'private') },
  { GOOGLE_CLIENT_SECRET: ' ' },
  { CORS_ALLOWED_ORIGINS: 'not-a-url-synthetic' },
  { CORS_ALLOWED_ORIGINS: 'http://app.example.test' },
  { TRUST_PROXY: '0.0.0.0/0' },
  { TRUST_PROXY: '::1/64.0' },
  { LOG_LEVEL: 'invalid' },
  { R2_BUCKET: 'INVALID' },
  { R2_SECRET_ACCESS_KEY: 'short' },
  { R2_JURISDICTION: 'eu' },
  { GOOGLE_REDIRECT_URI: callback + '/' },
  { AUTH_GOOGLE_TEST_FIXTURE_ENABLED: 'true' },
  { AI_FEEDBACK_ENABLED: 'true' },
])('rejects unsafe or malformed settings %#', (overrides) => reject(overrides), 20000)

it('checks targets independently of the application settings', () => {
  reject({}, [])
  reject({}, ['other:5432/nce', ...targets.slice(1)])
  reject({}, [database, callback, account, 'default', 'other', frontend])
  reject({ R2_BUCKET: 'has.dot' }, [
    database,
    callback,
    account,
    'default',
    'has.dot',
    frontend,
  ])
  for (const invalid of [
    callback.replace('https:', 'http:'),
    callback + '?query',
    callback + '#fragment',
    callback.replace('api.', 'user@api.'),
    callback + '/other',
  ]) {
    reject({ GOOGLE_REDIRECT_URI: invalid }, [database, invalid, ...targets.slice(2)])
  }
}, 30000)

it('requires the approved HTTPS origins in link priority order', () => {
  const secondary = 'https://staff.example.test'
  const approved = [...targets.slice(0, -1), frontend + ',' + secondary]
  expect(
    run({ CORS_ALLOWED_ORIGINS: frontend + ', ' + secondary }, approved).status,
  ).toBe(0)
  reject({}, targets.slice(0, -1))
  reject({ CORS_ALLOWED_ORIGINS: secondary + ',' + frontend }, approved)
  reject({ CORS_ALLOWED_ORIGINS: frontend + ',' + secondary })
  const insecure = 'http://app.example.test'
  reject({ CORS_ALLOWED_ORIGINS: insecure }, [...targets.slice(0, -1), insecure])
}, 30000)
