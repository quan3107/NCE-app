// tests/scripts/checkRehearsalMail.test.ts checks redaction, exact approvals and the shared daily free limit.
import { spawnSync } from 'node:child_process'
import { expect, it } from 'vitest'
import { checkRehearsalMail } from '../../scripts/deployment/checkRehearsalMail.js'

const plan = {
  senderName: 'Practice Class',
  senderEmail: 'teacher@example.invalid',
  recipients: 'student@example.invalid,teacher@example.invalid',
  accountUsed: 250,
  pending: 10,
  planned: 4,
  retries: 4,
  otherTraffic: 12,
  reserve: 20,
}
const env = {
  NODE_ENV: 'production',
  NCE_MAIL_ENVIRONMENT: 'rehearsal',
  NCE_REHEARSAL_RECIPIENTS: plan.recipients,
  BREVO_SENDER_NAME: plan.senderName,
  BREVO_SENDER_EMAIL: plan.senderEmail,
}
it('includes pending mail, retries, other traffic and reserve at the boundary', () => {
  expect(checkRehearsalMail(plan, env)).toEqual({
    dailyLimit: 300,
    committed: 280,
    reserve: 20,
    remainingAfterReserve: 0,
  })
  for (const key of [
    'accountUsed',
    'pending',
    'planned',
    'retries',
    'otherTraffic',
    'reserve',
  ] as const) {
    expect(checkRehearsalMail({ ...plan, [key]: plan[key] + 1 }, env)).toBeNull()
  }
})
it('blocks uncertain counts and invalid or unapproved settings', () => {
  for (const value of [null, -1, 0.5, '3', undefined, 1200]) {
    expect(checkRehearsalMail({ ...plan, planned: value }, env)).toBeNull()
  }
  expect(checkRehearsalMail({ ...plan, reserve: 0 }, env)).toBeNull()
  for (const key of Object.keys(env))
    expect(checkRehearsalMail(plan, { ...env, [key]: 'other' })).toBeNull()
  for (const recipients of [
    '',
    '*@example.invalid',
    plan.recipients + ',' + plan.recipients,
  ]) {
    expect(
      checkRehearsalMail(
        { ...plan, recipients },
        { ...env, NCE_REHEARSAL_RECIPIENTS: recipients },
      ),
    ).toBeNull()
  }
})
it('prints only aggregate counts or a fixed error, even on invalid JSON', () => {
  const run = (input: string) =>
    spawnSync(
      process.execPath,
      ['--import', 'tsx', 'scripts/deployment/checkRehearsalMail.ts'],
      { input, env: { ...env, PATH: process.env.PATH }, encoding: 'utf8' },
    )
  const ok = run(JSON.stringify(plan))
  expect(ok.status).toBe(0)
  expect(JSON.parse(ok.stdout)).toEqual(checkRehearsalMail(plan, env))
  for (const input of [plan.recipients, JSON.stringify({ ...plan, planned: 5 })]) {
    const result = run(input)
    expect(result.status).toBe(1)
    expect(result.stdout).toBe('')
    expect(result.stderr.trim()).toBe(
      'Rehearsal mail settings or daily allowance could not be verified',
    )
  }
})
