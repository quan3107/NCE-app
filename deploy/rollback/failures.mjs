// deploy/rollback/failures.mjs exercises the controller without host privileges or provider access.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { release } from '../release/host.mjs'

function docker(...args) {
  return execFileSync('docker', ['--context', 'default', ...args], {
    encoding: 'utf8',
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim()
}

assert.equal(
  docker('context', 'inspect', 'default', '--format', '{{.Endpoints.docker.Host}}'),
  'unix:///var/run/docker.sock',
)
const image = process.argv[2]
assert.match(image, /^sha256:[a-f0-9]{64}$/)
const config = JSON.parse(
  docker(
    'compose',
    '--env-file',
    '/dev/null',
    '-f',
    'deploy/compose.yaml',
    'config',
    '--no-interpolate',
    '--format',
    'json',
  ),
)
const [kind, ...health] = config.services.api.healthcheck.test
assert.equal(kind, 'CMD')

// Serve the same body with two statuses, then run the checked-in health command.
// Observe both the request and the response so a connection error cannot count.
function probe(status) {
  const result = docker(
    'run',
    '--pull=never',
    '--rm',
    '--network',
    'none',
    '--read-only',
    image,
    'node',
    '-e',
    `
    const server=require('node:http').createServer((req,res)=>{
      if (req.url!='/health') process.exit(2)
      res.writeHead(${status})
      res.end('{"ok":true}',()=>console.log('served ${status}'))
    })
    server.listen(4000,'127.0.0.1',()=>{
      const [cmd,...args]=JSON.parse(process.argv[1])
      require('node:child_process').spawn(cmd,args).on('exit',code=>{
        console.log('exit '+code)
        server.close()
      })
    })
  `,
    JSON.stringify(health),
  )
  if (result === 'served 503\nexit 1') throw new Error('API failed readiness')
  assert.equal(result, 'served 200\nexit 0')
}

function failedMigration() {
  const db = docker(
    'run',
    '--rm',
    '-d',
    '--pull=never',
    '--network',
    'none',
    '--tmpfs',
    '/var/lib/postgresql/data',
    '-e',
    'POSTGRES_HOST_AUTH_METHOD=trust',
    'postgres:17',
    '-c',
    'listen_addresses=',
  )
  assert.match(db, /^[0-9a-f]{64}$/)
  try {
    docker(
      'exec',
      db,
      'sh',
      '-ec',
      'until pg_isready -q -U postgres && test "$(head -1 "$PGDATA/postmaster.pid")" = 1; do sleep 0.2; done',
    )
    const sql = (query) =>
      docker(
        'exec',
        db,
        'psql',
        '-XqAt',
        '-U',
        'postgres',
        '-v',
        'ON_ERROR_STOP=1',
        '-c',
        query,
      )
    assert.equal(sql("SELECT current_setting('server_version_num')::int / 10000"), '17')
    sql('CREATE TABLE marker (id int PRIMARY KEY); INSERT INTO marker VALUES (1)')
    try {
      sql(
        'BEGIN; ALTER TABLE marker ADD COLUMN missing int; INSERT INTO marker VALUES (1); COMMIT',
      )
    } catch (error) {
      assert.equal(sql('SELECT row_to_json(m) FROM marker m'), '{"id":1}')
      throw error
    }
  } finally {
    docker('rm', '-f', db)
  }
}

function exercise(fault) {
  const dir = mkdtempSync(join(tmpdir(), 'nce-drill-'))
  try {
    const previous = 'previous verified pair\n'
    writeFileSync(join(dir, 'release.current'), previous)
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
      if (stage === 'capture' || stage === 'verify')
        return (stage === 'capture' ? 'captured ' : 'verified ') + args.at(-1) + '\n'
      if (stage === fault) {
        if (stage === 'paused') probe(503)
        else failedMigration()
      }
      return ''
    }
    const attempt = () => release(command, dir, run, () => {})
    assert.throws(attempt, (error) =>
      fault === 'paused'
        ? error.message === 'API failed readiness'
        : error.status === 1 && /duplicate key/.test(error.stderr),
    )
    assert.equal(stages.at(-1), fault)
    for (const step of ['maintenance-on', 'drain', 'no-writers', 'verify'])
      assert.ok(stages.includes(step))
    for (const step of ['resume', 'runner', 'maintenance-off'])
      assert.ok(!stages.includes(step))
    const read = (name) => readFileSync(join(dir, 'release.' + name), 'utf8')
    assert.equal(read('current'), previous)
    const id = read('pending').trim().split(' ').at(-1)
    assert.ok(
      read('stage').startsWith(id + ' ') && read('stage').endsWith(' ' + fault + '\n'),
    )
    assert.throws(attempt, { code: 'EEXIST' })
    console.log(fault + ' stopped, pending retained, no resume or reopen')
  } finally {
    rmSync(dir, { recursive: true })
  }
}
probe(200)
exercise('paused')
exercise('migrate')
