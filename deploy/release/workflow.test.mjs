// deploy/release/workflow.test.mjs runs the workflow handoffs without network or root.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { authorized } from './approval.mjs'
import { publish } from './images.mjs'
import { send, receive } from './transport.mjs'
import { release } from './host.mjs'
import { stageFixture } from './rollback-fixture.mjs'

test('bind publication to activation and withhold acknowledgment on failed smoke', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'workflow-test-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const revision = '1'.repeat(40)
  const env = {
    REVISION: revision,
    GITHUB_SHA: revision,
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
  const review = () => [
    {
      state: 'approved',
      environments: [{ name: 'rehearsal' }],
      user: { login: 'reviewer' },
    },
  ]
  assert.ok(authorized(env, review, () => true))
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
  const activate = () =>
    send(env, (_ssh, argv) =>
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
  activate()
  const current = readFileSync(join(dir, 'release.current'), 'utf8')
  fail = true
  assert.throws(activate, /smoke failed/)
  assert.equal(readFileSync(join(dir, 'release.current'), 'utf8'), current)
})
