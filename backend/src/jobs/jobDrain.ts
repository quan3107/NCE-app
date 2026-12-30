// src/jobs/jobDrain.ts follows application polls through dispatch and acknowledgment.
import type PgBoss from 'pg-boss'
import { setImmediate } from 'node:timers/promises'

// pg-boss 11 reports loaded jobs as work in progress, excluding unresolved
// fetches. offWork stops the next poll but the current one may still dispatch.
export function trackWorkerPolls(boss: PgBoss) {
  const queues = new Set<string>()
  const pending = new Set<Promise<unknown>>()

  function track<T>(work: Promise<T>) {
    pending.add(work)
    const done = () => pending.delete(work)
    void work.then(done, done)
    return work
  }

  // The manager and getDb() share this instance. Observe the public SQL
  // adapter before registering workers, including queue lookups and acks.
  const db = boss.getDb()
  const execute = db.executeSql.bind(db)
  db.executeSql = (text, values) => track(execute(text, values))

  // Preserve all work(name, [options], callback) forms. A handler may
  // outlive pg-boss's job expiration timer, so track its own promise too.
  boss.work = new Proxy(boss.work, {
    apply(register, receiver, args: unknown[]) {
      const name = args[0]
      const handler = args.pop()
      if (typeof name !== 'string' || typeof handler !== 'function')
        throw new TypeError('Invalid worker registration')
      queues.add(name)
      args.push((...jobs: unknown[]) => track(Promise.resolve(handler(...jobs))))
      return Reflect.apply(register, receiver, args)
    },
  })

  return async function drainPolls() {
    await Promise.all(Array.from(queues, (name) => boss.offWork(name)))
    // Give promise continuations from a completed fetch a turn to dispatch
    // the handler and from a settled handler to start its acknowledgment.
    for (;;) {
      await setImmediate()
      if (!pending.size) return
      await Promise.allSettled(pending)
    }
  }
}
