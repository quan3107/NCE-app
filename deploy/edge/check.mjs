/**
 * deploy/edge/check.mjs checks the synthetic gate and prints sample Cloudflare
 * expressions. No account, network, configuration or real addresses are used.
 */
import assert from 'node:assert/strict'

const app = 'app.example.test'
const api = 'api.example.test'
const tester = '192.0.2.10'
const runner = '198.51.100.20'
const monitor = '203.0.113.30'
const outside = '192.0.2.40'

// Use one set of conditions for the rendered rule and local truth table.
// Only the two dedicated hosts and their trailing-dot forms are in scope.
const hosts = [app, api, app + '.', api + '.']
const approved = [tester, runner]
const visitor = {
  expression: 'ip.src in {' + approved.join(' ') + '}',
  matches: (req) => approved.includes(req.ip),
}
const health = {
  expression: `(ip.src eq ${monitor} and lower(http.host) eq "${api}" and http.request.method eq "GET" and raw.http.request.uri eq "/health" and http.request.uri eq "/health")`,
  matches: (req) =>
    req.ip === monitor &&
    req.host === api &&
    req.method === 'GET' &&
    req.raw === '/health' &&
    req.uri === '/health',
}
const secure = {
  expression: '(ssl and cf.edge.server_port eq 443)',
  matches: (req) => req.ssl && req.port === 443,
}

function blocked(input) {
  const req = { ...input, host: input.host.toLowerCase() }
  return (
    hosts.includes(req.host) &&
    !(secure.matches(req) && (visitor.matches(req) || health.matches(req)))
  )
}

const base = {
  host: api,
  ip: outside,
  method: 'GET',
  uri: '/health',
  raw: '/health',
  ssl: true,
  port: 443,
}
const routes = [
  ['GET', '/health'],
  ['HEAD', '/health'],
  ['POST', '/health'],
  ['GET', '/health/'],
  ['GET', '/health?probe=1'],
  ['GET', '/'],
  ['POST', '/api/v1/auth/register'],
  ['OPTIONS', '/api/v1/me'],
  ['GET', '/api/v1/auth/google/callback'],
  ['GET', '/api/v1/courses/demo/nce-assets/content/audio'],
]

for (const host of hosts) {
  for (const [method, path] of routes) {
    const req = { ...base, host, method, raw: path, uri: path }
    for (const ip of [tester, runner]) {
      assert.equal(blocked({ ...req, ip }), false)
      assert.equal(blocked({ ...req, ip, ssl: false }), true)
      assert.equal(blocked({ ...req, ip, port: 8443 }), true)
    }
    assert.equal(blocked(req), true)
    const exception = host === api && method === 'GET' && path === '/health'
    assert.equal(blocked({ ...req, ip: monitor }), !exception)
  }
}
assert.equal(blocked({ ...base, host: app.toUpperCase() }), true)
assert.equal(blocked({ ...base, ip: '2001:db8::10' }), true)
assert.equal(blocked({ ...base, ip: monitor, raw: '/other/../health' }), true)
assert.equal(blocked({ ...base, ip: monitor, uri: '/api/v1/me' }), true)
assert.equal(blocked({ ...base, ip: monitor, ssl: false }), true)
assert.equal(blocked({ ...base, host: 'unrelated.example.test' }), false)

const scope =
  'lower(http.host) in {' + hosts.map((name) => JSON.stringify(name)).join(' ') + '}'
console.log('Synthetic policy checks passed. Example WAF Block expression')
console.log(
  `(${scope} and not (${secure.expression} and (${visitor.expression} or ${health.expression})))`,
)
console.log('Example Cache Rule for Bypass cache')
console.log(`lower(http.host) in {"${api}" "${api}."}`)
