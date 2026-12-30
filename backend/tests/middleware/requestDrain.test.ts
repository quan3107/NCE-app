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

  it('retains Express rejection handling and settles after failures', async () => {
    const router = Router()
    router.get('/fail', async () => {
      throw new Error('synthetic')
    })
    router.use(
      (
        error: Error,
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction,
      ) => {
        res.status(409).send(error.message)
      },
    )
    const drain = trackRequestWork(router)
    await request(express().use(router)).get('/fail').expect(409, 'synthetic')
    await drain()
  })
})
