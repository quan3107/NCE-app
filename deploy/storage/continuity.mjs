/**
 * deploy/storage/continuity.mjs compares private snapshots collected around
 * one API replacement. Do not echo private IDs, keys, paths or bytes.
 */
import { createHash } from 'node:crypto'
import { createReadStream, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const slots = ['attachment', 'listening', 'part1', 'part2', 'part3']
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/
const hex = /^[0-9a-f]{64}$/

function requireCheck(valid) {
  if (!valid) throw new Error('Incomplete or changed evidence')
}

async function verifyBytes(path, checksum, size) {
  const file = lstatSync(path)
  requireCheck(file.isFile() && file.size === size)
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  requireCheck(hash.digest('hex') === checksum)
}

async function snapshot(dir, bucket) {
  requireCheck(lstatSync(dir).isDirectory())
  const manifest = join(dir, 'snapshot.json')
  requireCheck(lstatSync(manifest).isFile())
  const { api, postgres, files } = JSON.parse(readFileSync(manifest, 'utf8'))
  requireCheck(typeof api === 'string' && typeof postgres === 'string')
  requireCheck(hex.test(api) && hex.test(postgres) && api !== postgres)
  requireCheck(isDeepStrictEqual(Object.keys(files).sort(), slots))
  const ids = new Set()
  for (const slot of slots) {
    const row = files[slot]
    requireCheck(typeof row.id === 'string' && typeof row.ownerId === 'string')
    requireCheck(row.bucket === bucket && uuid.test(row.id) && uuid.test(row.ownerId))
    requireCheck(row.referenceId === row.id && !ids.has(row.id))
    ids.add(row.id)
    const prefix = 'uploads/' + row.ownerId + '/' + row.id + '/'
    requireCheck(
      row.objectKey.startsWith(prefix) &&
        /^[\w.-]+$/.test(row.objectKey.slice(prefix.length)),
    )
    requireCheck(typeof row.mime === 'string' && row.mime.length > 0)
    requireCheck(
      Number.isSafeInteger(row.size) &&
        row.size > 0 &&
        typeof row.checksum === 'string' &&
        hex.test(row.checksum),
    )
    // Only constant slot names become local paths. Never use object keys.
    await verifyBytes(join(dir, slot + '.bin'), row.checksum, row.size)
  }

  for (const name of ['dialogue', 'dictation']) {
    const asset = new URL(
      '../../backend/src/prisma/seeds/assets/' + name + '.ogg.base64',
      import.meta.url,
    )
    const bytes = Buffer.from(
      readFileSync(asset, 'utf8').replace(/^#.*$/gm, ''),
      'base64',
    )
    const sha = createHash('sha256').update(bytes).digest('hex')
    for (const source of ['mounted', 'played']) {
      await verifyBytes(join(dir, name + '-' + source + '.ogg'), sha, bytes.length)
    }
  }
  return { api, postgres, files }
}

try {
  const [bucket, beforeDir, afterDir] = process.argv.slice(2)
  requireCheck(
    process.argv.length === 5 && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket),
  )
  const before = await snapshot(beforeDir, bucket)
  const after = await snapshot(afterDir, bucket)
  requireCheck(before.api !== after.api && before.postgres === after.postgres)
  requireCheck(isDeepStrictEqual(before.files, after.files))
  console.log(
    'Verified new API, same database container, five file references and two protected recordings',
  )
} catch {
  console.error('Storage continuity check failed. Inspect the private snapshots.')
  process.exitCode = 1
}
