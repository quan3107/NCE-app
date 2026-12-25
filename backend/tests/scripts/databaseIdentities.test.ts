/**
 * tests/scripts/databaseIdentities.test.ts — exercise deployment URL checks.
 * Use disposable inputs and compare accepted decoding with the actual pg driver.
 */
import pg from 'pg'
import { expect, it } from 'vitest'
import { assertDatabaseIdentities } from '../../scripts/deployment/databaseIdentities.js'

const target = 'postgres:5432/nce'
const runtime = `postgresql://nce%5Fruntime:synthetic%40one@${target}`
const jobs = `postgres://nce_job_runner:synthetic%3Atwo@${target}?sslmode=verify-full`

function check(api = runtime, worker = jobs, approved = target) {
  assertDatabaseIdentities({ DATABASE_URL: api, JOB_DATABASE_URL: worker }, approved)
}

it('matches pg decoding without opening a connection', () => {
  check()
  const client = new pg.Client({ connectionString: runtime })
  expect(client.user).toBe('nce_runtime')
  expect(client.password).toBe('synthetic@one')
  expect(client.database).toBe('nce')
  expect(new pg.Client({ connectionString: jobs }).user).toBe('nce_job_runner')
})

it.each([
  'PGOPTIONS',
  'PGUSER',
  'PGPASSWORD',
  'PGSSLMODE',
  'PGHOSTADDR',
  'pgport',
  'PgDatabase',
])('rejects inherited %s even with two complete URLs', (name) => {
  const env = {
    DATABASE_URL: runtime,
    JOB_DATABASE_URL: jobs,
    [name]: 'synthetic-private',
  }
  expect(() => assertDatabaseIdentities(env, target)).toThrow(
    /^Require separate nce_runtime and nce_job_runner credentials on the approved database$/,
  )
})

it('ignores unset and empty driver overrides', () => {
  assertDatabaseIdentities(
    {
      DATABASE_URL: runtime,
      JOB_DATABASE_URL: jobs,
      PGOPTIONS: '',
      PGUSER: undefined,
    },
    target,
  )
})

it('requires both URLs and an independently approved database', () => {
  for (const env of [{}, { DATABASE_URL: runtime }, { JOB_DATABASE_URL: jobs }]) {
    expect(() => assertDatabaseIdentities(env, target)).toThrow()
  }
  expect(() => check(runtime, jobs, 'other:5432/nce')).toThrow()
})

it.each([
  [jobs, runtime],
  [runtime, runtime],
  [runtime, jobs.replace('nce_job_runner', 'postgres')],
  [runtime.replace('nce%5Fruntime', 'postgres'), jobs],
  [runtime, jobs.replace('synthetic%3Atwo', '%73ynthetic%40one')],
  ...[
    '',
    'invalid',
    runtime.replace('synthetic%40one', ''),
    runtime.replace('%40', '%00'),
    runtime.replace('%40', '%zz'),
    runtime.replace('5432', '5433'),
    runtime.replace(':5432', ''),
    runtime.replace('@postgres', '@untrusted'),
    runtime.replace('@', '@user@'),
    runtime.replace('/nce', '/other'),
    runtime.replace('/nce', '/other/../nce'),
    runtime + '#fragment',
    runtime + '?user=postgres',
    runtime + '?host=other',
    runtime + '?sslmode=verify-full&password=synthetic',
  ].map((value) => [value, jobs]),
])('rejects invalid or ambiguous identities without echoing input %#', (api, worker) => {
  expect(() => check(api, worker)).toThrow(
    /^Require separate nce_runtime and nce_job_runner credentials on the approved database$/,
  )
})
