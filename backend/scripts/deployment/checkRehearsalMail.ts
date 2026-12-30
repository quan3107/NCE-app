// scripts/deployment/checkRehearsalMail.ts compares independently approved mail settings and a daily send plan offline.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { approvedRecipients } from '../../src/config/rehearsalMail.js'

const dailyLimit = 300
const sends = z.int().nonnegative().max(dailyLimit)
const planSchema = z.strictObject({
  senderName: z
    .string()
    .min(1)
    .regex(/^[^\r\n]+$/)
    .refine((name) => name === name.trim()),
  senderEmail: z.email(),
  recipients: z.string(),
  accountUsed: sends,
  pending: sends,
  planned: sends,
  retries: sends,
  otherTraffic: sends,
  reserve: sends.min(1),
})

export function checkRehearsalMail(input: unknown, env: NodeJS.ProcessEnv) {
  const result = planSchema.safeParse(input)
  if (!result.success) return null
  const plan = result.data
  if (
    env.NODE_ENV !== 'production' ||
    env.NCE_MAIL_ENVIRONMENT !== 'rehearsal' ||
    env.BREVO_SENDER_NAME !== plan.senderName ||
    env.BREVO_SENDER_EMAIL !== plan.senderEmail ||
    env.NCE_REHEARSAL_RECIPIENTS !== plan.recipients
  )
    return null
  try {
    const addresses = approvedRecipients(plan.recipients)
    if (addresses.size !== plan.recipients.split(',').length) return null
  } catch {
    return null
  }
  const committed =
    plan.accountUsed + plan.pending + plan.planned + plan.retries + plan.otherTraffic
  if (committed + plan.reserve > dailyLimit) return null
  return {
    dailyLimit,
    committed,
    reserve: plan.reserve,
    remainingAfterReserve: dailyLimit - committed - plan.reserve,
  }
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    const report = checkRehearsalMail(JSON.parse(readFileSync(0, 'utf8')), process.env)
    if (!report) throw new Error()
    console.log(JSON.stringify(report))
  } catch {
    console.error('Rehearsal mail settings or daily allowance could not be verified')
    process.exitCode = 1
  }
}
