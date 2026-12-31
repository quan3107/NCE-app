// frontend/e2e/classroom-recovery.mjs exercises DG-01 with synthetic data.
// Run from backend/ on isolated loopback. Never persist a token or screenshot.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const requireBackend = createRequire(new URL('../../backend/package.json', import.meta.url))
const host = '127.0.0.1'
const origin = 'http://127.0.0.1:3010'
const api = 'http://127.0.0.1:4000/api/v1'

test('recover a disposable account with the intercepted link', { timeout: 60000 }, async (t) => {
  // Browser and request errors can include URLs, headers and form values.
  // Report only a fixed stage name, never the original exception or cause.
  let stage = 'isolated setup'
  try {
    await runRecovery(t, (name) => { stage = name })
  } catch {
    throw new Error('Recovery check failed during ' + stage + '.')
  }
})

async function runRecovery(t, setStage) {
  assert.equal(process.env.NODE_ENV, 'test')
  for (const name of ['DATABASE_URL', 'DIRECT_URL', 'JOB_DATABASE_URL']) {
    const url = new URL(process.env[name])
    assert.ok(url.protocol === 'postgresql:' && url.hostname === host &&
      url.pathname === '/nce_test' && !url.search && !url.hash)
  }
  const { Pool } = requireBackend('pg')
  const owner = new Pool({ connectionString: process.env.DIRECT_URL })
  delete process.env.DIRECT_URL
  const id = randomUUID()
  const email = id + '@example.invalid'
  const inbox = []
  process.env.NCE_MAIL_ENVIRONMENT = 'rehearsal'
  process.env.NCE_REHEARSAL_RECIPIENTS = email
  process.env.CORS_ALLOWED_ORIGINS = origin
  // Each fresh recovery page also attempts cookie restoration on loopback.
  process.env.AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS = '30'
  process.env.VITE_API_BASE_URL = api
  globalThis.fetch = async (url, options) => {
    if (url !== 'https://api.brevo.com/v3/smtp/email' || options.method !== 'POST')
      throw new Error('Unexpected transport')
    inbox.push(JSON.parse(options.body))
    return new Response(null, { status: 201 })
  }
  const { app } = await import('../../backend/dist/app.js')
  const { shutdownPrisma } = await import('../../backend/dist/prisma/client.js')
  const backend = app.listen(4000, host)
  await once(backend, 'listening')
  t.after(async () => {
    backend.close()
    await shutdownPrisma()
    try {
      await owner.query('DELETE FROM audit_logs WHERE actor_user_id=$1', [id])
      await owner.query('DELETE FROM auth_sessions WHERE user_id=$1', [id])
      await owner.query('DELETE FROM users WHERE id=$1', [id])
    } finally {
      await owner.end()
    }
  })
  const vite = await createServer({
    root: fileURLToPath(new URL('../', import.meta.url)),
    server: { host, port: 3010, strictPort: true },
  })
  t.after(() => vite.close())
  await vite.listen()
  const password = randomUUID()
  await owner.query(
    `INSERT INTO users(id,email,password_hash,full_name,role,status,"updatedAt")
     VALUES($1,$2,$3,'Recovery learner','student','active',now())`,
    [id, email, await requireBackend('bcrypt').hash(password, 4)],
  )
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  const previous = await browser.newContext()
  // Never print credential values or digests on a failed assertion.
  const { hashValue } = await import('../../backend/dist/modules/auth/auth.crypto.js')
  async function refreshDigest() {
    const cookies = (await previous.cookies(api + '/auth/refresh'))
      .filter((cookie) => cookie.name === 'refreshToken')
    assert.equal(cookies.length, 1)
    const cookie = cookies[0]
    assert.ok(cookie.httpOnly && cookie.value && cookie.expires > Date.now() / 1000)
    return hashValue(decodeURIComponent(cookie.value))
  }
  setStage('session rotation')
  const session = await previous.request.post(api + '/auth/login', { data: { email, password } })
  assert.equal(session.status(), 200)
  const original = await refreshDigest()
  const current = await previous.request.post(api + '/auth/refresh', { data: {} })
  assert.equal(current.status(), 200)
  const rotated = await refreshDigest()
  assert.ok(original !== rotated)
  const { user, accessToken } = await current.json()
  assert.equal(user.id, id)
  const readProfile = () => previous.request.get(api + '/me', {
    headers: { authorization: 'Bearer ' + accessToken },
  })
  assert.equal((await readProfile()).status(), 200)
  async function request(address) {
    await page.goto(origin + '/forgot-password')
    await page.getByLabel('Email address').fill(address)
    const [response] = await Promise.all([
      page.waitForResponse(api + '/auth/forgot-password'),
      page.getByRole('button', { name: 'Send reset link' }).click(),
    ])
    assert.equal(response.status(), 200)
    const { message } = await response.json()
    await page.getByText(message, { exact: true }).waitFor()
    return message
  }
  setStage('intercepted mail')
  const unknown = await request(randomUUID() + '@example.invalid')
  assert.equal(inbox.length, 0)
  assert.equal(await request(email), unknown)
  assert.equal(inbox.length, 1)
  assert.deepEqual(inbox[0].to, [{ email }])
  const link = inbox[0].textContent.match(/^http:\/\/127\.0\.0\.1:3010\/reset-password#token=[a-f0-9]{64}$/m)
  assert.ok(link)
  const replacement = randomUUID()
  setStage('recovery form')
  await page.goto(link[0])
  await page.locator('#recovery-password').fill(replacement)
  await page.locator('#recovery-confirm').fill(replacement)
  setStage('active session verification')
  const active = await owner.query(
    `SELECT 1 FROM auth_sessions s JOIN auth_sessions prior ON prior.id=s.rotated_from_id
     WHERE s.user_id=$1 AND prior.user_id=$1 AND prior.family_id=s.family_id
       AND prior.refresh_token_hash=$2 AND s.refresh_token_hash=$3
       AND s.revoked_at IS NULL AND s.replaced_at IS NULL AND s.expires_at>now()`,
    [id, original, rotated],
  )
  assert.equal(active.rowCount, 1)
  setStage('reset and link cleanup')
  const [reset] = await Promise.all([
    page.waitForResponse(api + '/auth/reset-password'),
    page.getByRole('button', { name: 'Reset password' }).click(),
  ])
  assert.equal(reset.status(), 200)
  await page.waitForFunction(() => !location.hash)
  setStage('session and old credential rejection')
  assert.ok(await refreshDigest() === rotated)
  assert.equal((await readProfile()).status(), 401)
  const revoked = await previous.request.post(api + '/auth/refresh', { data: {} })
  assert.equal(revoked.status(), 401)
  const reused = await page.request.post(api + '/auth/reset-password', {
    data: { token: new URL(link[0]).hash.slice('#token='.length), password: randomUUID() },
  })
  assert.equal(reused.status(), 400)
  const rejected = await page.request.post(api + '/auth/login', { data: { email, password } })
  assert.equal(rejected.status(), 401)
  setStage('replacement login')
  await page.goto(origin + '/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(replacement)
  const [me] = await Promise.all([
    page.waitForResponse(api + '/me'),
    page.getByRole('button', { name: 'Sign In' }).click(),
  ])
  await page.waitForURL(origin + '/student/dashboard')
  assert.equal((await me.json()).profile.id, id)
}
