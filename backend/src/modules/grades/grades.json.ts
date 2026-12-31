/**
 * File: src/modules/grades/grades.json.ts
 * Purpose: Check score tokens before JSON conversion can round them to valid points.
 * Why: Node 20 lacks the JSON reviver's source argument. Express still handles
 * JSON syntax, compression, size limits and body parsing on every supported runtime.
 */
import express, { type RequestHandler } from 'express'
import iconv from 'iconv-lite'
import { createHttpError } from '../../utils/httpError.js'

const pointFields = new Set(['rawScore', 'finalScore', 'points', 'maxScore', 'delta'])

export function validPointTokens(source: string) {
  // Consume complete strings so quoted feedback cannot masquerade as a
  // field. Decode escaped property names only for numeric object members.
  const members = /("(?:[^"\\]|\\.)*")(?:\s*:\s*(-?[0-9][0-9.eE+-]*))?/g
  for (const [, key, token] of source.matchAll(members)) {
    if (token === undefined || !pointFields.has(JSON.parse(key))) continue
    if (!/^-?\d+(?:\.\d{1,2})?$/.test(token)) return false
  }
  return true
}

export const pointJson: RequestHandler = (req, res, next) => {
  let invalid = false
  const parse = express.json({
    limit: '1mb',
    verify(_req, _res, body, encoding) {
      try {
        // Match Express's decoder, including UTF-16 byte order detection.
        invalid = !validPointTokens(iconv.decode(body, encoding))
      } catch {
        invalid = true
      }
    },
  })
  parse(req, res, (error) => {
    if (error) return next(error)
    // The grade service knows the assignment type. A valid IELTS
    // half-band can be expressed as 7.500 or 7.5e0 in JSON.
    if (req.method === 'PUT') {
      res.locals.invalidPointTokens = invalid
      return next()
    }
    if (invalid)
      return next(
        createHttpError(400, 'Use decimal scores with at most two decimal places.'),
      )
    next()
  })
}
