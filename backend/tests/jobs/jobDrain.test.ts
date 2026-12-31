// tests/jobs/jobDrain.test.ts holds a real pg-boss worker at its SQL boundary.
import { setImmediate } from 'node:timers/promises'
import PgBoss from 'pg-boss'
import { it, vi, expect } from 'vitest'
import { trackWorkerPolls } from '../../src/jobs/jobDrain.js'
import { deferred } from '../setup/deferred.js'

it('stops new polling and waits for an outstanding fetch, handler and acknowledgment', async () => {
  const name = 'drain.test'
  const fetched = deferred<{ rows: unknown[] }>()
  const written = deferred()
  const ack = deferred<{ rows: unknown[] }>()
  // The real manager reads table existence, schema version and queue cache
  // during startup. Only SQL is replaced, so work/offWork use real scheduling.
  const query = vi
    .fn()
    .mockResolvedValueOnce({ rows: [{ name: 'version' }] })
    .mockResolvedValueOnce({ rows: [{ version: 26 }] })
    .mockResolvedValueOnce({ rows: [{ name, table: 'job', policy: 'standard' }] })
    .mockReturnValueOnce(fetched.promise)
    .mockReturnValueOnce(ack.promise)
    .mockResolvedValue({ rows: [{ count: 1 }] })
  const boss = new PgBoss({
    db: { executeSql: query },
    migrate: false,
    schedule: false,
    supervise: false,
  })
  await boss.start()
  const drain = trackWorkerPolls(boss)
  const handler = vi.fn(() => written.promise)
  const finished = vi.fn()
  try {
    await boss.work(name, handler)
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(4))
    const waiting = drain().then(finished)
    await setImmediate()
    expect(finished).not.toHaveBeenCalled()
    fetched.resolve({
      rows: [{ id: '00000000-0000-4000-9000-000000000001', expireInSeconds: 30 }],
    })
    await vi.waitFor(() => expect(handler).toHaveBeenCalledOnce())
    await setImmediate()
    expect(finished).not.toHaveBeenCalled()
    written.resolve()
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(5))
    await setImmediate()
    expect(finished).not.toHaveBeenCalled()
    ack.resolve({ rows: [{ count: 1 }] })
    await waiting
    expect(finished).toHaveBeenCalledOnce()
  } finally {
    fetched.resolve({ rows: [] })
    written.resolve()
    ack.resolve({ rows: [{ count: 1 }] })
    await boss.stop({ graceful: true, wait: true })
  }
})
