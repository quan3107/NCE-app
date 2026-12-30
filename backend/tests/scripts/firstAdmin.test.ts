/**
 * tests/scripts/firstAdmin.test.ts — keep initial admin approval bound to a
 * single installation and keep elevated roles out of self-registration.
 */
import { randomBytes } from 'node:crypto'
import { expect, it } from 'vitest'
import { firstAdmin } from '../../scripts/deployment/firstAdmin.js'
import { registerAccountSchema } from '../../src/modules/auth/auth.schema.js'

const approved = {
  environment: 'rehearsal',
  cluster: '7000000000000000000',
  email: 'owner@example.invalid',
  password: randomBytes(24).toString('hex'),
  approval: 'create-first-admin:rehearsal:7000000000000000000:nce:owner@example.invalid',
}

it('requires matching private approval and a generated credential', () => {
  expect(firstAdmin.safeParse(approved).success).toBe(true)
  for (const change of [
    { approval: '' },
    { environment: 'production' },
    { cluster: '7100000000000000000' },
    { email: 'other@example.invalid' },
    { password: randomBytes(8).toString('hex') },
    { password: randomBytes(32).toString('hex') },
    { role: 'admin' },
  ]) {
    expect(firstAdmin.safeParse({ ...approved, ...change }).success).toBe(false)
  }
})

it('allows self-registration only as a student or teacher', () => {
  const input = {
    fullName: 'Test User',
    email: approved.email,
    password: approved.password,
  }
  for (const role of ['student', 'teacher', 'admin']) {
    expect(registerAccountSchema.safeParse({ ...input, role }).success).toBe(
      role !== 'admin',
    )
  }
})
