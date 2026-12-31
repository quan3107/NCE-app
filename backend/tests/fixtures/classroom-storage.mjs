// backend/tests/fixtures/classroom-storage.mjs runs a disposable browser API.
// Replace only the object endpoint. PostgreSQL and file promotion stay real.
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { mock } from 'node:test'

const host = '127.0.0.1'
const origin = 'http://127.0.0.1:3010'
const target = new URL(process.env.DATABASE_URL)
if (
  process.env.NODE_ENV !== 'test' ||
  process.env.DIRECT_URL ||
  target.protocol !== 'postgresql:' ||
  target.hostname !== host ||
  target.pathname !== '/nce_test' ||
  target.search ||
  target.username !== 'nce_runtime' ||
  Object.keys(process.env).some((name) => name.startsWith('R2_'))
)
  throw new Error('Use only the isolated CI browser database without R2 settings.')

// Simulate transport only. Signature validation, real CORS and expiry need R2.
const objects = new Map()
let failSecondFile = true
const storage = createServer(async (req, res) => {
  if (req.headers.origin && req.headers.origin !== origin) return res.writeHead(403).end()
  res.setHeader('Access-Control-Allow-Origin', origin)
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT')
  res.setHeader('Access-Control-Allow-Headers', 'content-type')
  const url = new URL(req.url, 'http://127.0.0.1')
  const key = url.pathname
  if (!key.startsWith('/classroom-test/')) return res.writeHead(404).end()
  if (req.method === 'OPTIONS') return res.writeHead(204).end()
  const internal = req.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ')
  if (!internal && !url.searchParams.has('X-Amz-Signature'))
    return res.writeHead(403).end()
  if (req.method === 'PUT') {
    if (failSecondFile && key.endsWith('/retry.pdf')) {
      failSecondFile = false
      return res.writeHead(503).end()
    }
    if (objects.has(key)) return res.writeHead(412).end()
    if (objects.size >= 8 || !(Number(req.headers['content-length']) <= 1024)) {
      return res.writeHead(400).end()
    }
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    objects.set(key, Buffer.concat(chunks))
    return res.writeHead(200).end()
  }
  if (req.method === 'DELETE' && internal) {
    objects.delete(key)
    return res.writeHead(204).end()
  }
  if (req.method !== 'GET' || !objects.has(key)) return res.writeHead(404).end()
  const bytes = objects.get(key)
  if (key.startsWith('/classroom-test/uploads/')) {
    res.setHeader('Content-Disposition', 'attachment')
  }
  res.writeHead(200, {
    'Content-Type': 'application/pdf',
    'Content-Length': bytes.length,
  })
  res.end(bytes)
})
await new Promise((resolve, reject) => {
  storage.once('error', reject)
  storage.listen(0, host, resolve)
})
const settings = {
  endpoint: 'http://' + host + ':' + storage.address().port,
  bucket: 'classroom-test',
  accessKeyId: 'fixture',
  secretAccessKey: randomBytes(32).toString('hex'),
}
mock.module('../../dist/config/r2.js', {
  exports: { getR2Settings: () => settings },
})
const { app } = await import('../../dist/app.js')
app.listen(4000, host)
