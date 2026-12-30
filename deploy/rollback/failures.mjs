// deploy/rollback/failures.mjs drives real local failures with private controller state.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { release } from '../release/host.mjs'
import { stageFixture } from '../release/rollback-fixture.mjs'
import { verify } from '../release/retain.mjs'

const [api_image, owner_image] = process.argv.slice(2)
for (const id of [api_image, owner_image]) assert.match(id, /^sha256:[a-f0-9]{64}$/)
assert.notEqual(api_image, owner_image)
const project = 'nce-' + randomBytes(16).toString('hex')
const d = mkdtempSync('/tmp/nce-drill-')

// A failure is expected only after the lab has checked its exact cause.
// Suppress raw child output because settings and owner logs are private.
function lab(step) {
  execFileSync('/bin/bash', ['-c', 'source deploy/rollback/failure-lab.sh\n' + step], {
    env: {
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      project,
      d,
      api_image,
      owner_image,
    },
    stdio: 'ignore',
  })
}

function exercise(fault) {
  const dir = mkdtempSync(join(tmpdir(), 'nce-drill-'))
  try {
    let previous
    const command = [
      'release rehearsal',
      'a'.repeat(40),
      'sha256:' + 'b'.repeat(64),
      'sha256:' + 'c'.repeat(64),
    ].join(' ')
    const stages = []
    function run(stage, args) {
      stages.push(stage)
      if (stage === 'approve') return command + '\n'
      if (stage === 'stage') {
        stageFixture(dir, args[3])
        previous = readFileSync(join(dir, 'release.current'), 'utf8')
      }
      if (stage === 'capture' || stage === 'verify')
        return (stage === 'capture' ? 'captured ' : 'verified ') + args.at(-1) + '\n'
      if (stage === fault) {
        lab(stage === 'paused' ? 'unhealthy' : 'broken_migration')
      }
      return ''
    }
    const attempt = () => release(command, dir, run, () => {})
    assert.throws(attempt, (error) => error.status === (fault === 'paused' ? 42 : 43))
    for (const step of fault === 'migrate' ? ['probes', 'paused', 'smoke'] : ['smoke'])
      assert.ok(!stages.includes(step))
    assert.equal(stages.at(-1), fault)
    for (const step of ['maintenance-on', 'drain', 'no-writers', 'verify'])
      assert.ok(stages.includes(step))
    for (const step of ['resume', 'runner', 'maintenance-off'])
      assert.ok(!stages.includes(step))
    const read = (name) => readFileSync(join(dir, 'release.' + name), 'utf8')
    assert.equal(read('current'), previous)
    const id = read('pending').trim().split(' ').at(-1)
    assert.equal(verify(id, dir).attempt, id)
    assert.ok(
      read('stage').startsWith(id + ' ') && read('stage').endsWith(' ' + fault + '\n'),
    )
    assert.throws(attempt, { code: 'EEXIST' })
    console.log(fault + ' stopped, pending retained, no resume or reopen')
  } finally {
    rmSync(dir, { recursive: true })
  }
}

try {
  lab('prepare')
  try {
    lab('bootstrap')
    exercise('paused')
    exercise('migrate')
  } finally {
    lab('rehearsal_compose down --volumes --timeout 120')
  }
} finally {
  rmSync(d, { recursive: true })
}
