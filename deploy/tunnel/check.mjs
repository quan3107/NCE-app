/**
 * deploy/tunnel/check.mjs renders synthetic Compose inputs only. Verify the
 * isolated baseline and the overlay without starting containers or a tunnel.
 */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const digest = 'a'.repeat(64)
const root = '/tmp/nce-synthetic-only'

function render(overlay, pin, storage = false, bucket = 'rehearsal-test') {
  return spawnSync(
    'docker',
    [
      '--context',
      'default',
      'compose',
      '--env-file',
      '/dev/null',
      '--project-name',
      'nce-synthetic',
      '-f',
      'deploy/compose.yaml',
      ...(overlay ? ['-f', 'deploy/tunnel/compose.yaml'] : []),
      ...(storage ? ['-f', 'deploy/storage/compose.yaml'] : []),
      'config',
      '--format',
      'json',
    ],
    {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      encoding: 'utf8',
      env: {
        HOME: process.env.HOME,
        PATH: process.env.PATH,
        NCE_REHEARSAL_DIR: root,
        NCE_RUNTIME_PASSWORD: 'synthetic-one',
        NCE_JOB_PASSWORD: 'synthetic-two',
        CORS_ALLOWED_ORIGINS: 'https://app.example.test',
        GOOGLE_CLIENT_ID: 'synthetic',
        GOOGLE_CLIENT_SECRET: 'synthetic',
        GOOGLE_REDIRECT_URI: 'https://api.example.test/api/v1/auth/google/callback',
        BREVO_API_KEY: 'synthetic',
        BREVO_SENDER_NAME: 'Tester',
        BREVO_SENDER_EMAIL: 'sender@example.test',
        NCE_CONNECTOR_DIGEST: pin,
        ...(storage ? { R2_ACCOUNT_ID: 'a'.repeat(32), R2_BUCKET: bucket } : {}),
      },
    },
  )
}

function config(overlay, storage = false) {
  const result = render(overlay, overlay ? digest : undefined, storage)
  assert.ifError(result.error)
  assert.equal(result.status, 0, result.stderr)
  const model = JSON.parse(result.stdout)
  assert.equal(model.networks.default.internal, true)
  assert.deepEqual(Object.keys(model.services.postgres.networks), ['default'])
  for (const service of Object.values(model.services)) {
    assert.ok(!service.ports?.length && !service.network_mode && !service.privileged)
  }
  return model
}

const offline = config(false)
assert.deepEqual(Object.keys(offline.services).sort(), ['api', 'postgres'])
assert.deepEqual(Object.keys(offline.services.api.networks), ['default'])
assert.equal(offline.services.api.environment.TRUST_PROXY, undefined)

const missing = render(true)
assert.notEqual(missing.status, 0)
assert.match(missing.stderr, /NCE_CONNECTOR_DIGEST/)

const hosted = config(true)
const { api, cloudflared } = hosted.services
assert.deepEqual(hosted.services.postgres, offline.services.postgres)
assert.deepEqual(Object.keys(api.networks).sort(), ['api_egress', 'default', 'ingress'])
assert.deepEqual(Object.keys(cloudflared.networks).sort(), ['ingress', 'tunnel_egress'])
assert.equal(hosted.networks.ingress.internal, true)
assert.equal(hosted.networks.ingress.ipam.config[0].subnet, '172.30.78.0/29')
assert.equal(api.networks.ingress.ipv4_address, '172.30.78.3')
assert.equal(cloudflared.networks.ingress.ipv4_address, '172.30.78.2')
assert.equal(api.environment.TRUST_PROXY, cloudflared.networks.ingress.ipv4_address)
assert.ok(!hosted.networks.tunnel_egress.internal)
assert.equal(cloudflared.restart, 'unless-stopped')
assert.equal(cloudflared.depends_on.api.condition, 'service_healthy')
assert.equal(cloudflared.image, 'cloudflare/cloudflared@sha256:' + digest)
assert.equal(cloudflared.logging.driver, 'none')
assert.equal(cloudflared.read_only, true)
assert.equal(cloudflared.user, '65532:65532')
assert.deepEqual(cloudflared.cap_drop, ['ALL'])
assert.ok(!cloudflared.environment && !cloudflared.volumes?.length)
assert.deepEqual(cloudflared.command, [
  'tunnel',
  '--no-autoupdate',
  '--loglevel',
  'fatal',
  '--metrics',
  '127.0.0.1:2000',
  'run',
  '--token-file',
  '/run/secrets/tunnel_token',
])
assert.equal(hosted.secrets.tunnel_token.file, root + '/tunnel_token')
assert.deepEqual(
  cloudflared.secrets.map((secret) => secret.source),
  ['tunnel_token'],
)
assert.deepEqual(api.secrets, offline.services.api.secrets)

const storage = config(true, true)
assert.notEqual(render(true, digest, true, '').status, 0)
assert.deepEqual(storage.services.postgres, hosted.services.postgres)
assert.deepEqual(storage.services.cloudflared, cloudflared)
assert.deepEqual(storage.services.api.networks, api.networks)
assert.equal(storage.services.api.environment.R2_BUCKET, 'rehearsal-test')
for (const name of ['R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) {
  const source = name.toLowerCase()
  for (const model of [offline, hosted, storage]) {
    assert.equal(model.services.api.environment[name], undefined)
    if (model !== storage) assert.equal(model.secrets[source], undefined)
  }
  assert.equal(storage.secrets[source].file, root + '/' + source)
  const mount = storage.services.api.secrets.find((secret) => secret.source === source)
  assert.equal(mount.target, '/run/secrets/' + source)
  assert.equal(storage.services.api.environment[name + '_FILE'], mount.target)
}
console.log('Offline, tunnel and storage Compose checks passed with synthetic inputs')
