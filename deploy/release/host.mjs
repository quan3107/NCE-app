// deploy/release/host.mjs coordinates a single host under the release lock.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { accessSync, constants, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const root = '/opt/nce/release/'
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

function checkInstallation() {
  for (const hook of hooks) accessSync(root + 'hooks/' + hook, constants.X_OK)
  accessSync(root + 'compose.sh', constants.X_OK)
}

function execute(stage, args) {
  const external = hooks.includes(stage)
  const program = external ? root + 'hooks/' + stage : root + 'compose.sh'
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
  writeFileSync(pending, args.join(' ') + '\n', { flag: 'wx', mode: 0o600 })
  function step(stage, extra = [], expected = '') {
    writeFileSync(dir + '/release.stage', attempt + ' ' + stage + '\n')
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
  writeFileSync(dir + '/release.stage', attempt + ' complete\n')
  writeFileSync(dir + '/release.current', args.join(' ') + '\n')
  unlinkSync(pending)
  return 'released ' + revision + '\n'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.getuid(), 0)
    assert.equal(process.argv.length, 2)
    process.stdout.write(release(readFileSync(0, 'utf8')))
  } catch {
    console.error('Release stopped. Check private host state before retrying.')
    process.exitCode = 1
  }
}
