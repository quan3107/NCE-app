// tests/middleware/requestDrain.test.ts exercises the actual Express 5 router layers.
import { request as httpRequest } from 'node:http'
import { once } from 'node:events'
import { createGunzip, gzipSync } from 'node:zlib'
import { PassThrough } from 'node:stream'
import express, { Router } from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { trackedBodyParser, trackRequestWork } from '../../src/middleware/requestDrain.js'

describe('request drain', () => {
  it.each([false, true])(
    'checks delivery to the inflater when HTTP parsing is complete (fed=%s)',
    async (fed) => {
      const source = Object.assign(new PassThrough(), {
        complete: true,
        headers: { 'content-encoding': 'gzip' },
      })
      const inflater = createGunzip()
      const next = vi.fn()
      const resolved = vi.fn()
      let callback!: () => void
      const parse = trackedBodyParser((req, _res, done) => {
        req.pipe(inflater)
        callback = () => done()
      })
      const result = Promise.resolve(
        parse(source as unknown as express.Request, {} as express.Response, next),
      ).then(resolved)
      const closed = once(source, 'close')
      if (fed) {
        source.end(gzipSync('{"ok":true}'))
      } else {
        // Simulate a socket closing while compressed bytes remain buffered.
        source.pause()
        source.write(gzipSync('{"ok":true}'))
        expect(source.readableLength).toBeGreaterThan(0)
        source.destroy()
      }
      await closed
      await new Promise((resolve) => setImmediate(resolve))
      expect(source.readableEnded).toBe(fed)
      expect(inflater.writableEnded).toBe(fed)
      expect(resolved).toHaveBeenCalledTimes(fed ? 0 : 1)
      if (!fed) expect(inflater.destroyed).toBe(true)
      callback()
      await result
      expect(next).toHaveBeenCalledTimes(fed ? 1 : 0)
      inflater.destroy()
    },
  )

  it('releases incomplete gzip uploads without dispatching the handler', async () => {
    const app = express()
    const parse = express.json()
    let inflater: { destroyed?: boolean } | undefined
    const handler = vi.fn()
    let started!: () => void
    let closed!: () => void
    const parsing = new Promise<void>((resolve) => {
      started = resolve
    })
    const disconnected = new Promise<void>((resolve) => {
      closed = resolve
    })
    app.use(
      trackedBodyParser((req, res, next) => {
        req.once('close', closed)
        const pipe = vi.spyOn(req, 'pipe')
        parse(req, res, next)
        inflater = pipe.mock.calls[0]?.[0]
        pipe.mockRestore()
        started()
      }),
    )
    app.post('/reset', handler)
    const drain = trackRequestWork(app.router as unknown as Router)
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('expected TCP listener')
    const client = httpRequest({
      host: '127.0.0.1',
      port: address.port,
      path: '/reset',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' },
    })
    client.on('error', () => {})
    try {
      client.write(gzipSync('{"ok":true}').subarray(0, 10))
      await parsing
      client.destroy()
      await disconnected
      await drain()
      expect(inflater?.destroyed).toBe(true)
      expect(handler).not.toHaveBeenCalled()
    } finally {
      client.destroy()
      server.close()
    }
  })

  it('keeps a body parser callback and its downstream write after disconnect', async () => {
    const router = Router()
    let parsed!: () => void
    let finish!: () => void
    const writing = new Promise<void>((resolve) => {
      finish = resolve
    })
    const parser: express.RequestHandler = (req, _res, next) => {
      parsed = () => next()
      // Wait until the complete body arrives. Destroying the socket on
      // headers alone races the upload and can test a truncated body instead.
      req.once('end', () => req.socket.destroy())
      req.resume()
    }
    router.use(trackedBodyParser(parser))
    const started = vi.fn()
    router.post('/reset', async () => {
      started()
      await writing
    })
    const drain = trackRequestWork(router)
    await expect(request(express().use(router)).post('/reset').send({})).rejects.toThrow()
    const drained = vi.fn()
    const pending = drain().then(drained)
    await new Promise((resolve) => setImmediate(resolve))
    const before = drained.mock.calls.length
    parsed()
    await vi.waitFor(() => expect(started).toHaveBeenCalledOnce())
    const during = drained.mock.calls.length
    finish()
    await pending
    expect([before, during]).toEqual([0, 0])
    expect(drained).toHaveBeenCalledOnce()
  })

  it('preserves compressed parsing and malformed-body errors', async () => {
    const app = express()
    app.use(trackedBodyParser(express.json()))
    app.use(trackedBodyParser(express.urlencoded({ extended: true })))
    app.post('/parse', (req, res) => res.json(req.body))
    const drain = trackRequestWork(app.router as unknown as Router)
    await request(app)
      .post('/parse')
      .set('Content-Encoding', 'gzip')
      .set('Content-Type', 'application/json')
      .serialize(() => gzipSync('{"ok":true}'))
      .send({})
      .expect(200, { ok: true })
    await request(app)
      .post('/parse')
      .type('form')
      .send('name=test')
      .expect(200, { name: 'test' })
    await request(app).post('/parse').type('json').send('{').expect(400)
    await drain()
  })

  it('waits for nested work even after the HTTP response finishes', async () => {
    const app = express()
    const nested = Router()
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    nested.post('/batch', async (_req, res) => {
      res.sendStatus(202)
      await pending
    })
    app.use('/api', nested)
    const drain = trackRequestWork(app.router as unknown as Router)
    await request(app).post('/api/batch').expect(202)
    const drained = vi.fn()
    const waiting = drain().then(drained)
    await new Promise((resolve) => setImmediate(resolve))
    expect(drained).not.toHaveBeenCalled()
    finish()
    await waiting
    expect(drained).toHaveBeenCalledOnce()
  })

  it('tracks a pending handler after the client socket is destroyed', async () => {
    const router = Router()
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    const started = vi.fn()
    router.post('/batch', async (req) => {
      started()
      req.socket.destroy()
      await pending
    })
    const drain = trackRequestWork(router)
    await expect(request(express().use(router)).post('/batch').send({})).rejects.toThrow()
    expect(started).toHaveBeenCalledOnce()
    const drained = vi.fn()
    const waiting = drain().then(drained)
    await new Promise((resolve) => setImmediate(resolve))
    expect(drained).not.toHaveBeenCalled()
    finish()
    await waiting
    expect(drained).toHaveBeenCalledOnce()
  })

  it('keeps a disconnected request across sibling routers until the last write finishes', async () => {
    const router = Router()
    const prefix = Router()
    const target = Router()
    let proceed!: () => void
    let finish!: () => void
    const ready = new Promise<void>((resolve) => {
      proceed = resolve
    })
    const writing = new Promise<void>((resolve) => {
      finish = resolve
    })
    prefix.use(async (req, _res, next) => {
      req.socket.destroy()
      await ready
      next()
    })
    const started = vi.fn()
    target.post('/write', async () => {
      started()
      await writing
    })
    router.use('/courses', prefix)
    router.use('/courses', target)
    const wait = trackRequestWork(router)
    await expect(
      request(express().use(router)).post('/courses/write').send({}),
    ).rejects.toThrow()
    const drained = vi.fn()
    const pending = wait().then(drained)
    proceed()
    await vi.waitFor(() => expect(started).toHaveBeenCalledOnce())
    const early = drained.mock.calls.length
    finish()
    await pending
    expect(early).toBe(0)
  })

  it('clears the handoff when routing falls through to an unmatched request', async () => {
    const router = Router()
    const prefix = Router()
    prefix.use((_req, _res, next) => next('router'))
    router.use('/courses', prefix)
    const drain = trackRequestWork(router)
    await request(express().use(router)).get('/courses/unmatched').expect(404)
    await drain()
  })

  it('clears a handoff when Express answers OPTIONS without calling done', async () => {
    const router = Router()
    router.use((_req, _res, next) => next())
    router.get('/courses', (_req, res) => res.sendStatus(200))
    const drain = trackRequestWork(router)
    await request(express().use(router)).options('/courses').expect(200)
    await drain()
  })

  it('settles automatic OPTIONS after a disconnect but still waits for middleware', async () => {
    const router = Router()
    let proceed!: () => void
    let finish!: () => void
    const lookup = new Promise<void>((resolve) => {
      proceed = resolve
    })
    const cleanup = new Promise<void>((resolve) => {
      finish = resolve
    })
    let answered!: ReturnType<typeof vi.spyOn>
    router.use(async (req, res, next) => {
      answered = vi.spyOn(res, 'end')
      req.socket.destroy()
      await lookup
      next()
      await cleanup
    })
    router.get('/me', (_req, res) => res.sendStatus(200))
    const drain = trackRequestWork(router)
    await expect(request(express().use(router)).options('/me')).rejects.toThrow()
    const drained = vi.fn()
    const waiting = drain().then(drained)
    proceed()
    await vi.waitFor(() => expect(answered).toHaveBeenCalledOnce())
    expect(drained).not.toHaveBeenCalled()
    finish()
    await waiting
    expect(drained).toHaveBeenCalledOnce()
  })

  it('retains Express rejection handling and drains async error handlers', async () => {
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    const router = Router()
    router.get('/fail', async () => {
      throw new Error('synthetic')
    })
    router.use(
      async (
        error: Error,
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res.status(409).send(error.message)
        await pending
      },
    )
    const drain = trackRequestWork(router)
    await request(express().use(router)).get('/fail').expect(409, 'synthetic')
    const drained = vi.fn()
    const waiting = drain().then(drained)
    await new Promise((resolve) => setImmediate(resolve))
    expect(drained).not.toHaveBeenCalled()
    finish()
    await waiting
    expect(drained).toHaveBeenCalledOnce()
  })
})
