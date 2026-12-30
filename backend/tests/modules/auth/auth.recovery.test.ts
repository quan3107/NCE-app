/**
 * File: tests/modules/auth/auth.recovery.test.ts
 * Purpose: Verify secret issuance and provider-failure privacy at the service boundary.
 * Why: Email delivery is isolated here; real Browser/API delivery has separate evidence.
 */
import { createHash } from 'node:crypto'
import express, { Router } from 'express'
import request from 'supertest'
import { afterAll, beforeEach, expect, it, vi } from 'vitest'
vi.hoisted(() => {
  vi.stubEnv(
    'CORS_ALLOWED_ORIGINS',
    'https://app.example.test,https://staff.example.test',
  )
})
afterAll(() => vi.unstubAllEnvs())
const mocks = vi.hoisted(() => ({
  updateMany: vi.fn(),
  send: vi.fn(),
  disconnect: vi.fn(),
  stop: vi.fn(),
}))
vi.mock('../../../src/config/prismaClient.js', () => ({
  prisma: { user: { updateMany: mocks.updateMany } },
}))
vi.mock('../../../src/prisma/client.js', () => ({
  shutdownPrisma: mocks.disconnect,
  runWithRole: async (_role: unknown, callback: () => Promise<unknown>) => callback(),
}))
vi.mock('../../../src/utils/emailClient.js', () => ({
  sendNotificationEmail: mocks.send,
}))
import {
  requestPasswordReset,
  PASSWORD_RESET_TTL_MS,
} from '../../../src/modules/auth/auth.recovery.js'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.send.mockResolvedValue(undefined)
})

it('stores only a digest and sends a 256-bit fragment token to the normalized account email', async () => {
  mocks.updateMany.mockResolvedValue({ count: 1 })
  const started = Date.now()
  await requestPasswordReset({ email: '  Controlled@Example.invalid ' })
  const query = mocks.updateMany.mock.calls[0][0]
  const mail = mocks.send.mock.calls[0][0]
  const link = new URL(mail.bodyText.match(/https?:\/\/[^\s]+/)[0])
  const token = new URLSearchParams(link.hash.slice(1)).get('token')!
  expect(token).toMatch(/^[a-f0-9]{64}$/)
  expect(query.data.passwordResetHash).toBe(
    createHash('sha256').update(token).digest('hex'),
  )
  expect(query.data.passwordResetExpiresAt.getTime() - started).toBeGreaterThanOrEqual(
    PASSWORD_RESET_TTL_MS,
  )
  expect(query.data.passwordResetExpiresAt.getTime() - started).toBeLessThan(
    PASSWORD_RESET_TTL_MS + 1000,
  )
  expect(query.where).toMatchObject({
    email: 'controlled@example.invalid',
    deletedAt: null,
    status: 'active',
    password: { not: null },
  })
  expect(mail.to).toBe('controlled@example.invalid')
  expect(link.origin).toBe('https://app.example.test')
  expect(link.pathname).toBe('/reset-password')
  expect(link.search).toBe('')
})

it('sends no email for an unknown, ineligible, or cooldown account', async () => {
  mocks.updateMany.mockResolvedValue({ count: 0 })
  await expect(
    requestPasswordReset({ email: 'unknown@example.invalid' }),
  ).resolves.toBeUndefined()
  expect(mocks.send).not.toHaveBeenCalled()
})

it('drains failed delivery cleanup on SIGTERM after the HTTP acknowledgment', async ({
  onTestFinished,
}) => {
  const router = Router()
  router.post('/recovery', async (req, res) => {
    await requestPasswordReset(req.body)
    res.sendStatus(200)
  })
  const app = express().use(express.json(), router)
  // Exercise the real signal handler without binding a deployment port or
  // delivering a process-wide signal to the test runner.
  const server = { listening: true, listen: vi.fn(), close: (done: () => void) => done() }
  vi.doMock('node:http', () => ({ createServer: () => server }))
  vi.doMock('../../../src/app.js', () => ({ app }))
  vi.doMock('../../../src/jobs/jobRunner.js', () => ({
    startJobRunner: vi.fn(),
    stopJobRunner: mocks.stop,
  }))
  vi.doMock('../../../src/modules/ielts-config/ielts-config.readiness.js', () => ({
    getIeltsConfigReadinessReport: async () => ({ ready: true }),
  }))
  const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never)
  const signals = vi.spyOn(process, 'on')
  onTestFinished(() => {
    for (const [name, listener] of signals.mock.calls) {
      if (name === 'SIGTERM' || name === 'SIGINT') process.off(name, listener)
    }
    signals.mockRestore()
    exit.mockRestore()
    vi.doUnmock('node:http')
    vi.doUnmock('../../../src/app.js')
    vi.doUnmock('../../../src/jobs/jobRunner.js')
    vi.doUnmock('../../../src/modules/ielts-config/ielts-config.readiness.js')
  })
  await import('../../../src/server.js')
  await vi.waitFor(() => expect(server.listen).toHaveBeenCalledOnce())
  let finish!: () => void
  const cleanup = new Promise<void>((resolve) => {
    finish = resolve
  })
  mocks.updateMany.mockResolvedValueOnce({ count: 1 }).mockReturnValueOnce(cleanup)
  let rejectDelivery!: (error: Error) => void
  mocks.send.mockReturnValue(
    new Promise((_resolve, reject) => {
      rejectDelivery = reject
    }),
  )
  await request(app)
    .post('/recovery')
    .send({ email: 'controlled@example.invalid' })
    .expect(200)
  const issuedHash = mocks.updateMany.mock.calls[0][0].data.passwordResetHash
  const terminate = signals.mock.calls.find(([name]) => name === 'SIGTERM')?.[1]
  expect(terminate).toBeDefined()
  terminate?.()
  await new Promise((resolve) => setImmediate(resolve))
  expect(mocks.stop).not.toHaveBeenCalled()
  expect(mocks.disconnect).not.toHaveBeenCalled()
  rejectDelivery(new Error('Provider unavailable'))
  await vi.waitFor(() => expect(mocks.updateMany).toHaveBeenCalledTimes(2))
  expect(mocks.stop).not.toHaveBeenCalled()
  expect(mocks.disconnect).not.toHaveBeenCalled()
  finish()
  await vi.waitFor(() => expect(exit).toHaveBeenCalledWith(0))
  expect(mocks.stop).toHaveBeenCalledOnce()
  expect(mocks.disconnect).toHaveBeenCalledOnce()
  expect(mocks.stop).toHaveBeenCalledBefore(mocks.disconnect)
  expect(mocks.updateMany.mock.calls[1][0]).toEqual({
    where: { passwordResetHash: issuedHash },
    data: { passwordResetHash: null, passwordResetExpiresAt: null },
  })
})
