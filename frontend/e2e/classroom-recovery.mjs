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
  const session = await previous.request.post(api + '/auth/login', { data: { email, password } })
  assert.equal(session.status(), 200)
  const current = await previous.request.post(api + '/auth/refresh', { data: {} })
  assert.equal(current.status(), 200)
  assert.equal((await current.json()).user.id, id)
  async function request(address) {
    await page.goto(origin + '/forgot-password')
    await page.getByLabel('Email address').fill(address)
    const reply = page.waitForResponse(api + '/auth/forgot-password')
    await page.getByRole('button', { name: 'Send reset link' }).click()
    const response = await reply
    assert.equal(response.status(), 200)
    const { message } = await response.json()
    await page.getByText(message, { exact: true }).waitFor()
    return message
  }
  const unknown = await request(randomUUID() + '@example.invalid')
  assert.equal(inbox.length, 0)
  assert.equal(await request(email), unknown)
  assert.equal(inbox.length, 1)
  assert.deepEqual(inbox[0].to, [{ email }])
  const link = inbox[0].textContent.match(/^http:\/\/127\.0\.0\.1:3010\/reset-password#token=[a-f0-9]{64}$/m)
  assert.ok(link)
  const replacement = randomUUID()
  await page.goto(link[0])
  await page.locator('#recovery-password').fill(replacement)
  await page.locator('#recovery-confirm').fill(replacement)
  const reset = page.waitForResponse(api + '/auth/reset-password')
  await page.getByRole('button', { name: 'Reset password' }).click()
  assert.equal((await reset).status(), 200)
  await page.waitForFunction(() => !location.hash)
  const revoked = await previous.request.post(api + '/auth/refresh', { data: {} })
  assert.equal(revoked.status(), 401)
  const reused = await page.request.post(api + '/auth/reset-password', {
    data: { token: new URL(link[0]).hash.slice('#token='.length), password: randomUUID() },
  })
  assert.equal(reused.status(), 400)
  const rejected = await page.request.post(api + '/auth/login', { data: { email, password } })
  assert.equal(rejected.status(), 401)
  await page.goto(origin + '/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(replacement)
  const me = page.waitForResponse(api + '/me')
  await page.getByRole('button', { name: 'Sign In' }).click()
  await page.waitForURL(origin + '/student/dashboard')
  assert.equal((await (await me).json()).profile.id, id)
})
