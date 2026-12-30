// deploy/release/host.test.mjs verifies sequencing and refusal without root or Docker.
import { test } from 'node:test'
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { release } from './host.mjs'

const revision = 'a'.repeat(40)
const command =
  'release rehearsal ' +
  revision +
  ' sha256:' +
  'b'.repeat(64) +
  ' sha256:' +
  'c'.repeat(64)
const stages =
  'approve preflight maintenance-on maintenance-check drain no-writers capture verify maintenance-check no-writers migrate probes paused maintenance-check smoke maintenance-check resume runner maintenance-off'.split(
    ' ',
  )
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'host-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const calls = []
  let challenge
  function run(stage, args) {
    calls.push(stage)
    assert.equal('release rehearsal ' + args.slice(0, 3).join(' '), command)
    if (stage === 'approve') return command + '\n'
    if (stage === 'capture') {
      challenge = args[4]
      assert.ok(challenge && challenge !== args[3])
      return 'captured ' + challenge + '\n'
    }
    if (stage === 'verify') {
      assert.equal(args[4], challenge)
      return 'verified ' + challenge + '\n'
    }
    return ''
  }
  return { dir, calls, run }
}

test('serialize, gate recovery and record only the verified release', (t) => {
  const { dir, calls, run } = fixture(t)
  const result = release(
    command,
    dir,
    (stage, args) => {
      if (stage === 'drain')
        assert.throws(() => release(command, dir, run, () => {}), { code: 'EEXIST' })
      return run(stage, args)
    },
    () => {},
  )
  assert.deepEqual(calls, stages)
  assert.equal(result, 'released ' + revision + '\n')
  assert.ok(!existsSync(dir + '/release.pending'))
  assert.ok(readFileSync(dir + '/release.current', 'utf8').startsWith(revision + ' '))
})
test('stop at every failure and reject blind retries even after disconnect', (t) => {
  for (let index = 0; index < stages.length; index++) {
    const { dir, calls, run } = fixture(t)
    assert.throws(
      () =>
        release(
          command,
          dir,
          (stage, args) => {
            const reply = run(stage, args)
            if (calls.length === index + 1) throw new Error('interrupted')
            return reply
          },
          () => {},
        ),
      /interrupted/,
    )
    assert.throws(() => release(command, dir, run, () => {}), { code: 'EEXIST' })
    assert.deepEqual(calls, stages.slice(0, index + 1))
    assert.ok(!existsSync(dir + '/release.current'))
  }
})
test('reject unbound approvals and stale backup evidence', (t) => {
  for (const bad of ['approve', 'capture', 'verify']) {
    const { dir, calls, run } = fixture(t)
    assert.throws(() =>
      release(
        command,
        dir,
        (stage, args) => (stage === bad ? 'stale\n' : run(stage, args)),
        () => {},
      ),
    )
    assert.ok(!calls.includes('migrate'))
  }
})
test('reject malformed input and missing prerequisites before any action', (t) => {
  const { dir, calls, run } = fixture(t)
  assert.throws(() => release(command + '\n', dir, run, () => {}))
  assert.throws(() =>
    release(command, dir, run, () => {
      throw Error('missing hook')
    }),
  )
  assert.deepEqual(calls, [])
  assert.ok(!existsSync(dir + '/release.pending'))
})
