// deploy/release/host.test.mjs verifies sequencing and refusal without root or Docker.
import { test } from 'node:test'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  existsSync,
  writeFileSync,
  mkdirSync,
  symlinkSync,
  chmodSync,
  unlinkSync,
} from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { checkInstallation, release, execute } from './host.mjs'
import { stageFixture } from './rollback-fixture.mjs'
import { verify } from './retain.mjs'

const revision = 'a'.repeat(40)
const command =
  'release rehearsal ' +
  revision +
  ' sha256:' +
  'b'.repeat(64) +
  ' sha256:' +
  'c'.repeat(64)
const stages =
  'approve stage preflight maintenance-on maintenance-check drain no-writers capture verify maintenance-check no-writers migrate probes paused maintenance-check smoke maintenance-check resume runner maintenance-off'.split(
    ' ',
  )
const reader = [
  '--input-type=module',
  '-e',
  `import {readCommand} from '${new URL('./host.mjs', import.meta.url)}'
try { process.stdout.write(readCommand(200)) } catch(error) {process.exitCode=error.code==='ETIMEDOUT'?2:1}`,
]
test('bound privileged input to one exact command', () => {
  const read = (input) =>
    execFileSync(process.execPath, reader, { input, encoding: 'utf8' })
  assert.equal(read(command), command)
  assert.throws(() => read(command + 'x'.repeat(1000)))
  assert.throws(() => read(command.slice(1)))
})
test(
  'a stalled pipe cannot hold the release lock indefinitely',
  { timeout: 4000 },
  async (t) => {
    const { dir } = fixture(t)
    const lock = dir + '/lock'
    for (const stalled of ['', command]) {
      const child = spawn('/usr/bin/flock', [
        '-n',
        '-F',
        lock,
        process.execPath,
        ...reader,
      ])
      child.stdin.write(stalled)
      const [code] = await once(child, 'exit')
      assert.equal(code, 2)
      execFileSync('/usr/bin/flock', ['-n', lock, 'true'])
    }
    const complete = spawn(process.execPath, reader)
    complete.stdin.write(command.slice(0, 20))
    complete.stdin.end(command.slice(20))
    const [code] = await once(complete, 'exit')
    assert.equal(code, 0)
  },
)

test('reject writable, non-root and non-regular hook entries', () => {
  const file = { uid: 0, mode: 0o755, isFile: () => true, isDirectory: () => true }
  checkInstallation(() => file)
  for (const unsafe of [
    { uid: 1000 },
    { mode: 0o777 },
    { mode: 0o644 },
    { isFile: () => false },
  ]) {
    assert.throws(() =>
      checkInstallation((path) =>
        path.endsWith('/hooks/smoke') ? { ...file, ...unsafe } : file,
      ),
    )
  }
})

test('dispatch local stages and external checks with distinct argument lists', (t) => {
  const { dir } = fixture(t)
  mkdirSync(dir + '/hooks', { mode: 0o700 })
  const args = [revision, 'api', 'owner', 'attempt']
  writeFileSync(
    dir + '/compose.sh',
    '#!/bin/sh\ntest "$#" = 5 && test "$1" = preflight && test "$5" = attempt\n',
    { mode: 0o700 },
  )
  writeFileSync(
    dir + '/hooks/smoke',
    '#!/bin/sh\ntest "$#" = 4 && test "$4" = attempt\n',
    { mode: 0o700 },
  )
  assert.equal(execute('preflight', args, dir), '')
  assert.equal(execute('smoke', args, dir), '')
  assert.throws(() => execute('drain', args, dir))
  assert.throws(() => execute('approve', args, dir))
})

test('inspect real adapters and reject unsafe replacements before marking pending', (t) => {
  const { dir, run, calls } = fixture(t)
  mkdirSync(dir + '/hooks', { mode: 0o700 })
  for (const file of [
    'compose.sh',
    ...'approve stage maintenance-on maintenance-check capture verify smoke maintenance-off'
      .split(' ')
      .map((h) => 'hooks/' + h),
  ]) {
    writeFileSync(dir + '/' + file, '#!/bin/sh\nprintf "%s" "$*"\n', { mode: 0o700 })
  }
  const check = () => checkInstallation(undefined, dir, process.getuid())
  check()
  const args = [revision, 'api', 'owner', 'attempt', 'challenge']
  assert.equal(execute('capture', args, dir), args.join(' '))
  const path = dir + '/hooks/verify'
  function refuse() {
    assert.throws(() => release(command, dir, run, check))
    assert.deepEqual(calls, [])
    assert.ok(!existsSync(dir + '/release.pending'))
  }
  chmodSync(path, 0o722)
  refuse()
  unlinkSync(path)
  symlinkSync(dir + '/compose.sh', path)
  refuse()
  unlinkSync(path)
  mkdirSync(path)
  refuse()
})

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'host-test-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const calls = []
  let challenge
  function run(stage, args) {
    calls.push(stage)
    assert.equal('release rehearsal ' + args.slice(0, 3).join(' '), command)
    if (stage === 'approve') return command + '\n'
    if (stage === 'stage') stageFixture(dir, args[3])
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

test('invalid rollback evidence blocks preflight and maintenance with custom adapters', (t) => {
  for (const fault of ['missing', 'stale', 'malformed']) {
    const { dir, run, calls } = fixture(t)
    let id
    assert.throws(
      () =>
        release(
          command,
          dir,
          (stage, args) => {
            const result = run(stage, args)
            if (stage === 'stage') {
              id = args[3]
              const pages = join(dir, id, 'rollback', 'pages')
              if (fault === 'missing') unlinkSync(pages)
              if (fault === 'stale')
                writeFileSync(
                  pages,
                  readFileSync(pages, 'utf8').replace('app-', 'wrong-'),
                )
              if (fault === 'malformed') writeFileSync(pages, 'invalid')
            }
            return result
          },
          () => {},
        ),
      { code: fault === 'missing' ? 'ENOENT' : 'ERR_ASSERTION' },
    )
    assert.deepEqual(calls, ['approve', 'stage'])
    assert.ok(existsSync(join(dir, 'release.pending')))
    assert.ok(!existsSync(join(dir, id, 'previous.json')))
  }
})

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
test('denied replay leaves the next approved request available', (t) => {
  const { dir, run } = fixture(t)
  const check = () => {}
  release(command, dir, run, check)
  const first = readFileSync(join(dir, 'release.current'), 'utf8')
    .trim()
    .split(' ')
    .at(-1)
  const inventory = join(dir, first, 'previous.json')
  const retained = readFileSync(inventory)
  const before = readFileSync(dir + '/release.stage', 'utf8')
  assert.throws(
    () =>
      release(
        command,
        dir,
        () => {
          throw Error('replay')
        },
        check,
      ),
    /replay/,
  )
  assert.equal(readFileSync(dir + '/release.stage', 'utf8'), before)
  assert.ok(!existsSync(dir + '/release.pending'))
  assert.equal(release(command, dir, run, check), 'released ' + revision + '\n')
  assert.deepEqual(readFileSync(inventory), retained)
  assert.equal(verify(first, dir).attempt, first)
  const second = readFileSync(join(dir, 'release.current'), 'utf8')
    .trim()
    .split(' ')
    .at(-1)
  assert.notEqual(first, second)
  assert.equal(
    JSON.parse(readFileSync(join(dir, second, 'previous.json'), 'utf8')).previous.attempt,
    first,
  )
})
test('stop at every failure and reject blind retries even after disconnect', (t) => {
  for (let index = 1; index < stages.length; index++) {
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
    const record = readFileSync(dir + '/release.stage', 'utf8')
      .trim()
      .split(' ')
    assert.deepEqual(record.slice(1), [String(index + 1), stages[index]])
    assert.ok(
      readFileSync(join(dir, 'release.current'), 'utf8').startsWith('d'.repeat(40) + ' '),
    )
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
