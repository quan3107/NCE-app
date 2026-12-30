// deploy/rollback/reconcile.mjs checks a synthetic append-only drill, never writes a database.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/
const kinds = [
  'assignment',
  'attempt',
  'course_lesson',
  'exercise',
  'file',
  'grade',
  'lesson',
  'progress',
  'submission',
]
const appendable = new Set(['file', 'grade', 'submission'])

function lines(data) {
  assert.ok(data.endsWith('\n') && data.length > 1)
  return data.slice(0, -1).split('\n')
}

function parse(data) {
  const records = new Map(kinds.map((kind) => [kind, new Map()]))
  for (const line of lines(data)) {
    const parts = line.split('\t')
    const [kind, id, digest] = parts
    assert.ok(
      parts.length === 3 &&
        records.has(kind) &&
        uuid.test(id) &&
        /^[a-f0-9]{64}$/.test(digest),
    )
    const rows = records.get(kind)
    assert.ok(!rows.has(id))
    rows.set(id, digest)
  }
  for (const rows of records.values()) assert.ok(rows.size > 0)
  return records
}

// Receipts come from the independent test client, including pre-drain submissions.
// Edits or deletions need an explicit conflict decision outside this narrow drill.
export function plan(before, frozen, receipts) {
  const original = parse(before)
  const latest = parse(frozen)
  const ids = lines(receipts)
  const submitted = latest.get('submission')
  // The drill contains only submitted attempts, no drafts or reused UUIDs.
  const attempts = latest.get('attempt')
  assert.ok(
    ids.length === submitted.size + attempts.size && new Set(ids).size === ids.length,
  )
  for (const id of ids) assert.ok(submitted.has(id) || attempts.has(id))
  const changes = []
  const additions = submitted.size - original.get('submission').size
  assert.ok(additions > 0)
  for (const kind of kinds) {
    const old = original.get(kind)
    const rows = latest.get(kind)
    // Assignments and lesson recordings are fixed throughout this drill.
    assert.ok(rows.size - old.size === (appendable.has(kind) ? additions : 0))
    for (const [id, digest] of old) assert.ok(rows.get(id) === digest)
    for (const [id, digest] of rows)
      if (!old.has(id)) changes.push([kind, id, digest].join('\t'))
  }
  return changes.sort().join('\n') + '\n'
}

export function verify(before, frozen, receipts, approved, recovered) {
  assert.ok(plan(before, frozen, receipts) === approved)
  parse(recovered)
  assert.ok(recovered === frozen)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [mode, ...paths] = process.argv.slice(2)
    assert.ok(
      (mode === 'plan' && paths.length === 3) ||
        (mode === 'verify' && paths.length === 5),
    )
    const inputs = paths.map((path) => readFileSync(path, 'utf8'))
    if (mode === 'plan') process.stdout.write(plan(...inputs))
    else {
      verify(...inputs)
      console.log('Rehearsal rows and submission receipts match')
    }
  } catch {
    console.error('Reconciliation failed. Keep maintenance active.')
    process.exitCode = 1
  }
}
