/**
 * File: tests/modules/grades/grades.json.test.ts
 * Purpose: Exercise the numeric spelling that would otherwise be lost on JSON parsing.
 */
import express from 'express'
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { validateGradePoints } from '../../../src/modules/grades/grades.points.js'
import { gradePayloadSchema } from '../../../src/modules/grades/grades.schema.js'
import {
  pointJson,
  validPointTokens,
  validMaximumToken,
} from '../../../src/modules/grades/grades.json.js'

describe('score JSON tokens', () => {
  it('accepts valid historical string points only in retained rows', () => {
    const check = (points: string) =>
      validateGradePoints(
        { type: 'text', assignmentConfig: { maxScore: 75 } },
        { feedbackMd: 'Keep this' },
        {
          rawScore: null,
          finalScore: null,
          rubricBreakdown: [{ criterion: 'A', points }],
        },
        false,
      )
    expect(() => check('74.25')).not.toThrow()
    for (const value of ['76', '0.001', '1e-400', ''])
      expect(() => check(value)).toThrow()
    expect(
      gradePayloadSchema.safeParse({
        rubricBreakdown: [{ criterion: 'A', points: '74.25' }],
      }).success,
    ).toBe(false)
  })

  it('accepts exact exponent values and rejects fractional hundredths', () => {
    expect(validPointTokens('{"rawScore":7.5e1,"finalScore":100E-4}')).toBe(true)
    expect(validMaximumToken('{"assignmentConfig":{"maxScore":1e4}}')).toBe(true)
    expect(validPointTokens('{"rawScore":75000000000000001e-15}')).toBe(false)
    expect(validPointTokens('{"finalScore":1e-3}')).toBe(false)
  })

  it('only checks the assignment maximum on assignment writes', () => {
    expect(
      validMaximumToken(
        '{"assignmentConfig":{"question":{"points":0.125,"maxScore":0.125}}}',
      ),
    ).toBe(true)
    expect(
      validMaximumToken('{"assignmentConfig":{"maxScore":75.000000000000001}}'),
    ).toBe(false)
    expect(validMaximumToken('{"assignmentConfig":{"maxScore":75.25}}')).toBe(true)
  })

  it.each([
    ['75.000000000000001', true],
    ['74.25', false],
  ])('checks the same UTF-16 score as the JSON parser (%s)', async (score, invalid) => {
    const app = express()
    app.put('/grade', pointJson, (req, res) => {
      res.json({ score: req.body.rawScore, invalid: res.locals.invalidPointTokens })
    })
    // The generic UTF-16 charset relies on the byte order mark.
    const body = Buffer.from('\uFEFF{"rawScore":' + score + '}', 'utf16le').swap16()
    await request(app)
      .put('/grade')
      .set('Content-Type', 'application/json; charset=utf-16')
      .serialize(() => body)
      .send({})
      .expect(200, { score: Number(score), invalid })
  })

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
