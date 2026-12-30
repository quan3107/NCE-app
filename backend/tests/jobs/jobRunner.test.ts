/**
 * File: tests/jobs/jobRunner.test.ts
 * Purpose: Verify pg-boss uses its dedicated database identity.
 * Why: The NOINHERIT application login must never access owner-only job tables.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  boss: {
    getDb: vi.fn(),
    offWork: vi.fn(),
    createQueue: vi.fn(),
    on: vi.fn(),
    schedule: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    work: vi.fn(),
  },
  constructor: vi.fn(),
  register: vi.fn(),
  clear: vi.fn(),
}))

vi.mock('pg-boss', () => ({
  default: class PgBoss {
    constructor(options: unknown) {
      mocks.constructor(options)
      return mocks.boss
    }
  },
}))

vi.mock('../../src/config/env.js', () => ({
  config: {
    databaseUrl: 'postgres://nce_runtime:runtime@localhost/nce',
    jobDatabaseUrl: 'postgres://nce_job_runner:jobs@localhost/nce',
  },
}))

vi.mock('../../src/config/logger.js', () => ({
  logger: {
    error: vi.fn(),
    info: vi.fn(),
  },
}))

vi.mock('../../src/jobs/aiFeedbackJob.js', () => ({
  registerAiFeedbackJobs: vi.fn(),
}))

vi.mock('../../src/jobs/cleanupJob.js', () => ({
  registerCleanupJobs: vi.fn(),
}))

vi.mock('../../src/jobs/notificationJob.js', () => ({
  registerNotificationJobs: mocks.register,
}))

vi.mock('../../src/jobs/aiFeedbackJob.enqueue.js', () => ({
  clearJobRunnerBoss: mocks.clear,
  setJobRunnerBoss: vi.fn(),
}))

describe('job runner database identity', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.resetModules()
    mocks.boss.work = vi.fn()
    mocks.boss.getDb.mockReturnValue({ executeSql: vi.fn() })
    mocks.boss.start.mockResolvedValue(mocks.boss)
  })

  it('does nothing on paused shutdown and clears a started runner exactly once', async () => {
    const { startJobRunner, stopJobRunner } = await import('../../src/jobs/jobRunner.js')
    await stopJobRunner()
    expect(mocks.boss.stop).not.toHaveBeenCalled()
    await startJobRunner()
    await stopJobRunner()
    await stopJobRunner()
    expect(mocks.boss.stop).toHaveBeenCalledExactlyOnceWith({
      graceful: true,
      wait: true,
      timeout: 130_000,
    })
    expect(mocks.clear).toHaveBeenCalledOnce()
  })

  it('waits for in-flight registration before draining', async () => {
    const { startJobRunner, stopJobRunner } = await import('../../src/jobs/jobRunner.js')
    let finish!: () => void
    mocks.register.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve
      }),
    )
    const starting = startJobRunner()
    const stopping = stopJobRunner()
    await vi.waitFor(() => expect(mocks.register).toHaveBeenCalledOnce())
    expect(mocks.boss.stop).not.toHaveBeenCalled()
    finish()
    await Promise.all([starting, stopping])
    expect(mocks.boss.stop).toHaveBeenCalledOnce()
    expect(mocks.clear).toHaveBeenCalledOnce()
  })

  it('keeps the pool open through a final fetch, write and completion on stop', async () => {
    const { startJobRunner, stopJobRunner } = await import('../../src/jobs/jobRunner.js')
    const fetched = Promise.withResolvers<void>()
    const written = Promise.withResolvers<void>()
    const acknowledged = Promise.withResolvers<void>()
    const db = mocks.boss.getDb()
    const sql = db.executeSql
      .mockReturnValueOnce(fetched.promise)
      .mockReturnValueOnce(acknowledged.promise)
    const handle = vi.fn(() => written.promise)
    mocks.boss.work.mockImplementationOnce((_name, handler) => {
      void db
        .executeSql('fetch')
        .then(handler)
        .then(() => db.executeSql('complete'))
      return Promise.resolve('worker')
    })
    mocks.register.mockImplementationOnce((boss) => boss.work('final', handle))
    await startJobRunner()
    const stopping = stopJobRunner()
    await vi.waitFor(() => expect(mocks.boss.offWork).toHaveBeenCalledWith('final'))
    expect(mocks.boss.stop).not.toHaveBeenCalled()
    fetched.resolve()
    await vi.waitFor(() => expect(handle).toHaveBeenCalledOnce())
    expect(mocks.boss.stop).not.toHaveBeenCalled()
    written.resolve()
    await vi.waitFor(() => expect(sql).toHaveBeenCalledWith('complete', undefined))
    expect(mocks.boss.stop).not.toHaveBeenCalled()
    acknowledged.resolve()
    await stopping
    expect(mocks.boss.stop).toHaveBeenCalledOnce()
    expect(mocks.clear).toHaveBeenCalledOnce()
  })

  it('cleans up partial registration without swallowing the failure', async () => {
    const { startJobRunner, stopJobRunner } = await import('../../src/jobs/jobRunner.js')
    mocks.register.mockRejectedValueOnce(new Error('registration failed'))
    await expect(startJobRunner()).rejects.toThrow('registration failed')
    await stopJobRunner()
    expect(mocks.boss.stop).toHaveBeenCalledOnce()
    expect(mocks.clear).toHaveBeenCalledOnce()
  })

  it('connects with the worker URL and cannot migrate the pgboss schema', async () => {
    const { startJobRunner } = await import('../../src/jobs/jobRunner.js')

    await startJobRunner()

    expect(mocks.constructor).toHaveBeenCalledWith({
      application_name: 'nce-app-jobs',
      connectionString: 'postgres://nce_job_runner:jobs@localhost/nce',
      migrate: false,
    })
    expect(mocks.constructor).not.toHaveBeenCalledWith(
      expect.objectContaining({
        connectionString: 'postgres://nce_runtime:runtime@localhost/nce',
      }),
    )
  })
})
