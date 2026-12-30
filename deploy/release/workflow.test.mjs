// deploy/release/workflow.test.mjs runs the workflow handoffs without network or root.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { authorized } from './approval.mjs'
import { approved } from './ci-gate.mjs'
import { publish } from './images.mjs'
import { send, receive } from './transport.mjs'
import { release } from './host.mjs'
import { stageFixture } from './rollback-fixture.mjs'

test('protect both jobs and recheck approvals before each side effect', () => {
  const yaml = readFileSync(
    new URL('../../.github/workflows/rehearsal.yml', import.meta.url),
    'utf8',
  )
  const publishJob = yaml.split('\n  publish:\n')[1].split('\n  deploy:\n')[0]
  const deployJob = yaml.split('\n  deploy:\n')[1].split('\n  report:\n')[0]
  assert.match(publishJob, /needs: verify\s+environment: rehearsal-publish\n/)
  assert.match(deployJob, /needs: \[verify, publish\][\s\S]+environment: rehearsal\n/)
  assert.match(
    publishJob,
    /id: images[\s\S]+node deploy\/release\/approval\.mjs[\s\S]+docker login[\s\S]+node deploy\/release\/images\.mjs/,
  )
  assert.match(
    deployJob,
    /run: node deploy\/release\/approval\.mjs\s+- name:[\s\S]+run: node deploy\/release\/transport\.mjs send/,
  )
})

test('bind publication to activation and withhold acknowledgment on failed smoke', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'workflow-test-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const revision = '1'.repeat(40)
  const env = {
    REVISION: revision,
    GITHUB_SHA: revision,
    GITHUB_EVENT_NAME: 'workflow_dispatch',
    GITHUB_REF: 'refs/heads/main',
    GITHUB_JOB: 'publish',
    TARGET: 'rehearsal',
    GITHUB_REPOSITORY: 'quan3107/NCE-app',
    GITHUB_OUTPUT: join(dir, 'out'),
    GITHUB_RUN_ID: '234',
    GITHUB_RUN_ATTEMPT: '1',
    NCE_ENABLED: 'true',
    NCE_APPROVED_SSH_HOST: 'ssh.example.test',
    NCE_SSH_HOST: 'ssh.example.test',
    NCE_API_HOST: 'api.example.test',
    NCE_FRONTEND_HOST: 'app.example.test',
    NCE_DEPLOY_KEY: 'local',
    NCE_SSH_HOST_KEY: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI' + 'a'.repeat(43),
    TUNNEL_SERVICE_TOKEN_ID: 'local',
    TUNNEL_SERVICE_TOKEN_SECRET: 'local',
  }
  const review = (name) => ({
    state: 'approved',
    environments: [{ name }],
    user: { login: 'reviewer' },
  })
  const history = [review('rehearsal-publish')]
  let head = revision
  const success = {
    head_sha: revision,
    run_attempt: 1,
    status: 'completed',
    conclusion: 'success',
  }
  const run = {
    ...success,
    id: 31,
    event: 'push',
    head_repository: { full_name: env.GITHUB_REPOSITORY },
    head_branch: 'main',
    path: '.github/workflows/ci.yml',
  }
  const jobs = [
    'Dependency audits and OpenAPI',
    'Frontend component tests',
    'Frontend install, lint, test, and build',
    'Backend lint and unit tests',
    'Backend build and database tests',
    'Backend build and browser tests',
  ].map((name) => ({ ...success, name }))
  function github(path) {
    if (path === '/git/ref/heads/main') return { object: { sha: head } }
    if (path === '/actions/runs/31/jobs?filter=latest&per_page=100')
      return { total_count: jobs.length, jobs }
    assert.equal(
      path,
      '/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=' +
        revision +
        '&per_page=2',
    )
    return { total_count: 1, workflow_runs: [run] }
  }
  const allowed = () =>
    authorized(
      env,
      () => history,
      (context) => approved(context, github),
    )
  assert.ok(allowed())
  publish(env, (bin, args) => {
    if (bin === 'git') return revision
    if (bin === 'tar') return
    assert.equal(bin, 'docker')
    const digest =
      'sha256:' + (args.join(' ').includes('nce-app-api') ? 'a' : 'b').repeat(64)
    if (args[1] === 'build')
      return writeFileSync(
        args[args.indexOf('--metadata-file') + 1],
        JSON.stringify({ 'containerimage.digest': digest }),
      )
    return JSON.stringify({
      manifests: ['arm64', 'amd64'].map((architecture) => ({
        platform: { architecture, os: 'linux' },
        digest,
      })),
    })
  })
  for (const line of readFileSync(env.GITHUB_OUTPUT, 'utf8').trim().split('\n')) {
    const [name, digest] = line.split('=')
    env[name.toUpperCase()] = digest
  }
  let fail = false
  env.GITHUB_JOB = 'deploy'
  let sent = 0
  const activate = () => {
    if (!allowed()) throw Error('release blocked')
    sent++
    return send(env, (_ssh, argv) =>
      receive({ SSH_ORIGINAL_COMMAND: argv.at(-1) }, (_sudo, _args, { input }) =>
        release(
          input,
          dir,
          (stage, args) => {
            assert.deepEqual(args.slice(0, 3), [
              revision,
              env.API_DIGEST,
              env.OWNER_DIGEST,
            ])
            if (stage === 'approve') return input + '\n'
            if (stage === 'stage') stageFixture(dir, args[3])
            if (stage === 'capture') return 'captured ' + args[4] + '\n'
            if (stage === 'verify') return 'verified ' + args[4] + '\n'
            if (fail && stage === 'smoke') throw Error('smoke failed')
            return ''
          },
          () => {},
        ),
      ),
    )
  }
  assert.throws(activate, /release blocked/)
  history.push(review('rehearsal'))
  head = '2'.repeat(40)
  assert.throws(activate, /release blocked/)
  assert.equal(sent, 0)
  head = revision
  activate()
  const current = readFileSync(join(dir, 'release.current'), 'utf8')
  fail = true
  assert.throws(activate, /smoke failed/)
  assert.equal(readFileSync(join(dir, 'release.current'), 'utf8'), current)
})
