// src/middleware/requestDrain.ts keeps disconnected clients' async work in the drain.
import { Transform } from 'node:stream'
import type {
  ErrorRequestHandler,
  NextFunction,
  Request,
  RequestHandler,
  Router,
} from 'express'

type Stack = Pick<Router, 'stack'>

// One HTTP process owns one drain, including work intentionally detached
// from a handler so provider latency does not affect the public response.
const active = new Set<Promise<unknown>>()

export function trackPendingWork(work: Promise<unknown>) {
  active.add(work)
  const done = () => active.delete(work)
  void work.then(done, done)
}

// Body parsers deliver completion by callback, including when a compressed
// request keeps inflating after the socket closes. Return a promise so the
// drain spans parsing and the handoff to downstream handlers.
export function trackedBodyParser(parse: RequestHandler): RequestHandler {
  return (req, res, next) =>
    new Promise<void>((resolve, reject) => {
      let completed = false
      // body-parser pipes a compressed upload into a zlib transform during
      // synchronous setup. Capture only that pipe, never a downstream one.
      let inflater: Transform | undefined
      const pipe = req.pipe
      const observe = req.headers?.['content-encoding']
        ? new Proxy(pipe, {
            apply(target, receiver, args) {
              if (args[0] instanceof Transform) inflater = args[0]
              return Reflect.apply(target, receiver, args)
            },
          })
        : undefined
      function restorePipe() {
        if (req.pipe === observe) req.pipe = pipe
      }
      // The HTTP parser can finish with compressed bytes still waiting
      // behind backpressure. A fully fed inflater can still produce a write.
      function abandonIncomplete() {
        const interruptedPipe = inflater && !req.readableEnded && !inflater.writableEnded
        if (completed || (req.complete && !interruptedPipe)) return
        completed = true
        if (inflater) {
          req.unpipe(inflater)
          inflater.destroy()
        }
        resolve()
      }
      if (req.destroyed && !req.complete) return abandonIncomplete()
      req.once('close', abandonIncomplete)
      try {
        if (observe) req.pipe = observe
        parse(req, res, (error?: unknown) => {
          restorePipe()
          if (req.destroyed) abandonIncomplete()
          req.off('close', abandonIncomplete)
          if (completed) return
          completed = true
          try {
            next(error)
          } finally {
            resolve()
          }
        })
      } catch (error) {
        req.off('close', abandonIncomplete)
        if (!completed) {
          completed = true
          reject(error)
        }
      } finally {
        restorePipe()
        // Also cover a stream that had closed before parser installation.
        if (req.closed) {
          req.off('close', abandonIncomplete)
          abandonIncomplete()
        }
      }
    })
}

// Express 5 exposes the registered layers on its router. Inspect the assembled
// routes once, before listening. A response close alone does not settle the
// promise of a controller that is still writing or enqueueing work.
export function trackRequestWork(router: Stack & { handle?: RequestHandler }) {
  const visited = new Set<Stack>()
  // Express can defer a subrouter's return with setImmediate. The previous
  // handler may have settled before the next route has even been selected.
  const handoffs = new WeakMap<Request, () => void>()

  function arrive(req: Request) {
    const finish = handoffs.get(req)
    handoffs.delete(req)
    finish?.()
  }

  function departing(req: Request) {
    if (handoffs.has(req)) return
    trackPendingWork(new Promise<void>((resolve) => handoffs.set(req, resolve)))
  }

  // Fallthrough from the outer router has no further layer to clear the gap.
  const dispatch = router.handle
  if (dispatch) {
    router.handle = function (req, res, done) {
      // Express may answer OPTIONS itself without calling the outer done.
      // After a disconnect there is no finish event. Observe end itself,
      // preserving every overload while handler promises drain separately.
      if (req.method === 'OPTIONS') {
        res.end = new Proxy(res.end, {
          apply(end, response, args) {
            const result = Reflect.apply(end, response, args)
            arrive(req)
            return result
          },
        })
      }
      return dispatch.call(this, req, res, (error?: unknown) => {
        arrive(req)
        done(error)
      })
    }
  }

  function invoke(
    req: Request,
    next: NextFunction,
    call: (forward: NextFunction) => unknown,
  ) {
    arrive(req)
    try {
      const result = call((error?: unknown) => {
        departing(req)
        next(error)
      })
      if (result && typeof (result as PromiseLike<unknown>).then === 'function') {
        const work = Promise.resolve(result)
        trackPendingWork(work)
        // Express forwards rejection to the next error layer itself.
        void work.catch(() => departing(req))
      }
      return result
    } catch (error) {
      departing(req)
      throw error
    }
  }

  function install(current: Stack) {
    if (visited.has(current)) return
    visited.add(current)
    for (const layer of current.stack) {
      const handler = layer.handle
      if (layer.route) {
        install(layer.route)
      } else if ('stack' in handler && Array.isArray(handler.stack)) {
        install(handler as typeof handler & Stack)
      } else if (handler.length === 4) {
        // Express dispatches errors by arity. Keep the fourth parameter.
        const handleError = handler as unknown as ErrorRequestHandler
        const wrapped: ErrorRequestHandler = (error, req, res, next) =>
          invoke(req, next, (forward) => handleError(error, req, res, forward))
        layer.handle = wrapped as unknown as typeof handler
      } else if (handler.length <= 3) {
        layer.handle = (req, res, next) =>
          invoke(req, next, (forward) => handler(req, res, forward))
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
