// tests/middleware/requestDrain.test.ts exercises the actual Express 5 router layers.
import express, { Router } from 'express'
import request from 'supertest'
import { describe, expect, it, vi } from 'vitest'
import { trackRequestWork } from '../../src/middleware/requestDrain.js'

describe('request drain', () => {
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
