// deploy/release/images.mjs publishes the selected Git tree and returns verified GHCR indexes.
import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const sha256 = /^sha256:[a-f0-9]{64}$/
const repository = 'quan3107/NCE-app'
function execute(program, args, input) {
  return execFileSync(program, args, {
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
  })
}

export function publish(env, run = execute) {
  const revision = env.REVISION
  assert.equal(env.GITHUB_REPOSITORY, repository)
  assert.match(revision, /^[0-9a-f]{40}$/)
  assert.equal(env.GITHUB_SHA, revision)
  assert.equal(run('git', ['rev-parse', 'HEAD']).toString().trim(), revision)
  assert.ok(env.GITHUB_OUTPUT)
  const dir = mkdtempSync(join(tmpdir(), 'nce-images-'))
  try {
    // Do not send ignored or untracked files from the workflow workspace.
    const archive = run('git', [
      '-c',
      'tar.umask=0022',
      'archive',
      '--format=tar',
      revision,
      'backend',
    ])
    // Preserve Git file modes even when the release job uses umask 077.
    // The image runs as node but COPY creates root-owned files.
    run('tar', ['--no-same-owner', '-xpf', '-', '-C', dir], archive)
    const outputs = []
    for (const [name, file] of [
      ['api', 'Dockerfile'],
      ['owner', 'owner.Dockerfile'],
    ]) {
      const image = 'ghcr.io/quan3107/nce-app-' + name
      const metadata = join(dir, name + '.json')
      run('docker', [
        'buildx',
        'build',
        '--platform',
        'linux/amd64,linux/arm64',
        '--push',
        '--tag',
        image + ':' + revision,
        '--label',
        'org.opencontainers.image.revision=' + revision,
        '--label',
        'org.opencontainers.image.source=https://github.com/' + repository,
        '--metadata-file',
        metadata,
        '--file',
        join(dir, 'backend', file),
        join(dir, 'backend'),
      ])
      const digest = JSON.parse(readFileSync(metadata, 'utf8'))['containerimage.digest']
      assert.match(digest, sha256)
      const raw = run('docker', [
        'buildx',
        'imagetools',
        'inspect',
        '--raw',
        image + '@' + digest,
      ])
      const { manifests } = JSON.parse(raw.toString())
      for (const cpu of ['arm64', 'amd64']) {
        const matches = manifests.filter(
          ({ platform }) => platform?.os === 'linux' && platform.architecture === cpu,
        )
        assert.equal(matches.length, 1)
        assert.match(matches[0].digest, sha256)
      }
      outputs.push(name + '_digest=' + digest)
    }
    appendFileSync(env.GITHUB_OUTPUT, outputs.join('\n') + '\n')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    publish(process.env)
  } catch {
    console.error('Release image build or registry verification failed')
    process.exitCode = 1
  }
}
