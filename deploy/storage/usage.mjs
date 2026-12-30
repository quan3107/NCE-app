// deploy/storage/usage.mjs compares private Standard aggregates offline, without account access.
import { readFileSync } from 'node:fs'

const days = 30
const gigabyte = 1_000_000_000n

// Compare before rounding so a single byte-day above the limit still registers.
function compare(used, allowance) {
  if (used > allowance) return 'over'
  if (used === allowance) return 'at'
  if (used * 5n >= allowance * 4n) return 'warning'
  return 'below'
}

function operations(count, allowance) {
  return { count, allowance, status: compare(BigInt(count), BigInt(allowance)) }
}

function report(input) {
  const { dailyPeakBytes, classA, classB } = input
  if (
    Object.keys(input).length !== 3 ||
    !Array.isArray(dailyPeakBytes) ||
    dailyPeakBytes.length < 1 ||
    dailyPeakBytes.length > days ||
    ![classA, classB, ...dailyPeakBytes].every((n) => Number.isSafeInteger(n) && n >= 0)
  ) {
    throw new Error('Invalid aggregates')
  }

  const byteDays = dailyPeakBytes.reduce((sum, peak) => sum + BigInt(peak), 0n)
  const unit = BigInt(days) * gigabyte
  const allowance = 10n
  return {
    completedDays: dailyPeakBytes.length,
    periodDays: days,
    period: dailyPeakBytes.length === days ? 'complete' : 'partial',
    storage: {
      latestPeakBytes: dailyPeakBytes.at(-1),
      highestPeakBytes: Math.max(...dailyPeakBytes),
      observedByteDays: String(byteDays),
      roundedGBMonthsToDate: Number((byteDays + unit - 1n) / unit),
      allowanceGBMonths: Number(allowance),
      status: compare(byteDays, allowance * unit),
    },
    classA: operations(classA, 1_000_000),
    classB: operations(classB, 10_000_000),
  }
}

try {
  const result = report(JSON.parse(readFileSync(0, 'utf8')))
  console.log(JSON.stringify(result, null, 2))
  if (
    [result.storage, result.classA, result.classB].some((item) => item.status !== 'below')
  ) {
    process.exitCode = 2
  }
} catch {
  console.error(
    'Expected 1–30 dailyPeakBytes values and classA and classB totals as nonnegative safe integers.',
  )
  process.exitCode = 1
}
