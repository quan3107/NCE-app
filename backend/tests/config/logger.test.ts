/**
 * tests/config/logger.test.ts checks final Pino output, including parser
 * errors that can carry a copy of the raw HTTP request body.
 */
import { randomUUID } from 'node:crypto'
import pino from 'pino'
import request from 'supertest'
import { expect, it, vi } from 'vitest'
import { app } from '../../src/app.js'
import { logger } from '../../src/config/logger.js'

it('keeps request data and nested errors out of emitted logs', async () => {
  const marker = randomUUID()
  const url =
    '/api/v1/missing/' +
    marker +
    '?token=' +
    marker +
    '&code=' +
    marker +
    '&state=' +
    marker
  const sink = Reflect.get(logger, pino.symbols.streamSym)
  const logs: string[] = []
  const write = vi.spyOn(sink, 'write').mockImplementation((chunk) => {
    logs.push(String(chunk))
    return true
  })
  const previous = logger.level
  try {
    logger.level = 'debug'
    await request(app)
      .get(url)
      .set('Authorization', 'Bearer ' + marker)
      .set('Cookie', 'refreshToken=' + marker)
      .expect(404)
    await request(app)
      .post('/api/v1/auth/login')
      .type('json')
      .send('{"private":"' + marker)
      .expect(400)
    const err = new Error(url, { cause: new Error(marker) })
    logger.error(
      {
        err,
        details: { token: marker },
        req: { headers: { cookie: marker } },
        url,
        code: marker,
        state: marker,
        response: marker,
        statusCode: 503,
      },
      'Brevo email delivery failed',
    )
    logger.error(err)
    logger.warn('Bearer ' + marker)
    logger.info({ event: marker }, marker)
    logger.error({ err })
    logger.warn('https://api.example.test' + url)
    logger.info(
      { event: 'cleanup_retention_dry_run', auth_sessions: 2 },
      'Cleanup retention dry-run completed',
    )
  } finally {
    logger.level = previous
    write.mockRestore()
  }

  expect(logs.join('')).not.toContain(marker)
  const records = logs.map((line) => JSON.parse(line))
  expect(records).toContainEqual(
    expect.objectContaining({ msg: 'Incoming request', method: 'GET' }),
  )
  expect(records).toContainEqual(
    expect.objectContaining({ msg: 'Request rejected', statusCode: 400 }),
  )
  expect(records).toContainEqual(
    expect.objectContaining({ msg: 'Brevo email delivery failed', statusCode: 503 }),
  )
  expect(records).toContainEqual(
    expect.objectContaining({ event: 'cleanup_retention_dry_run', auth_sessions: 2 }),
  )
})
