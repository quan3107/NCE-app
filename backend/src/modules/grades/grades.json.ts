/**
 * File: src/modules/grades/grades.json.ts
 * Purpose: Check score tokens before JSON conversion can round them to valid points.
 * Why: Node 20 lacks the JSON reviver's source argument. Express still handles
 * JSON syntax, compression, size limits and body parsing on every supported runtime.
 */
import express, { type RequestHandler } from 'express'
import iconv from 'iconv-lite'

const members = /("(?:[^"\\]|\\.)*")(?:\s*:\s*(-?[0-9][0-9.eE+-]*))?/g
const pointFields = new Set(['rawScore', 'finalScore', 'points', 'maxScore', 'delta'])

// Count digits through the last nonzero digit before Number can round
// the mantissa or underflow. Moving the decimal never needs a power of ten.
export function representsHundredths(text: string) {
  const parts = /^-?(\d+|\d*\.\d+)(?:[eE]([+-]?\d+))?$/.exec(text)
  if (!parts) return false
  const [, mantissa, exponent = '0'] = parts
  const digits = mantissa.replace('.', '')
  let end = digits.length
  while (end > 0 && digits[end - 1] === '0') end--
  const whole = mantissa.split('.')[0].length
  return end === 0 || end - whole - Number(exponent) <= 2
}

export function validPointTokens(source: string) {
  // Consume complete strings so quoted feedback cannot masquerade as a
  // field. Decode escaped property names only for numeric object members.
  for (const [, key, token] of source.matchAll(members)) {
    if (token === undefined || !pointFields.has(JSON.parse(key))) continue
    if (!representsHundredths(token)) return false
  }
  return true
}

// Keep the original numeric spelling only at the assignment's point limit.
// IELTS questions and unrelated metadata can also contain numeric fields.
export function validMaximumToken(source: string) {
  const quoted = source.replace(members, (member, key, token) =>
    token !== undefined && JSON.parse(key) === 'maxScore'
      ? key + ':' + JSON.stringify(token)
      : member,
  )
  const maximum = JSON.parse(quoted)?.assignmentConfig?.maxScore
  return maximum == null || representsHundredths(maximum)
}

export const pointJson: RequestHandler = (req, res, next) => {
  let invalid = false
  const parse = express.json({
    limit: '1mb',
    verify(_req, _res, body, encoding) {
      try {
        // Match Express's decoder, including UTF-16 byte order detection.
        const source = iconv.decode(body, encoding)
        invalid =
          req.method === 'PUT' ? !validPointTokens(source) : !validMaximumToken(source)
      } catch {
        invalid = true
      }
    },
  })
  parse(req, res, (error) => {
    if (error) return next(error)
    // The service resolves the assignment type, including PATCH without type.
    res.locals.invalidPointTokens = invalid
    next()
  })
}
