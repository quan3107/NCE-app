/**
 * scripts/deployment/firstAdmin.ts — create the initial administrator once.
 * Read the approved target and fresh login from private stdin, never argv.
 */
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { stdin } from 'node:process'
import { text } from 'node:stream/consumers'
import { fileURLToPath } from 'node:url'
import bcrypt from 'bcrypt'
import { z } from 'zod'
import { clusterId, freshPassword, onAccountTarget } from './accountTarget.js'

export const firstAdmin = z
  .strictObject({
    environment: z.enum(['rehearsal', 'production']),
    cluster: clusterId,
    email: z.email().max(254).toLowerCase(),
    password: freshPassword,
    approval: z.string(),
  })
  .refine(
    (input) =>
      input.approval ===
      `create-first-admin:${input.environment}:${input.cluster}:nce:${input.email}`,
  )

async function main() {
  const input = firstAdmin.parse(JSON.parse(await text(stdin)))
  if (process.env.DIRECT_URL?.includes(input.password))
    throw new Error('Reused credential')
  const hash = await bcrypt.hash(input.password, 12)
  await onAccountTarget(input.cluster, async (client, environment) => {
    if (environment !== null) throw new Error('Already initialized')
    // This is a first-install job. Never promote or replace any existing user.
    const result = await client.query(
      `
      INSERT INTO public.users
        (id, email, password_hash, full_name, role, status, "updatedAt")
      SELECT $1, $2, $3, 'Initial Administrator', 'admin', 'active', now()
      WHERE NOT EXISTS (SELECT FROM public.users)
    `,
      [randomUUID(), input.email, hash],
    )
    if (result.rowCount !== 1) throw new Error('Expected an empty installation')
    // A demotion or deletion must never re-enable this job.
    await client.query(
      input.environment === 'rehearsal'
        ? "ALTER DATABASE nce SET nce.bootstrap = 'rehearsal'"
        : "ALTER DATABASE nce SET nce.bootstrap = 'production'",
    )
  })
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    await main()
    console.log('First administrator created')
  } catch {
    console.error(
      'First administrator job failed. Check approval, target and installation state privately.',
    )
    process.exitCode = 1
  }
}
