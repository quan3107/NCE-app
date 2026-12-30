// deploy/release/transport.test.mjs tests both ends with no SSH, sudo or Access calls.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync, existsSync } from 'node:fs'
import { send, receive } from './transport.mjs'

const env = {
  REVISION: 'c'.repeat(40),
  API_DIGEST: 'sha256:' + 'a'.repeat(64),
  OWNER_DIGEST: 'sha256:' + 'b'.repeat(64),
  NCE_API_HOST: 'api.example.test',
  NCE_SSH_HOST: 'ssh.example.test',
  NCE_APPROVED_SSH_HOST: 'ssh.example.test',
  NCE_FRONTEND_HOST: 'app.example.test',
  NCE_SSH_HOST_KEY: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + 'a'.repeat(43),
  NCE_DEPLOY_KEY: 'synthetic',
  TUNNEL_SERVICE_TOKEN_ID: 'test-id',
  TUNNEL_SERVICE_TOKEN_SECRET: 'test-secret',
}
const command = [
  'release',
  'rehearsal',
  env.REVISION,
  env.API_DIGEST,
  env.OWNER_DIGEST,
].join(' ')
const ack = 'released ' + env.REVISION + '\n'

test('pin a single host and restrict both execution environments', () => {
  let dir
  send(env, (bin, args, options) => {
    assert.equal(bin, '/usr/bin/ssh')
    assert.equal(args.at(-1), command)
    assert.equal(args.at(-2), 'nce-release@ssh.example.test')
    assert.ok(
      args.includes('StrictHostKeyChecking=yes') &&
        args.includes('ClearAllForwardings=yes'),
    )
    dir = options.env.HOME
    assert.equal(statSync(dir + '/identity').mode & 0o777, 0o600)
    assert.equal(
      readFileSync(dir + '/known_hosts', 'utf8'),
      env.NCE_SSH_HOST + ' ' + env.NCE_SSH_HOST_KEY + '\n',
    )
    assert.ok(!args.join(' ').includes(env.TUNNEL_SERVICE_TOKEN_SECRET))
    assert.equal(options.env.NCE_DEPLOY_KEY, undefined)
    return receive({ SSH_ORIGINAL_COMMAND: args.at(-1) }, (file, argv, opts) => {
      assert.equal(file, '/usr/bin/sudo')
      assert.deepEqual(argv, ['-n', '--', '/opt/nce/release/run'])
      assert.deepEqual(Object.keys(opts.env), ['PATH'])
      assert.equal(opts.input, command)
      return ack
    })
  })
  assert.ok(!existsSync(dir))
})
test('deny unsafe destinations, incomplete credentials and unexpected output', () => {
  let calls = 0
  for (const overrides of [
    { NCE_SSH_HOST: env.NCE_API_HOST },
    { NCE_SSH_HOST: env.NCE_FRONTEND_HOST },
    { NCE_SSH_HOST: 'unrelated.example.test' },
    { NCE_APPROVED_SSH_HOST: '' },
    { NCE_SSH_HOST: env.NCE_FRONTEND_HOST, NCE_APPROVED_SSH_HOST: env.NCE_FRONTEND_HOST },
    { NCE_SSH_HOST: '-oX.test' },
    { NCE_SSH_HOST_KEY: env.NCE_SSH_HOST_KEY + '\n*' },
    { TUNNEL_SERVICE_TOKEN_SECRET: '' },
    { OWNER_DIGEST: env.API_DIGEST },
  ]) {
    assert.throws(() => send({ ...env, ...overrides }, () => calls++))
  }
  assert.equal(calls, 0)
  assert.throws(() => send(env, () => ''))
  assert.throws(() => receive({ SSH_ORIGINAL_COMMAND: command }, () => ack + 'extra'))
})
test('reject shell and TTY requests before privilege transition', () => {
  let calls = 0
  for (const value of [
    '',
    command + ';id',
    command + '\n',
    command.replace('rehearsal', 'prod'),
    command.slice(0, -1),
    command,
  ]) {
    assert.throws(() =>
      receive(
        { SSH_ORIGINAL_COMMAND: value, SSH_TTY: value === command ? 'tty' : '' },
        () => calls++,
      ),
    )
  }
  assert.equal(calls, 0)
})
