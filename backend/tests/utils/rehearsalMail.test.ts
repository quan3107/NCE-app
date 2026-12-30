/**
 * tests/utils/rehearsalMail.test.ts — exercise the shared delivery boundary
 * with a fake transport so no address can receive a real message.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { sendNotificationEmail } from '../../src/utils/emailClient.js'
import { config } from '../../src/config/env.js'

vi.mock('../../src/config/logger.js', () => ({ logger: { info: vi.fn() } }))
const approved = 'student@example.invalid'
const recipients = approved + ',teacher@example.invalid'
const send = (to: string) =>
  sendNotificationEmail({ to, subject: 'Test', bodyText: 'Check' })

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('NCE_MAIL_ENVIRONMENT', 'rehearsal')
  vi.stubEnv('NCE_REHEARSAL_RECIPIENTS', recipients)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it('passes one exact approved mailbox to the provider', async () => {
  await send(approved)
  expect(fetch).toHaveBeenCalledTimes(1)
  const body = JSON.parse(vi.mocked(fetch).mock.calls[0][1]?.body as string)
  expect(body.to).toEqual([{ email: approved }])
  expect(body.sender).toEqual({
    name: config.email.senderName,
    email: config.email.senderEmail,
  })
})

it.each([
  'other@example.invalid',
  'student+alias@example.invalid',
  approved + '.test',
  recipients,
  approved + '\n',
])('rejects an unapproved destination %s', async (to) => {
  await expect(send(to)).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it.each([
  undefined,
  '',
  '*@example.invalid',
  approved + ',',
  approved + ',bad',
  approved + ',bad@host-.invalid',
  approved + ',bad@' + 'a'.repeat(64) + '.invalid',
  approved + ',' + 'a'.repeat(65) + '@example.invalid',
  approved + ', teacher@example.invalid',
])('rejects a missing or malformed list %s', async (list) => {
  vi.stubEnv('NCE_REHEARSAL_RECIPIENTS', list)
  await expect(send(approved)).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('rejects missing and conflicting hosted modes', async () => {
  vi.stubEnv('NCE_MAIL_ENVIRONMENT', 'production')
  await expect(send(approved)).rejects.toThrow()
  vi.stubEnv('NCE_REHEARSAL_RECIPIENTS', undefined)
  vi.stubEnv('NCE_MAIL_ENVIRONMENT', undefined)
  await expect(send(approved)).rejects.toThrow()
  expect(fetch).not.toHaveBeenCalled()
})

it('preserves explicit production and local development delivery', async () => {
  vi.stubEnv('NCE_MAIL_ENVIRONMENT', 'production')
  vi.stubEnv('NCE_REHEARSAL_RECIPIENTS', undefined)
  await send(approved)
  vi.stubEnv('NODE_ENV', 'development')
  vi.stubEnv('NCE_MAIL_ENVIRONMENT', undefined)
  await send(approved)
  expect(fetch).toHaveBeenCalledTimes(2)
})
