/**
 * frontend/e2e/storage-cors.mjs exercises the dashboard template through
 * Chromium's CORS implementation using three temporary loopback origins.
 */
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { chromium } from '@playwright/test'

const rules = JSON.parse(
  readFileSync(new URL('../../deploy/storage/cors.json', import.meta.url), 'utf8'),
)

test('only the configured browser origin can PUT and read the synthetic object', async (t) => {
  assert.deepEqual(rules, [
    {
      AllowedOrigins: ['https://app.example.test'],
      AllowedMethods: ['PUT', 'GET', 'HEAD'],
      AllowedHeaders: ['Content-Type'],
      ExposeHeaders: ['ETag', 'Content-Length', 'Content-Type'],
    },
  ])
  const [policy] = rules

  async function listen(handler) {
    const server = createServer(handler)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    return 'http://127.0.0.1:' + server.address().port
  }

  const shell = (_req, res) =>
    res.writeHead(200, { 'Content-Type': 'text/html' }).end('<title>Local test</title>')
  const allowed = await listen(shell)
  const denied = await listen(shell)
  const calls = []
  let stored = Buffer.alloc(0)
  const bucket = await listen(async (req, res) => {
    const origin = req.headers.origin
    const preflight = req.method === 'OPTIONS'
    const method = preflight ? req.headers['access-control-request-method'] : req.method
    calls.push({
      origin,
      method: req.method,
      requested: method,
      headers: req.headers['access-control-request-headers'],
      credentials: !!(req.headers.cookie || req.headers.authorization),
    })
    // Substitute only the approved origin. Return data even without
    // grants on simple reads so Chromium must enforce the restriction.
    if (origin === allowed && policy.AllowedMethods.includes(method)) {
      res.setHeader('Access-Control-Allow-Origin', allowed)
      res.setHeader('Access-Control-Allow-Methods', policy.AllowedMethods.join(', '))
      res.setHeader('Access-Control-Allow-Headers', policy.AllowedHeaders.join(', '))
      res.setHeader('Access-Control-Expose-Headers', policy.ExposeHeaders.join(', '))
    }
    res.setHeader('Cache-Control', 'no-store')
    if (preflight) return res.writeHead(204).end()
    if (method === 'PUT') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      stored = Buffer.concat(chunks)
    }
    res.setHeader('Content-Type', 'application/octet-stream')
    res.setHeader('Content-Length', stored.length)
    res.setHeader('ETag', '"sample"')
    res.end(stored)
  })

  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block' })
  const url = bucket + '/pending/fixture'
  // Use the app's transport shape. No app credentials go to the object host.
  function transfer(method, extra = false) {
    return page.evaluate(
      ({ url, method, extra }) =>
        new Promise((resolve) => {
          const xhr = new XMLHttpRequest()
          xhr.open(method, url)
          xhr.timeout = 5000
          xhr.ontimeout = () => resolve('timeout')
          xhr.onerror = () => resolve('blocked')
          xhr.onload = () =>
            resolve({
              status: xhr.status,
              body: xhr.responseText,
              etag: xhr.getResponseHeader('ETag'),
              type: xhr.getResponseHeader('Content-Type'),
              length: xhr.getResponseHeader('Content-Length'),
            })
          if (extra) xhr.setRequestHeader('X-Unapproved', 'test')
          if (method === 'PUT')
            xhr.setRequestHeader('Content-Type', 'application/octet-stream')
          xhr.send(method === 'PUT' ? new Blob(['sample']) : null)
        }),
      { url, method, extra },
    )
  }

  await page.goto(allowed)
  for (const method of ['PUT', 'GET', 'HEAD']) {
    assert.deepEqual(await transfer(method), {
      status: 200,
      body: method === 'HEAD' ? '' : 'sample',
      etag: '"sample"',
      type: 'application/octet-stream',
      length: '6',
    })
  }
  assert.equal(stored.toString(), 'sample')
  assert.deepEqual(
    calls.map((c) => c.method),
    ['OPTIONS', 'PUT', 'GET', 'HEAD'],
  )
  assert.equal(calls[0].requested, 'PUT')
  assert.equal(calls[0].headers, 'content-type')
  assert.equal(await transfer('PUT', true), 'blocked')
  assert.equal(await transfer('DELETE'), 'blocked')

  await page.goto(denied)
  for (const method of ['PUT', 'GET', 'HEAD'])
    assert.equal(await transfer(method), 'blocked')
  assert.ok(
    calls.some(
      (c) => c.origin === denied && c.method === 'OPTIONS' && c.requested === 'PUT',
    ),
  )
  assert.equal(calls.filter((c) => c.method === 'PUT').length, 1)
  assert.ok(!calls.some((c) => c.method === 'DELETE' || c.credentials))
})
