// deploy/release/compose.test.mjs exercises the real stage functions with local doubles.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execute, release } from './host.mjs'
import { stageFixture } from './rollback-fixture.mjs'

function stage(t, script, expected = true) {
  const record = mkdtempSync(join(tmpdir(), 'compose-test-'))
  t.after(() => rmSync(record, { recursive: true, force: true }))
  const result = spawnSync(
    'bash',
    [
      '-c',
      [
        'source deploy/release/compose.sh',
        'shopt -s inherit_errexit',
        'docker() { exit 99; }',
        'api_id() { echo container; }',
        'owner_image=synthetic; database_id=db; private_database_id() { echo db; }',
        'rehearsal_sql() { echo t; }',
        'rehearsal_compose() { echo "$*"; }',
        'rehearsal_docker() { echo "exited 0 false"; }',
        script,
      ].join('\n'),
    ],
    { encoding: 'utf8', env: { PATH: '/usr/bin:/bin', record } },
  )
  assert.notEqual(result.status, 99)
  assert.equal(result.status === 0, expected, result.stderr)
  return result.stdout.trim()
}

test('reject incomplete drains and outstanding writers', (t) => {
  assert.equal(stage(t, 'drain'), 'stop --timeout 120 api')
  stage(t, 'rehearsal_docker() { echo "exited 137 false"; }; drain', false)
  stage(t, 'rehearsal_sql() { echo f; }; migrate', false)
  stage(t, 'private_database_id() { echo wrong; }; no_writers', false)
  const sql = stage(
    t,
    'rehearsal_sql() { echo "$2" > "$record/query"; echo t; }; no_writers; head -100 "$record/query"',
  )
  for (const predicate of [
    "backend_type='autovacuum worker'",
    "backend_type='client backend'",
    "usename='postgres'",
    "client_addr='127.0.0.1'::inet",
    "application_name='pg_isready'",
    "coalesce(query,'')=''",
    "state IS NULL OR state='idle'",
    'backend_xid IS NULL AND backend_xmin IS NULL',
    'IS NOT TRUE',
    'pg_prepared_xacts',
    "state='active'",
  ])
    assert.ok(sql.includes(predicate))
  stage(t, 'sleep() { SECONDS=40; }; rehearsal_sql() { echo retry; }; no_writers', false)
  stage(
    t,
    'sleep() { :; }; rehearsal_sql() { if [[ -f $record/retry ]]; then echo t; else touch "$record/retry"; echo retry; fi; }; no_writers',
  )
  stage(
    t,
    'sleep() { touch "$record/retry"; }; rehearsal_sql() { if [[ -f $record/retry ]];then echo t;else echo blocked;fi; }; no_writers',
    false,
  )
})
test('bound complete adapter stages and apply SQL timeouts', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'stage-limit-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const script = join(dir, 'stalled.sh')
  writeFileSync(
    script,
    'operate() { [[ $1 == runner && $2 == revision ]] || exit 2; sleep 5; }\n',
  )
  const stalled = spawnSync(
    'bash',
    [
      '-c',
      'source deploy/release/compose.sh; stage_limit() { echo 0.2; }; bounded_stage "$1" runner revision',
      'test',
      script,
    ],
    { timeout: 3000 },
  )
  assert.equal(stalled.status, 124)
  assert.equal(
    stage(t, 'stage_limit runner; stage_limit migrate; stage_limit no-writers'),
    '180\n900\n45',
  )
  const result = spawnSync(
    'bash',
    [
      '-c',
      'source deploy/release/compose.sh; rehearsal_compose() { echo "$*"; }; rehearsal_sql -c "SELECT 1"',
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, 0)
  assert.match(
    result.stdout,
    /PGCONNECT_TIMEOUT=5 .*statement_timeout=60000 .*lock_timeout=5000/,
  )
})
test('require an approved pending plan and reject unrelated drift', (t) => {
  const check =
    'rehearsal_docker() { echo \'["CMD","pg_isready","-h","127.0.0.1","-U","postgres","-d","postgres"]\'; }; '
  stage(t, check.replace('"-d","postgres"', '"-d","nce"') + 'check_database_health_probe')
  stage(
    t,
    check.replace('"-d","postgres"', '"-d","unknown"') + 'check_database_health_probe',
    false,
  )
  stage(t, check + 'check_database_health_probe')
  const plan =
    check +
    'preflight_job() { case "$1" in prisma:status) echo "Following migrations have not yet been applied"; return 1;; prisma:diff*) return 2;; esac; }; preflight'
  stage(t, plan, false)
  stage(t, 'echo stale > "$record/approved"; ' + plan, false)
  // The installed schema can lack an index added by the reviewed migration.
  // Preflight must query only the catalog, leaving target probes to probes().
  stage(
    t,
    `
    (cd "$record"
      echo "Following migrations have not yet been applied" > status
      touch prisma:diff prisma:diff:reverse
      sha256sum status prisma:diff prisma:diff:reverse > approved)
    rehearsal_sql() { [[ $1 == -c && $2 == *pg_index* ]]; echo t; }
    ${plan}`,
  )
  stage(
    t,
    check + 'preflight_job() { true; }; rehearsal_sql() { echo f; }; preflight',
    false,
  )
  stage(
    t,
    check +
      'preflight_job() { if [[ $1 == prisma:diff ]]; then return 2; fi; }; preflight',
    false,
  )
  stage(t, check + 'preflight_job() { true; }; preflight')
})
test('run owner checks and all three probes before activation', (t) => {
  assert.equal(
    stage(t, 'rehearsal_job() { echo "$1"; }; migrate').split('\n').join(' '),
    'pgboss:install prisma:migrate:deploy seed:reference prisma:status prisma:migrations:verify:exact prisma:diff prisma:diff:reverse',
  )
  assert.equal(
    stage(
      t,
      'probes; stat -c %a "$record"/self-hosted-plans.*; head -1 "$record"/self-hosted-plans.*',
    ),
    't\nt\n600\nt',
  )
  stage(t, 'rehearsal_sql() { if [[ $# != 0 ]]; then echo t;fi; }; probes', false)
})
test('recreate without pulling dependencies and verify worker state', (t) => {
  const paused = 'NCE_WORKERS_PAUSED=true; check_api() { echo id; }; start_api'
  assert.match(stage(t, paused), /--no-deps .*--no-build --pull never --wait/)
  stage(t, 'rehearsal_sql() { echo f; }; ' + paused, false)
  const verify = `
 project=nce
 check_api() { echo id; }
 echo id > "$record/active"
 rehearsal_docker() {
   case "$*" in
    *IPAddress*) echo 172.30.0.2 ;;
    *StartedAt*) echo 2026-01-01T00:00:00Z ;;
    logs*) for ((j=0;j<workers;j++)); do echo '{"msg":"Job runner started"}'; done ;;
   esac
 }
 runner`
  for (const n of [0, 1, 2]) stage(t, 'workers=' + n + ';' + verify, n === 1)
  // A single slow poll consumes the entire budget. A second poll would pass.
  stage(
    t,
    'workers=1; sleep() { SECONDS=200; }; rehearsal_sql() { if ((SECONDS>=200));then echo t;else echo f;fi; }; ' +
      verify,
    false,
  )
})
test('only a successful external smoke hook permits active startup', (t) => {
  const revision = 'd'.repeat(40)
  const command = [
    'release',
    'rehearsal',
    revision,
    'sha256:' + 'a'.repeat(64),
    'sha256:' + 'b'.repeat(64),
  ].join(' ')
  for (const outcome of ['missing', 'failed', 'passed']) {
    const dir = mkdtempSync(join(tmpdir(), 'release-smoke-'))
    t.after(() => rmSync(dir, { recursive: true, force: true }))
    mkdirSync(join(dir, 'hooks'), { mode: 0o700 })
    if (outcome !== 'missing') {
      const exit = outcome === 'passed' ? 0 : 1
      writeFileSync(
        join(dir, 'hooks/smoke'),
        '#!/bin/sh\ntest "$#" = 4 || exit 2\nexit ' + exit + '\n',
        { mode: 0o700 },
      )
    }
    const events = []
    function dispatch(name, args) {
      if (name === 'approve') return command + '\n'
      if (name === 'stage') stageFixture(dir, args[3])
      if (name === 'capture') return 'captured ' + args[4] + '\n'
      if (name === 'verify') return 'verified ' + args[4] + '\n'
      if (name === 'paused' || name === 'resume') {
        events.push(name)
        const paused = name === 'paused' ? 'true' : 'false'
        const start = stage(
          t,
          'NCE_WORKERS_PAUSED=' + paused + '; check_api() { echo id; }; start_api',
        )
        assert.match(start, /up -d --no-deps --force-recreate/)
      }
      if (name === 'smoke') {
        events.push(name)
        return execute(name, args, dir)
      }
      if (name === 'runner' || name === 'maintenance-off') events.push(name)
      return ''
    }
    // Skip the real root installation check to exercise a hook disappearing
    // after preflight, once the API has already been started in paused mode.
    const activate = () => release(command, dir, dispatch, () => {})
    if (outcome === 'passed') {
      assert.equal(activate(), 'released ' + revision + '\n')
      assert.deepEqual(events, ['paused', 'smoke', 'resume', 'runner', 'maintenance-off'])
    } else {
      assert.throws(activate)
      assert.deepEqual(events, ['paused', 'smoke'])
    }
  }
})

test('validate the complete overlay offline without starting containers', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'overlay-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const files = [
    'deploy/compose.yaml',
    'deploy/tunnel/compose.yaml',
    'deploy/storage/compose.yaml',
    'deploy/release/compose.yaml',
  ]
  const env = {
    PATH: process.env.PATH,
    HOME: directory,
    NCE_REHEARSAL_DIR: directory,
    NCE_RELEASE_IMAGE: 'ghcr.io/quan3107/nce-app-api@sha256:' + 'a'.repeat(64),
    NCE_CONNECTOR_DIGEST: 'b'.repeat(64),
  }
  for (const key of 'NCE_RUNTIME_PASSWORD NCE_JOB_PASSWORD CORS_ALLOWED_ORIGINS GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET GOOGLE_REDIRECT_URI BREVO_API_KEY BREVO_SENDER_NAME BREVO_SENDER_EMAIL R2_ACCOUNT_ID R2_BUCKET'.split(
    ' ',
  ))
    env[key] = 'synthetic'
  for (const mode of [undefined, 'true', 'false']) {
    const check = spawnSync(
      'docker',
      [
        'compose',
        '--env-file',
        '/dev/null',
        ...files.flatMap((f) => ['-f', f]),
        'config',
        '--format',
        'json',
      ],
      { env: { ...env, NCE_WORKERS_PAUSED: mode }, encoding: 'utf8' },
    )
    if (!mode) {
      assert.notEqual(check.status, 0)
      continue
    }
    assert.equal(check.status, 0, check.stderr)
    const { api, postgres, cloudflared } = JSON.parse(check.stdout).services
    for (const service of [api, postgres]) {
      assert.deepEqual(service.logging, {
        driver: 'local',
        options: { 'max-size': '10m', 'max-file': '3' },
      })
    }
    assert.equal(cloudflared.logging.driver, 'none')
    assert.equal(api.image, env.NCE_RELEASE_IMAGE)
    assert.equal(api.environment.NCE_WORKERS_PAUSED, mode)
    assert.equal(api.environment.DIRECT_URL, undefined)
    assert.equal(api.ports, undefined)
    assert.equal(postgres.ports, undefined)
    assert.deepEqual(postgres.healthcheck.test.slice(-2), ['-d', 'postgres'])
  }
})
