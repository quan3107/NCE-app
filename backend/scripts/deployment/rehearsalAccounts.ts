/**
 * scripts/deployment/rehearsalAccounts.ts — create a small, private practice
 * class only after comparing the release settings with independent approval.
 */
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { stdin } from 'node:process'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { approvedRecipients } from '../../src/config/rehearsalMail.js'
import { clusterId, freshPassword, onAccountTarget } from './accountTarget.js'
import { addCoursework } from './rehearsalCoursework.js'
import { addLessons } from './rehearsalLessons.js'

const target = z.strictObject({
  account: z.string().regex(/^[a-f0-9]{32}$/),
  jurisdiction: z.enum(['default', 'eu', 'us', 'fedramp']),
  bucket: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
  recipients: z.string().min(1),
})
const login = z.strictObject({ email: z.email(), password: freshPassword })
const request = z.strictObject({
  approval: target.extend({
    cluster: clusterId,
    environment: z.literal('rehearsal'),
    operation: z.literal('create-synthetic-class'),
  }),
  settings: target.extend({
    mail: z.literal('rehearsal'),
    database: z.literal('postgres:5432/nce'),
    mode: z.literal('production'),
  }),
  accounts: z.strictObject({ teacher: login, student: login, peer: login }),
})

export function checkFixtures(raw: unknown) {
  const { approval, settings, accounts } = request.parse(raw)
  for (const key of ['account', 'jurisdiction', 'bucket', 'recipients'] as const) {
    if (approval[key] !== settings[key]) throw new Error('Unapproved release settings')
  }
  const recipients = approvedRecipients(approval.recipients)
  const users = Object.values(accounts)
  if (
    users.some((user) => !recipients.has(user.email)) ||
    new Set(users.map((user) => user.email)).size !== users.length ||
    new Set(users.map((user) => user.password)).size !== users.length
  ) {
    throw new Error('Require distinct approved rehearsal accounts')
  }
  return { cluster: approval.cluster, accounts }
}

async function main() {
  const { cluster, accounts } = checkFixtures(JSON.parse(await text(stdin)))
  const roles = ['teacher', 'student', 'peer'] as const
  const logins = await Promise.all(
    roles.map(async (key) => ({
      id: randomUUID(),
      email: accounts[key].email,
      name: {
        teacher: 'Practice Teacher',
        student: 'Practice Student',
        peer: 'Practice Peer',
      }[key],
      role: key === 'teacher' ? 'teacher' : 'student',
      hash: await bcrypt.hash(accounts[key].password, 12),
    })),
  )

  await onAccountTarget(cluster, async (client, environment) => {
    if (environment !== 'rehearsal') throw new Error('Expected a rehearsal installation')
    const result = await client.query<{ password_hash: string }>(`
      SELECT password_hash FROM public.users
      WHERE role = 'admin' AND status = 'active' AND "deletedAt" IS NULL
        AND (SELECT count(*) FROM public.users) = 1
    `)
    if (result.rowCount !== 1 || !result.rows[0].password_hash) {
      throw new Error('Expected only the first administrator')
    }
    for (const user of Object.values(accounts)) {
      if (await bcrypt.compare(user.password, result.rows[0].password_hash)) {
        throw new Error('Reused administrator credential')
      }
    }
    for (const user of logins) {
      await client.query(
        `
        INSERT INTO public.users
          (id, email, password_hash, full_name, role, status, "createdAt", "updatedAt")
        VALUES ($1, $2, $3, $4, $5, 'active', now() - interval '15 days', now())
      `,
        [user.id, user.email, user.hash, user.name, user.role],
      )
    }
    const listening = await addCoursework(
      client,
      logins[0].id,
      logins[1].id,
      logins[2].id,
    )
    await addLessons(client, listening)
  })
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    await main()
    console.log('Rehearsal fixtures created')
  } catch {
    console.error(
      'Rehearsal job failed. Verify private approvals, settings and database state.',
    )
    process.exitCode = 1
  }
}
