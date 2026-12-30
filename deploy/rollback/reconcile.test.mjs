// deploy/rollback/reconcile.test.mjs verifies conflict and omission gates without real records.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan, verify } from './reconcile.mjs'

const first = '00000000-0000-4000-9000-000000000001'
const second = '00000000-0000-4000-9000-000000000002'
const attempt = '00000000-0000-4000-9000-000000000003'
const unknown = '00000000-0000-4000-9000-000000000004'
const receipts = first + '\n' + second + '\n' + attempt + '\n'
const row = (kind, id) => [kind, id, 'a'.repeat(64)].join('\t') + '\n'
const batch = (id) =>
  ['file', 'grade', 'submission'].map((kind) => row(kind, id)).join('')
const before =
  row('attempt', attempt) +
  row('progress', first) +
  row('course_lesson', first) +
  row('assignment', first) +
  row('exercise', first) +
  row('lesson', first) +
  batch(first)
const frozen = before + batch(second)
const approved = batch(second)
test('require an independent receipt for every submission including the baseline', () => {
  assert.equal(plan(before, frozen, receipts), approved)
  verify(before, frozen, receipts, approved, frozen)
  for (const bad of [
    first + '\n',
    second + '\n',
    first + '\n' + second + '\n',
    first + '\n' + second + '\n' + second + '\n',
    receipts.replace(second, unknown),
    receipts.replace(attempt, unknown),
    first + '\n' + first + '\n',
    receipts + 'unseen\n',
  ])
    assert.throws(() => plan(before, frozen, bad))
})
test('hold deletes, mutations, duplicate rows and ambiguous input for manual resolution', () => {
  for (const bad of [
    frozen.replace(row('file', first), ''),
    frozen.replace(row('grade', second), ''),
    frozen.replace(row('file', second), ''),
    frozen + row('assignment', second),
    frozen + row('exercise', second),
    frozen + row('lesson', second),
    frozen + row('attempt', first),
    frozen.replace(row('progress', first), ''),
    frozen.replace(row('course_lesson', first), ''),
    frozen.replace(row('lesson', first), ''),
    frozen.replace(row('exercise', first), row('exercise', second)),
    frozen.replace('a'.repeat(64), 'b'.repeat(64)),
    frozen + row('grade', first),
    frozen.slice(0, -1),
    frozen + 'other\n',
  ])
    assert.throws(() => plan(before, bad, receipts))
})
test('reject a plan without new writes even when every receipt matches', () => {
  const baselineReceipts = first + '\n' + attempt + '\n'
  assert.throws(() => plan(before, before, baselineReceipts))
})
test('reject a stale restore, missing related data, changed plan or same-count drift', () => {
  for (const recovered of [
    before,
    frozen.replace(row('grade', second), ''),
    frozen.replace(row('file', second), ''),
    frozen.replace('a'.repeat(64), 'b'.repeat(64)),
  ])
    assert.throws(() => verify(before, frozen, receipts, approved, recovered))
  assert.throws(() => verify(before, frozen, receipts, approved + '\n', frozen))
})
