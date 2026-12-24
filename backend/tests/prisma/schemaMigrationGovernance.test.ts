/**
 * File: backend/tests/prisma/schemaMigrationGovernance.test.ts
 * Purpose: Check reconciliation constraints and hosted schema details.
 * Why: Applied migrations and hosted schema drift must fail deterministically before deployment.
 */

import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

const repositoryRoot = path.resolve(import.meta.dirname, '../../..')

async function readRepositoryFile(relativePath: string): Promise<string> {
  return readFile(path.join(repositoryRoot, relativePath), 'utf8')
}

describe('schema and migration governance', () => {
  it('keeps pending migration checks distinct from exact deployment checks', async () => {
    const { scripts } = JSON.parse(await readRepositoryFile('backend/package.json'))
    for (const mode of ['pending', 'exact']) {
      const command = scripts[`prisma:migrations:verify:${mode}`]
      expect(command.match(/--database-\S+/g)).toEqual([`--database-${mode}`])
    }
  })

  it('pins migration line endings', async () => {
    const attributes = await readRepositoryFile('.gitattributes')

    expect(attributes).toContain(
      'backend/src/prisma/migrations/**/migration.sql text eol=lf',
    )
  })

  it('guards nullable contract columns before enforcing them', async () => {
    const migration = await readRepositoryFile(
      'backend/src/prisma/migrations/20260714153000_reconcile_application_schema/migration.sql',
    )

    expect(migration).toContain("SET lock_timeout = '5s'")
    expect(migration).toContain('cms_content_items_required_fields_check')
    expect(migration).toContain('ielts_assignment_types_required_fields_check')
    expect(migration).toMatch(/VALIDATE CONSTRAINT[\s\S]*SET NOT NULL/)
    expect(migration).toContain(
      'CREATE INDEX "cms_content_items_section_id_sort_order_is_active_idx"',
    )
    expect(migration).toContain('CREATE INDEX "nce_exercise_attempts_student_id_idx"')
    expect(migration).toContain(
      'CREATE INDEX "user_dashboard_widget_preferences_widget_definition_id_idx"',
    )
  })

  it('keeps hosted defaults, keys, foreign-key actions, and useful indexes explicit', async () => {
    const schema = await readRepositoryFile('backend/src/prisma/schema.prisma')

    expect(schema).toContain('@default(dbgenerated("gen_random_uuid()"))')
    expect(schema).toMatch(
      /model IeltsAssignmentType[\s\S]*@@id\(\[id, configVersion\]\)/,
    )
    expect(schema).toMatch(
      /permission\s+Permission\s+@relation\([^\n]*onDelete: Cascade, onUpdate: NoAction\)/,
    )
    expect(schema).toContain(
      '@@unique([policyId, acceptToken], map: "file_upload_allowed_types_policy_token_key")',
    )
    expect(schema).toContain(
      '@@index([pageId, sortOrder], map: "idx_cms_sections_page_id_sort")',
    )
  })
})
