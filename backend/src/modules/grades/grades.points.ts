/**
 * File: src/modules/grades/grades.points.ts
 * Purpose: Check conventional points against the locked assignment before publication.
 * Why: Partial grade edits keep omitted scores and PostgreSQL rounds excess precision.
 */
import { z } from 'zod'
import type { Assignment, Grade } from '../../prisma/index.js'
import { createHttpError } from '../../utils/httpError.js'
import { isIeltsAssignmentType } from '../assignments/ielts.schema.js'
import { representsHundredths } from './grades.json.js'
import { gradePayloadSchema } from './grades.schema.js'

// Old rows may contain numeric strings. Validate their exact values
// without rewriting history or weakening the numeric request schema.
const retainedRubric = z.array(
  z.object({
    criterion: z.string(),
    points: z.union([
      z.number(),
      z.string().trim().refine(representsHundredths).transform(Number),
    ]),
  }),
)

function pointLimit(config: Assignment['assignmentConfig']): number {
  // Older assignments may use serialized JSON or omit the limit entirely.
  if (typeof config === 'string') {
    try {
      config = JSON.parse(config)
    } catch {
      throw createHttpError(400, 'Invalid assignment scoring configuration.')
    }
  }
  if (config == null) return 100
  if (typeof config !== 'object' || Array.isArray(config)) {
    throw createHttpError(400, 'Invalid assignment scoring configuration.')
  }
  const max = config.maxScore
  if (max === undefined) return 100
  if (typeof max !== 'number' || !Number.isFinite(max) || max <= 0 || max > 10_000) {
    throw createHttpError(400, 'Invalid assignment maximum score.')
  }
  return max
}

export function validateGradePoints(
  assignment: Pick<Assignment, 'type' | 'assignmentConfig'>,
  payload: ReturnType<typeof gradePayloadSchema.parse>,
  previous: Pick<
    Grade,
    'rawScore' | 'finalScore' | 'rubricBreakdown' | 'adjustments'
  > | null,
  invalidPointTokens: boolean,
) {
  // Objective IELTS scores count correct answers and have a separate band scale.
  if (isIeltsAssignmentType(assignment.type)) return
  if (invalidPointTokens) {
    throw createHttpError(400, 'Use decimal scores with at most two decimal places.')
  }

  const maximum = pointLimit(assignment.assignmentConfig)
  function check(points: number) {
    if (!Number.isFinite(points) || points < 0 || points > maximum) {
      throw createHttpError(400, `Scores must be between 0 and ${maximum}.`)
    }
    if (points !== Number(points.toFixed(2))) {
      throw createHttpError(400, 'Scores must have at most two decimal places.')
    }
  }

  for (const key of ['rawScore', 'finalScore'] as const) {
    const value = payload[key] ?? previous?.[key]
    if (value != null) check(Number(value))
  }
  // Score edits retain omitted adjustments. An explicit [] clears them.
  // Feedback alone must not force a correction to a historical adjustment.
  const editingScore = payload.rawScore !== undefined || payload.finalScore !== undefined
  const adjustments = payload.adjustments ?? (editingScore ? previous?.adjustments : null)
  if (adjustments != null) {
    const rows = z.array(z.object({ delta: z.number() })).safeParse(adjustments)
    if (!rows.success) throw createHttpError(400, 'Invalid grade adjustments.')
    // Individual bonuses and deductions may offset one another.
    let cents = 0n
    for (const { delta } of rows.data) {
      // At 2^46 adjacent doubles are 0.015625 apart, so distinct
      // hundredths can parse identically. Avoid a second rounding on * 100.
      if (Math.abs(delta) >= 2 ** 46) {
        throw createHttpError(400, 'Adjustment too large to preserve hundredths.')
      }
      const decimal = delta.toFixed(2)
      if (delta !== Number(decimal)) {
        throw createHttpError(400, 'Use adjustments with at most two decimal places.')
      }
      // Large offsets can cancel after the intermediate sum exceeds safe integers.
      cents += BigInt(decimal.replace('.', ''))
    }
    const raw = payload.rawScore ?? previous?.rawScore
    if (raw == null) check(Math.abs(Number(cents)) / 100)
    else check(Number(BigInt(Math.round(Number(raw) * 100)) + cents) / 100)
  }
  // Accumulate hundredths so 0.1 + 0.2 stays within a 0.30 limit.
  const breakdown = retainedRubric.safeParse(
    payload.rubricBreakdown ?? previous?.rubricBreakdown ?? [],
  )
  if (!breakdown.success) throw createHttpError(400, 'Invalid rubric breakdown.')
  let total = 0
  for (const { points } of breakdown.data) {
    check(points)
    total += Math.round(points * 100)
  }
  check(total / 100)
}
