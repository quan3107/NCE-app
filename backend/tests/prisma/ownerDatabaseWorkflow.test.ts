/**
 * File: tests/prisma/ownerDatabaseWorkflow.test.ts
 * Purpose: Lock owner-only database tooling and request-role normalization.
 * Why: Deployment credentials and elevated request roles must stay out of runtime.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const readBackend = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8')
const readRepo = (path: string) =>
  readFileSync(resolve(process.cwd(), '..', path), 'utf8')

const packageJson = JSON.parse(readBackend('package.json')) as {
  scripts: Record<string, string>
}
const ownerEnvironment = readBackend('.env.local.example')
const ownerJobRunner = readBackend('scripts/runOwnerJob.ts')
const prismaConfig = readBackend('prisma.config.ts')
const runtimeRoleProbe = readBackend('tests/prisma/runtimeRoleBoundary.probe.sql')
const normalizationMigration = readBackend(
  'src/prisma/migrations/20260714100000_normalize_backend_request_roles/migration.sql',
)
const ciWorkflow = readRepo('.github/workflows/ci.yml')
const rolloutRunbook = readRepo('docs/supabase-data-api-runtime-boundary.md')
const bootstrapRunbook = readRepo('docs/production-database-bootstrap.md')
const demoSeed = readBackend('src/prisma/seed.ts')
const ieltsAssignmentSeed = readBackend('src/prisma/seedIeltsAssignments.ts')
const ieltsSandboxSeed = readBackend('src/prisma/seedIeltsSandbox.ts')
const nceContentSeed = readBackend('src/prisma/seedNceContent.ts')
const referenceSeed = readBackend('src/prisma/seedReference.ts')
const referenceLock = readBackend('src/prisma/referenceBootstrapLock.ts')
const ieltsSeed = readBackend('src/prisma/seedIeltsConfig.ts')
const navigationSeed = readBackend('src/prisma/seeds/navigation.seed.ts')
const cmsSeed = readBackend('src/prisma/seeds/cmsContent.seed.ts')
const referenceDatabaseTest = readBackend(
  'tests/prisma/referenceBootstrap.database.test.ts',
)

describe('owner-only database workflow', () => {
  it('scopes owner credentials to approved child commands', () => {
    expect(ownerEnvironment).toContain('DIRECT_URL=')
    expect(ownerEnvironment).toContain('DIRECT_DATABASE_CA_CERT_PATH=')
    expect(ownerEnvironment).not.toContain('DATABASE_URL=')
    expect(ownerJobRunner).toContain("resolve(directory, '.env.local')")
    expect(ownerJobRunner).toContain('DIRECT_URL: connectionUrl')
    expect(ownerJobRunner).toContain('DATABASE_URL: connectionUrl')
    expect(ownerJobRunner).toContain("url.searchParams.set('sslaccept', 'strict')")
    expect(ownerJobRunner).toContain("url.searchParams.set('sslmode', 'verify-full')")
    expect(prismaConfig).toContain('DIRECT_URL is required for Prisma migration commands')
    expect(prismaConfig).not.toContain(
      'process.env.DIRECT_URL ?? process.env.DATABASE_URL',
    )
    for (const script of [
      'prisma:migrate',
      'prisma:status',
      'prisma:deploy',
      'prisma:migrate:deploy',
      'prisma:diff',
      'pgboss:install',
      'seed:demo',
      'seed:reference',
      'seed:ielts-config',
      'seed:demo:ielts-assignments',
      'seed:demo:ielts-sandbox',
      'seed:cms',
      'seed:demo:nce-content',
      'seed:navigation',
    ]) {
      expect(packageJson.scripts[script]).toContain('scripts/runOwnerJob.ts')
    }
    expect(packageJson.scripts['verify:ielts-config']).toBe(
      'tsx src/prisma/verifyIeltsConfig.ts',
    )
    for (const removedScript of [
      'seed:ielts',
      'seed:ielts-sandbox',
      'seed:nce-content',
    ]) {
      expect(packageJson.scripts[removedScript]).toBeUndefined()
    }
    expect(ciWorkflow).toContain('- name: Seed backend CMS test content')
    expect(ciWorkflow).toContain('CREATE ROLE authenticator NOLOGIN')
    expect(ciWorkflow).not.toMatch(
      /- name: Seed backend CMS test content[\s\S]{0,160}DATABASE_URL:/,
    )
  })

  it('closes the external pool in direct seed commands', () => {
    for (const commandSource of [
      demoSeed,
      ieltsAssignmentSeed,
      ieltsSandboxSeed,
      nceContentSeed,
      referenceSeed,
      ieltsSeed,
      navigationSeed,
      cmsSeed,
    ]) {
      expect(commandSource).toMatch(/shutdownPrisma\(\)|\.finally\(shutdownPrisma\)/)
      expect(commandSource).not.toContain('await basePrisma.$disconnect()')
      expect(commandSource).not.toContain('await prisma.$disconnect()')
    }
  })

  it('gates every executable demo fixture before database access', () => {
    for (const commandSource of [
      demoSeed,
      ieltsAssignmentSeed,
      ieltsSandboxSeed,
      nceContentSeed,
    ]) {
      expect(commandSource).toContain('assertDemoSeedTarget()')
    }
    for (const script of [
      'seed:demo:ielts-assignments',
      'seed:demo:ielts-sandbox',
      'seed:demo:nce-content',
    ]) {
      expect(bootstrapRunbook).toContain(script)
    }
    expect(bootstrapRunbook).toMatch(
      /Never run any\s+`seed:demo\*` command in a production migration or bootstrap sequence\./,
    )
  })

  it('pins the locked reference bootstrap to read committed', () => {
    expect(referenceLock).toContain('REFERENCE_BOOTSTRAP_LOCK_ID')
    expect(referenceLock).toContain('pg_advisory_xact_lock')
    expect(referenceLock).toContain("SET LOCAL lock_timeout = '60s'")
    expect(referenceLock).toContain('SET LOCAL lock_timeout = DEFAULT')
    expect(referenceLock).toContain(
      'isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted',
    )
    expect(referenceLock).toContain('timeout: 120_000')
    expect(referenceSeed).toContain('runWithReferenceBootstrapLock')
    expect(navigationSeed).toContain('runWithReferenceBootstrapLock')
    expect(ieltsSeed).toContain('runWithReferenceBootstrapLock')
    expect(referenceDatabaseTest).toContain('REFERENCE_BOOTSTRAP_LOCK_ID')
    expect(referenceDatabaseTest).toContain('pg_advisory_xact_lock')
  })

  it('gives each standalone CMS transaction an explicit seed timeout', () => {
    expect(cmsSeed).toMatch(
      /\$transaction\(\(tx\) => createPageIfMissing\(tx, page\), \{\s+timeout: 60_000,/,
    )
  })

  it('keeps the database entrypoint suite inside the requested test scope', () => {
    expect(packageJson.scripts.posttest).toBeUndefined()
    expect(packageJson.scripts.test).toContain(
      'RUN_REFERENCE_BOOTSTRAP_ENTRYPOINT_TEST=true',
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
    expect(ciWorkflow).toContain('CREATE ROLE nce_app_anon LOGIN CREATEDB CREATEROLE')
    expect(ciWorkflow).toContain(
      'CREATE ROLE nce_app_authenticated LOGIN CREATEDB CREATEROLE',
    )
    expect(runtimeRoleProbe).toContain('backend request role attributes are unsafe')
    expect(runtimeRoleProbe).toContain('authenticator can assume a backend request role')
  })

  it('rejects unreviewed runtime role memberships', () => {
    expect(runtimeRoleProbe).toContain("member.rolname = 'nce_runtime'")
    expect(runtimeRoleProbe).toContain("grantor.rolname = 'postgres'")
    expect(runtimeRoleProbe).toContain(
      'nce_runtime memberships do not match the reviewed SET-only roles',
    )
    expect(ciWorkflow).toContain('CREATE ROLE nce_unreviewed_runtime_role NOLOGIN;')
    expect(ciWorkflow).toContain(
      'runtime role probe accepted an unexpected nce_runtime membership',
    )
    expect(ciWorkflow).toContain('DROP ROLE nce_unreviewed_runtime_role;')
    expect(rolloutRunbook).toContain('exactly three reviewed SET-only memberships')
  })
})
