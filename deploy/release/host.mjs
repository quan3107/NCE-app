// deploy/release/host.mjs coordinates a single host under the release lock.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  readSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const root = '/opt/nce/release'
const state = '/var/lib/nce'
const hooks = [
  'approve',
  'maintenance-on',
  'maintenance-check',
  'capture',
  'verify',
  'smoke',
  'maintenance-off',
]

export function readCommand(read = readSync) {
  // Exactly 202 ASCII bytes, with one byte reserved to catch excess input.
  const buffer = Buffer.alloc(203)
  let length = 0
  while (length < buffer.length) {
    const count = read(0, buffer, length, buffer.length - length, null)
    if (!count) break
    length += count
  }
  assert.equal(length, 202)
  return buffer.toString('utf8', 0, length)
}

export function checkInstallation(stat = lstatSync, installation = root, uid = 0) {
  const parents = installation === root ? ['/opt', '/opt/nce', state] : []
  for (const dir of [...parents, installation, installation + '/hooks']) {
    const info = stat(dir)
    assert.ok(info.isDirectory() && info.uid === uid && !(info.mode & 0o022))
  }
  for (const file of ['compose.sh', ...hooks.map((h) => 'hooks/' + h)]) {
    const info = stat(installation + '/' + file)
    assert.ok(
      info.isFile() &&
        info.uid === uid &&
        (info.mode & 0o100) !== 0 &&
        !(info.mode & 0o022),
    )
  }
}

function syncDirectory(dir) {
  const fd = openSync(dir, 'r')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

function replaceRecord(dir, name, data) {
  const path = dir + '/' + name
  const temporary = path + '.' + randomUUID()
  writeFileSync(temporary, data, { flag: 'wx', mode: 0o600, flush: true })
  renameSync(temporary, path)
  syncDirectory(dir)
}

export function execute(stage, args, installation = root) {
  const external = hooks.includes(stage)
  const program = external
    ? installation + '/hooks/' + stage
    : installation + '/compose.sh'
  return execFileSync(program, external ? args : [stage, ...args], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  })
}

export function release(command, dir = state, run = execute, check = checkInstallation) {
  // Treat even the forced command's input as untrusted across sudo.
  assert.match(
    command,
    /^release rehearsal [0-9a-f]{40} sha256:[0-9a-f]{64} sha256:[0-9a-f]{64}$/,
  )
  const [, , revision, api, owner] = command.split(' ')
  assert.notEqual(api, owner)
  check()
  const attempt = randomUUID()
  const args = [revision, api, owner, attempt]
  const pending = dir + '/release.pending'
  // Even after reboot, require operator reconciliation of an incomplete release.
  writeFileSync(pending, args.join(' ') + '\n', { flag: 'wx', mode: 0o600, flush: true })
  syncDirectory(dir)
  let index = 0
  function step(stage, extra = [], expected = '') {
    index += 1
    replaceRecord(dir, 'release.stage', [attempt, index, stage].join(' ') + '\n')
    assert.equal(run(stage, [...args, ...extra]), expected)
  }
  step('approve', [], command + '\n')
  step('preflight')
  step('maintenance-on')
  step('maintenance-check')
  step('drain')
  step('no-writers')
  // Challenge the backup provider only after the old writers have stopped.
  const challenge = randomUUID()
  step('capture', [challenge], 'captured ' + challenge + '\n')
  step('verify', [challenge], 'verified ' + challenge + '\n')
  step('maintenance-check')
  step('no-writers')
  step('migrate')
  step('probes')
  step('paused')
  step('maintenance-check')
  step('smoke')
  step('maintenance-check')
  step('resume')
  step('runner')
  // No automatic reopen in error handlers. The last step may have an
  // uncertain outcome if connectivity fails while the edge is changing.
  step('maintenance-off')
  replaceRecord(dir, 'release.current', args.join(' ') + '\n')
  replaceRecord(dir, 'release.stage', attempt + ' complete\n')
  unlinkSync(pending)
  syncDirectory(dir)
  return 'released ' + revision + '\n'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.getuid(), 0)
    assert.equal(process.argv.length, 2)
    process.stdout.write(release(readCommand()))
  } catch {
    console.error('Release stopped. Check private host state before retrying.')
    process.exitCode = 1
  }
}
