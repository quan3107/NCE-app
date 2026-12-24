/**
 * File: tests/prisma/ownerDatabaseWorkflow.test.ts
 * Purpose: Lock owner-only database tooling and request-role normalization.
 * Why: Deployment credentials and elevated request roles must stay out of runtime.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const readBackend = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
const ownerEnvironment = readBackend('.env.local.example')
const prismaConfig = readBackend('prisma.config.ts')
const normalizationMigration = readBackend(
  'src/prisma/migrations/20260714100000_normalize_backend_request_roles/migration.sql',
)

describe('owner-only database workflow', () => {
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
