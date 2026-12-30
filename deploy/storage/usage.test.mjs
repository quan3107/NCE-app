// deploy/storage/usage.test.mjs verifies the offline report's thresholds and private input handling.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('./usage.mjs', import.meta.url))
const empty = { dailyPeakBytes: [0], classA: 0, classB: 0 }

function run(data) {
  return spawnSync(process.execPath, [cli], {
    input: JSON.stringify(data),
    encoding: 'utf8',
  })
}

function check(data, exit) {
  const result = run(data)
  assert.equal(result.status, exit, result.stderr)
  return JSON.parse(result.stdout)
}

test('partial observations are neither a projection nor a full period', () => {
  assert.equal(check(empty, 0).storage.roundedGBMonthsToDate, 0)
  const value = check({ ...empty, dailyPeakBytes: [31_000_000_000, 1] }, 0)
  assert.equal(value.completedDays, 2)
  assert.equal(value.period, 'partial')
  assert.deepEqual(value.storage, {
    latestPeakBytes: 1,
    highestPeakBytes: 31_000_000_000,
    observedByteDays: '31000000001',
    roundedGBMonthsToDate: 2,
    allowanceGBMonths: 10,
    status: 'below',
  })
})

test('warning starts at 80 percent for each allowance', () => {
  const peaks = Array(30).fill(8_000_000_000)
  const value = check({ dailyPeakBytes: peaks, classA: 800_000, classB: 8_000_000 }, 2)
  for (const field of ['storage', 'classA', 'classB'])
    assert.equal(value[field].status, 'warning')
  peaks[0]--
  check({ dailyPeakBytes: peaks, classA: 799_999, classB: 7_999_999 }, 0)
})

test('a single extra byte-day changes the rounded storage unit', () => {
  const peaks = Array(30).fill(10_000_000_000)
  const value = check({ ...empty, dailyPeakBytes: peaks }, 2)
  assert.equal(value.period, 'complete')
  assert.equal(value.storage.status, 'at')
  assert.equal(value.storage.roundedGBMonthsToDate, 10)
  peaks[0]++
  const over = check({ ...empty, dailyPeakBytes: peaks }, 2)
  assert.equal(over.storage.status, 'over')
  assert.equal(over.storage.roundedGBMonthsToDate, 11)
})

test('an extra request crosses either monthly operation threshold independently', () => {
  for (const [key, allowance] of [
    ['classA', 1_000_000],
    ['classB', 10_000_000],
  ]) {
    assert.equal(check({ ...empty, [key]: allowance }, 2)[key].status, 'at')
    assert.equal(check({ ...empty, [key]: allowance + 1 }, 2)[key].status, 'over')
  }
})

test('invalid measurements fail without echoing input', () => {
  for (const input of [
    null,
    {},
    { ...empty, classA: -1 },
    { ...empty, classB: 1.5 },
    { ...empty, classA: 'private' },
    { ...empty, account: 'private' },
    ...[[], [null], [Number.MAX_SAFE_INTEGER + 1], Array(31).fill(0)].map(
      (dailyPeakBytes) => ({ ...empty, dailyPeakBytes }),
    ),
  ]) {
    const result = run(input)
    assert.equal(result.status, 1)
    assert.equal(result.stdout, '')
    assert.doesNotMatch(result.stderr, /private/)
  }
})
