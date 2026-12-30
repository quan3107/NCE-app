// deploy/release/transport.mjs confines SSH to one noninteractive rehearsal request.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function parseCommand(command) {
  assert.match(
    command,
    /^release rehearsal [a-f0-9]{40} sha256:[a-f0-9]{64} sha256:[a-f0-9]{64}$/,
  )
  const [, , revision, api, owner] = command.split(' ')
  assert.notEqual(api, owner)
  return { revision, api, owner }
}

function execute(file, args, options) {
  return execFileSync(file, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    encoding: 'utf8',
    ...options,
  })
}

export function receive(env, run = execute) {
  assert.ok(!env.SSH_TTY)
  const command = env.SSH_ORIGINAL_COMMAND
  const { revision } = parseCommand(command)
  const result = run('/usr/bin/sudo', ['-n', '--', '/opt/nce/release/run'], {
    input: command,
    env: { PATH: '/usr/bin:/bin' },
  })
  assert.equal(result, 'released ' + revision + '\n')
  return result
}

function hostname(host) {
  assert.match(host, /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/)
  assert.ok(host.length <= 253)
  return host
}

export function send(env, run = execute) {
  const command = [
    'release',
    'rehearsal',
    env.REVISION,
    env.API_DIGEST,
    env.OWNER_DIGEST,
  ].join(' ')
  const { revision } = parseCommand(command)
  const host = hostname(env.NCE_SSH_HOST)
  // Access credentials cross the network before SSH verifies the key.
  assert.equal(host, hostname(env.NCE_APPROVED_SSH_HOST))
  assert.notEqual(host, hostname(env.NCE_API_HOST))
  assert.notEqual(host, hostname(env.NCE_FRONTEND_HOST))
  assert.match(
    env.NCE_SSH_HOST_KEY,
    /^ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI[A-Za-z0-9+/]{43}$/,
  )
  assert.ok(env.NCE_DEPLOY_KEY?.trim())
  assert.ok(
    env.TUNNEL_SERVICE_TOKEN_ID?.trim() && env.TUNNEL_SERVICE_TOKEN_SECRET?.trim(),
  )
  const dir = mkdtempSync(join(tmpdir(), 'nce-ssh-'))
  try {
    const key = join(dir, 'identity')
    const pins = join(dir, 'known_hosts')
    writeFileSync(key, env.NCE_DEPLOY_KEY.trim() + '\n', { mode: 0o600 })
    writeFileSync(pins, host + ' ' + env.NCE_SSH_HOST_KEY + '\n', { mode: 0o600 })
    const result = run(
      '/usr/bin/ssh',
      [
        '-T',
        '-n',
        '-F',
        '/dev/null',
        '-i',
        key,
        '-o',
        'BatchMode=yes',
        '-o',
        'IdentitiesOnly=yes',
        '-o',
        'IdentityAgent=none',
        '-o',
        'ClearAllForwardings=yes',
        '-o',
        'StrictHostKeyChecking=yes',
        '-o',
        'GlobalKnownHostsFile=/dev/null',
        '-o',
        'UserKnownHostsFile=' + pins,
        '-o',
        'ConnectTimeout=30',
        '-o',
        'ServerAliveInterval=30',
        '-o',
        'ServerAliveCountMax=3',
        '-o',
        'ProxyCommand=cloudflared access ssh --hostname %h',
        'nce-release@' + host,
        command,
      ],
      {
        env: {
          PATH: env.PATH,
          HOME: dir,
          TUNNEL_SERVICE_TOKEN_ID: env.TUNNEL_SERVICE_TOKEN_ID,
          TUNNEL_SERVICE_TOKEN_SECRET: env.TUNNEL_SERVICE_TOKEN_SECRET,
        },
      },
    )
    assert.equal(result, 'released ' + revision + '\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.argv.length, 3)
    if (process.argv[2] === 'receive') process.stdout.write(receive(process.env))
    else {
      assert.equal(process.argv[2], 'send')
      send(process.env)
    }
  } catch {
    console.error('Restricted release transport failed')
    process.exitCode = 1
  }
}
