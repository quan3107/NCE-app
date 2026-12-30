/**
 * tests/scripts/rehearsalAccounts.test.ts — reject unapproved targets and
 * credentials before opening a database or contacting any provider.
 */
import { randomBytes } from 'node:crypto'
import { expect, it } from 'vitest'
import { checkFixtures } from '../../scripts/deployment/rehearsalAccounts.js'

const target = {
  account: 'a'.repeat(32),
  bucket: 'private-test',
  jurisdiction: 'default',
  recipients: 'teacher@example.invalid,student@example.invalid,peer@example.invalid',
}
const approval = {
  ...target,
  environment: 'rehearsal',
  cluster: '7000000000000000000',
  operation: 'create-synthetic-class',
}
const settings = {
  ...target,
  mode: 'production',
  database: 'postgres:5432/nce',
  mail: 'rehearsal',
}
const login = (role: string) => ({
  email: role + '@example.invalid',
  password: randomBytes(24).toString('hex'),
})
const accounts = {
  teacher: login('teacher'),
  student: login('student'),
  peer: login('peer'),
}

it('requires exact approval of the configured private targets', () => {
  expect(checkFixtures({ approval, settings, accounts }).cluster).toBe(approval.cluster)
  for (const change of [
    { database: 'other:5432/nce' },
    { mode: 'development' },
    { mail: 'production' },
    { account: 'b'.repeat(32) },
    { bucket: 'another' },
    { jurisdiction: 'eu' },
    { recipients: '' },
    { recipients: target.recipients + ',extra@example.invalid' },
  ]) {
    expect(() =>
      checkFixtures({ approval, settings: { ...settings, ...change }, accounts }),
    ).toThrow()
  }
  expect(() =>
    checkFixtures({
      approval: { ...approval, environment: 'production' },
      settings,
      accounts,
    }),
  ).toThrow()
})

it('requires three distinct approved credentials', () => {
  for (const peer of [
    login('other'),
    accounts.teacher,
    { ...accounts.peer, password: accounts.teacher.password },
    { ...accounts.peer, password: randomBytes(32).toString('hex') },
    { ...accounts.peer, role: 'admin' },
  ]) {
    expect(() =>
      checkFixtures({ approval, settings, accounts: { ...accounts, peer } }),
    ).toThrow()
  }
})
