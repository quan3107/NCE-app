// src/middleware/requestDrain.ts keeps disconnected clients' async work in the drain.
import type { Router } from 'express'

type Stack = Pick<Router, 'stack'>

// One HTTP process owns one drain, including work intentionally detached
// from a handler so provider latency does not affect the public response.
const active = new Set<Promise<unknown>>()

export function trackPendingWork(work: Promise<unknown>) {
  active.add(work)
  const done = () => active.delete(work)
  void work.then(done, done)
}

// Express 5 exposes the registered layers on its router. Inspect the assembled
// routes once, before listening. A response close alone does not settle the
// promise of a controller that is still writing or enqueueing work.
export function trackRequestWork(router: Stack) {
  const visited = new Set<Stack>()

  function install(current: Stack) {
    if (visited.has(current)) return
    visited.add(current)
    for (const layer of current.stack) {
      const handler = layer.handle
      if (layer.route) {
        install(layer.route)
      } else if ('stack' in handler && Array.isArray(handler.stack)) {
        install(handler as typeof handler & Stack)
      } else if (handler.length <= 3) {
        // Leave four-argument error handlers and Express dispatchers intact.
        layer.handle = (req, res, next) => {
          const result = handler(req, res, next)
          if (result && typeof result.then === 'function') {
            // Return the original promise to Express for normal rejection handling.
            trackPendingWork(Promise.resolve(result))
          }
          return result
        }
      }
    }
  }

  install(router)
  return async function waitForRequests() {
    // A middleware may have passed control to another async handler while
    // the previous group of promises was settling.
    while (active.size > 0) await Promise.allSettled(active)
  }
}
