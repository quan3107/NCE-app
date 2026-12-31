/**
 * File: tests/modules/grades/grades.json.test.ts
 * Purpose: Exercise the numeric spelling that would otherwise be lost on JSON parsing.
 */
import { describe, expect, it } from 'vitest'
import { validPointTokens } from '../../../src/modules/grades/grades.json.js'

describe('score JSON tokens', () => {
  it.each([
    '{"rawScore":1e-400}',
    '{"finalScore":75.000000000000001}',
    '{"raw\\u0053core" : -1.001}',
    '{"rubricBreakdown":[{"criterion":"Grammar","points":1E-400}]}',
    '{"assignmentConfig":{"maxScore":10000.00000000000001}}',
  ])('rejects unrepresentable point tokens in %s', (source) => {
    expect(validPointTokens(source)).toBe(false)
  })

  it('leaves feedback, unrelated numeric fields and ordinary points intact', () => {
    const source = JSON.stringify({
      rawScore: 10000,
      finalScore: 0,
      rubricBreakdown: [{ criterion: 'Accuracy', points: 0.29 }],
      feedbackMd: 'Example: "rawScore": 1e-400.\nKeep \\ and "points": 0.003.',
      unrelated: 0.001,
    })
    expect(validPointTokens(source)).toBe(true)
  })
})
