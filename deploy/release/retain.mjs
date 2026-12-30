// deploy/release/retain.mjs pins the last verified pair before a rehearsal release.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  closeSync,
  fsyncSync,
  lstatSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const sha = /^[a-f0-9]{40}$/
const digest = /^sha256:[a-f0-9]{64}$/
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const base = '/var/lib/nce'

function privatePath(path, directory = false) {
  const stat = lstatSync(path)
  assert.ok(stat.uid === process.getuid() && !(stat.mode & 0o077))
  // A later write through another name must not mutate a retained record.
  assert.ok(
    directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1 && stat.size > 0,
  )
}

function fields(path, count) {
  privatePath(path)
  const text = readFileSync(path, 'utf8')
  const parts = text.trimEnd().split(' ')
  assert.equal(parts.length, count)
  assert.equal(parts.join(' ') + '\n', text)
  return parts
}

function backend(path) {
  const [revision, api, owner, attempt] = fields(path, 4)
  assert.match(revision, sha)
  assert.match(api, digest)
  assert.match(owner, digest)
  assert.notEqual(api, owner)
  assert.match(attempt, uuid)
  return { revision, api, owner, attempt }
}

function pages(path) {
  const [project, deployment, revision, manifest] = fields(path, 4)
  assert.match(project, /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/)
  assert.match(deployment, uuid)
  assert.match(revision, sha)
  assert.match(manifest, digest)
  return { project, deployment, revision, manifest }
}

// Hash large archives in bounded memory. Only the trusted staging adapter
// may supply the correspondence between image indexes and exported bytes.
function checksum(path) {
  privatePath(path)
  const hash = createHash('sha256')
  const block = Buffer.alloc(1024 * 1024)
  const fd = openSync(path, 'r')
  try {
    for (;;) {
      const n = readSync(fd, block)
      if (!n) break
      hash.update(block.subarray(0, n))
    }
  } finally {
    closeSync(fd)
  }
  return 'sha256:' + hash.digest('hex')
}

function inventory(dir, attempt) {
  assert.match(attempt, uuid)
  const record = join(dir, attempt)
  const archive = join(record, 'rollback')
  for (const path of [dir, record, archive]) privatePath(path, true)
  const frontend = pages(join(archive, 'pages'))
  const previous = backend(join(archive, 'backend'))
  assert.notEqual(previous.attempt, attempt)
  const files = {}
  for (const file of ['frontend.tar', 'manifest', 'api.tar', 'owner.tar']) {
    files[file] = checksum(join(archive, file))
  }
  assert.equal(files.manifest, frontend.manifest)
  assert.notEqual(files['api.tar'], files['owner.tar'])
  return { attempt, frontend, previous, files }
}

export function retain(attempt, dir = base) {
  const pair = inventory(dir, attempt)
  const record = join(dir, attempt)
  assert.equal(backend(join(dir, 'release.pending')).attempt, attempt)
  assert.deepEqual(pair.previous, backend(join(dir, 'release.current')))
  assert.deepEqual(pair.frontend, pages(join(dir, 'pages.current')))
  // Never overwrite the rollback target on a retry or reuse another attempt.
  writeFileSync(join(record, 'previous.json'), JSON.stringify(pair) + '\n', {
    flag: 'wx',
    mode: 0o600,
    flush: true,
  })
  const fd = openSync(record, 'r')
  try {
    fsyncSync(fd)
  } finally {
    closeSync(fd)
  }
}

export function verify(attempt, dir = base) {
  const pair = inventory(dir, attempt)
  const path = join(dir, attempt, 'previous.json')
  privatePath(path)
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), pair)
  return pair
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    assert.equal(process.argv.length, 3)
    verify(process.argv[2])
    console.log('Retained release bytes verified')
  } catch {
    console.error('Retained release verification failed')
    process.exitCode = 1
  }
}
