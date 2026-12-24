/**
 * File: tests/prisma/ownerDatabaseWorkflow.test.ts
 * Purpose: Lock owner-only database tooling and request-role normalization.
 * Why: Deployment credentials and elevated request roles must stay out of runtime.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'
import {
  REFERENCE_BOOTSTRAP_LOCK_ID,
  runWithReferenceBootstrapLock,
} from '../../src/prisma/referenceBootstrapLock.js'

const readBackend = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
const ownerEnvironment = readBackend('.env.local.example')
const prismaConfig = readBackend('prisma.config.ts')
const normalizationMigration = readBackend(
  'src/prisma/migrations/20260714100000_normalize_backend_request_roles/migration.sql',
)

describe('owner-only database workflow', () => {
  it('runs administrative commands as owner and verifies IELTS as runtime', () => {
    const { scripts } = JSON.parse(readBackend('package.json'))
    for (const name of [
      'prisma:migrate',
      'prisma:status',
      'prisma:migrate:deploy',
      'seed:navigation',
      'seed:ielts-config',
    ]) {
      expect(scripts[name], name).toMatch(/^tsx\s+scripts\/runOwnerJob\.ts\s/)
    }
    expect(scripts['verify:ielts-config']).toMatch(
      /^tsx\s+src\/prisma\/verifyIeltsConfig\.ts\b/,
    )
  })

  it('closes the external pool when standalone seeds finish', () => {
    for (const file of [
      'seedIeltsAssignments.ts',
      'seedIeltsSandbox.ts',
      'seedIeltsConfig.ts',
      'seeds/navigation.seed.ts',
    ]) {
      const source = readBackend(`src/prisma/${file}`)
      expect(source, file).toMatch(/\.finally\(shutdownPrisma\)|await shutdownPrisma\(\)/)
    }
  })

  it('bounds advisory lock waiting separately from the bootstrap transaction', async () => {
    const calls: string[] = []
    const tx = {
      $executeRawUnsafe: (sql: string) => calls.push(sql),
      $queryRawUnsafe: (sql: string) => calls.push(sql),
    }
    const client = {
      $transaction: (
        run: (transaction: typeof tx) => Promise<void>,
        options: unknown,
      ) => {
        expect(options).toMatchObject({
          isolationLevel: 'ReadCommitted',
          maxWait: 60_000,
          timeout: 120_000,
        })
        return run(tx)
      },
    }
    await runWithReferenceBootstrapLock(
      client as unknown as Parameters<typeof runWithReferenceBootstrapLock>[0],
      async () => {
        calls.push('bootstrap')
      },
    )
    expect(calls).toEqual([
      "SET LOCAL lock_timeout = '60s'",
      expect.stringContaining(`pg_advisory_xact_lock(${REFERENCE_BOOTSTRAP_LOCK_ID})`),
      'SET LOCAL lock_timeout = DEFAULT',
      'bootstrap',
    ])
  })

  it('keeps deployment and runtime credentials separate', () => {
    expect(ownerEnvironment).toContain('DIRECT_URL=')
    expect(ownerEnvironment).toContain('DIRECT_DATABASE_CA_CERT_PATH=')
    expect(ownerEnvironment).not.toContain('DATABASE_URL=')
    expect(prismaConfig).toContain('DIRECT_URL is required for Prisma migration commands')
    expect(prismaConfig).not.toContain(
      'process.env.DIRECT_URL ?? process.env.DATABASE_URL',
    )
  })

  it('normalizes request roles without disturbing owner admin rows', () => {
    const executableSql = normalizationMigration.replace(/^--.*$/gm, '').trim()

    expect(executableSql.startsWith('BEGIN;')).toBe(true)
    expect(executableSql.endsWith('COMMIT;')).toBe(true)
    expect(normalizationMigration).toContain(
      'ALTER ROLE nce_app_anon NOLOGIN NOCREATEDB NOCREATEROLE',
    )
    expect(normalizationMigration).toContain(
      'ALTER ROLE nce_app_authenticated NOLOGIN NOCREATEDB NOCREATEROLE',
    )
    expect(normalizationMigration).toContain('NOREPLICATION NOBYPASSRLS')
    expect(normalizationMigration).toContain(
      "pg_has_role('authenticator', role_name, 'MEMBER')",
    )
    expect(normalizationMigration).toContain('member.rolname = CURRENT_USER')
    expect(normalizationMigration).toContain('membership.admin_option')
    expect(normalizationMigration).toContain('NOT membership.inherit_option')
    expect(normalizationMigration).toContain('NOT membership.set_option')
    expect(normalizationMigration).toContain('IF role_state.rolsuper THEN')
  })
})
