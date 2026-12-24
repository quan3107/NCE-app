/**
 * File: tests/scripts/runDemoFixtureSeeds.test.ts
 * Purpose: Prove every supplemental demo fixture seed fails closed.
 * Why: Direct and npm entrypoints must reject unsafe targets before database access.
 */
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

const npmCli = process.env.npm_execpath
if (!npmCli) throw new Error('npm_execpath is required for npm entrypoint tests.')
const fixtureSeeds = [
  {
    command: 'seed:demo:ielts-assignments',
    source: 'src/prisma/seedIeltsAssignments.ts',
    success: 'IELTS assignments seed complete',
  },
  {
    command: 'seed:demo:ielts-sandbox',
    source: 'src/prisma/seedIeltsSandbox.ts',
    success: 'IELTS sandbox seed complete',
  },
  {
    command: 'seed:demo:nce-content',
    source: 'src/prisma/seedNceContent.ts',
    success: 'NCE content seed complete',
  },
] as const
// The shared policy suite covers both failures in detail. Exercise each fixture
// once via the owner launcher and once directly, with no reachable database.
const remote = 'postgresql://owner:secret@127.0.0.2:1/nce_demo'
const unconfirmed = 'postgresql://owner:secret@127.0.0.1:1/nce_demo'

function environment(databaseUrl: string, npmEntrypoint: boolean) {
  const childEnvironment = { ...process.env }
  delete childEnvironment.DATABASE_URL
  delete childEnvironment.DEMO_SEED_CONFIRM_DATABASE
  childEnvironment.NODE_ENV = 'development'
  childEnvironment.DIRECT_DATABASE_CA_CERT_PATH = resolve('tests/fixtures/demo-ca.pem')
  childEnvironment[npmEntrypoint ? 'DIRECT_URL' : 'DATABASE_URL'] = databaseUrl
  if (!npmEntrypoint) delete childEnvironment.DIRECT_URL
  return childEnvironment
}

function assertFailedBeforeDatabase(
  result: ReturnType<typeof spawnSync>,
  error: RegExp,
  success: string,
) {
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`
  expect(result.status).not.toBe(0)
  expect(output).toMatch(error)
  expect(output).not.toContain(success)
  expect(output).not.toMatch(/Can't reach database server|ECONNREFUSED|P1001/)
}

describe('supplemental demo fixture seed policy', () => {
  for (const fixture of fixtureSeeds) {
    it(`rejects a remote target through ${fixture.command}`, () => {
      const result = spawnSync(
        process.execPath,
        [npmCli, 'run', fixture.command, '--silent'],
        {
          encoding: 'utf8',
          env: environment(remote, true),
          timeout: 8_000,
        },
      )

      assertFailedBeforeDatabase(result, /loopback database/, fixture.success)
    })

    it(`rejects an unconfirmed loopback target through ${fixture.source}`, () => {
      const result = spawnSync(process.execPath, ['--import', 'tsx', fixture.source], {
        encoding: 'utf8',
        env: environment(unconfirmed, false),
        timeout: 8_000,
      })

      assertFailedBeforeDatabase(
        result,
        /DEMO_SEED_CONFIRM_DATABASE=nce_demo/,
        fixture.success,
      )
    })
  }
})
