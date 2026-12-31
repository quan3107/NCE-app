/** Teacher grading point inputs, historical adjustments and exact cent totals. */
import type { Grade } from '@domain';
import type { GradeCriterion } from './teacherGrade.logic';

// Count digits through the last nonzero digit before Number can round
// the mantissa or underflow. Moving the decimal never needs a power of ten.
function representsHundredths(text: string) {
  const parts = /^-?(\d+|\d*\.\d+)(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!parts) return false;
  const [, mantissa, exponent = '0'] = parts;
  const digits = mantissa.replace('.', '');
  let end = digits.length;
  while (end > 0 && digits[end - 1] === '0') end--;
  const whole = mantissa.split('.')[0].length;
  return end === 0 || end - whole - Number(exponent) <= 2;
}

export function parsePointInput(text: string): number {
  if (!representsHundredths(text)) return Number.NaN;
  const value = Number(text);
  return Number.isFinite(value) ? value : Number.NaN;
}

const precise = (value: number) => Number.isFinite(value) && value === Number(value.toFixed(2));

// Validate before adding hundredths so a historical adjustment cannot
// silently round an out-of-range score back to the maximum.
export function addPoints(left: number, right: number) {
  if (!precise(left) || !precise(right)) return Number.NaN;
  return (Math.round(left * 100) + Math.round(right * 100)) / 100;
}

// At 2^46 distinct hundredths can parse identically. Below that boundary
// recover exact cents without rounding a floating-point product.
export function adjustmentCents(delta: number) {
  if (!precise(delta) || Math.abs(delta) >= 2 ** 46) return Number.NaN;
  return Number(delta.toFixed(2).replace('.', ''));
}

// Sum before converting back to points so cancellation is independent of row order.
export function adjustmentTotal(deltas: number[]) {
  let total = 0n;
  for (const delta of deltas) {
    const cents = adjustmentCents(delta);
    if (!Number.isFinite(cents)) return Number.NaN;
    total += BigInt(cents);
  }
  return Number(total) / 100;
}

// Keep historical reasons and valid deltas intact. Never silently round
// a saved value or create an adjustment for an unadjusted submission.
export function adjustmentCorrection(
  grade: Grade | null,
  maximum: number,
  edits: Record<number, string>,
  draftRaw: number,
  raw: number,
) {
  const rows = grade?.adjustmentRows ?? [];
  const corrected = rows.map(({ reason, delta }, index) => ({
    reason,
    delta: edits[index] === undefined ? delta : parsePointInput(edits[index]),
  }));
  // An individual delta may exceed the maximum when another offsets it.
  // Accumulate in hundredths and validate the resulting score below.
  const validDelta = (delta: number) => Number.isFinite(adjustmentCents(delta));
  const total = rows.length ? adjustmentTotal(corrected.map((row) => row.delta)) : grade?.adjustments ?? 0;
  const outsideRange = [draftRaw, raw].some((score) => {
    const adjusted = addPoints(score, total);
    return score >= 0 && score <= maximum && (adjusted < 0 || adjusted > maximum);
  });
  const impossibleTotal = outsideRange || Math.abs(total) > maximum;
  const fields = rows.flatMap(({ reason, delta }, index) => {
    if (!impossibleTotal && edits[index] === undefined && validDelta(delta)) return [];
    return [{ index, reason, value: edits[index] ?? String(delta) }];
  });
  const invalid = !Number.isFinite(total);
  return {
    fields, total, invalid,
    replacement: Object.keys(edits).length ? corrected : undefined,
  };
}

export function pointError(
  raw: number,
  final: number,
  maximum: number,
  criteria: GradeCriterion[],
  scores: Record<string, number>,
) {
  for (const criterion of criteria) {
    const points = scores[criterion.key];
    if (!precise(points) || points < 0 || points > criterion.max) {
      return `Enter 0 to ${criterion.max} points for ${criterion.label} using at most two decimal places.`;
    }
  }
  if (!precise(raw) || !precise(final)) return 'Use at most two decimal places for scores.';
  if (!Number.isFinite(maximum) || maximum <= 0 || maximum > 10_000) {
    return 'Check the assignment maximum before posting.';
  }
  if (raw < 0 || raw > maximum || final < 0 || final > maximum) {
    return `Raw and final scores must be between 0 and ${maximum}.`;
  }
  return null;
}

// The server validates retained rows even on a feedback-only edit.
// Expose invalid unlinked rows for correction, preserving order and labels.
export function invalidSavedCriteria(grade: Grade | null, maximum: number): GradeCriterion[] {
  const rows = grade?.rubricBreakdown ?? [];
  const total = rows.reduce((sum, row) => addPoints(sum, row.points), 0);
  if (precise(total) && total <= maximum && rows.every((row) => row.points >= 0)) return [];
  return rows.map((row, index) => ({
    key: 'saved-' + index,
    label: row.criteria,
    max: maximum,
    savedRowIndex: index,
  }));
}
