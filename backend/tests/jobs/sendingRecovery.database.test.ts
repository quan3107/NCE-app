// tests/jobs/sendingRecovery.database.test.ts verifies an interrupted delivery lease without sending mail.
import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { handleDeliverQueuedJob } from '../../src/jobs/notificationDelivery.js'
import { withServiceRoleJobHandler } from '../../src/jobs/serviceRoleJobHandler.js'
import type { Prisma } from '../../src/prisma/generated.js'
import { runDatabaseTestTransaction } from '../prisma/databaseTestClient.js'

const enabled = process.env.RUN_DATABASE_TESTS === 'true' || process.env.CI === 'true'
const id = randomUUID()
const send = vi.hoisted(() => vi.fn())
vi.mock('../../src/utils/emailClient.js', () => ({
  sendNotificationEmail: send,
  EmailDeliveryUncertainError: class extends Error {},
}))

// Restrict the queue to the synthetic notification. Keep the real claim,
// recovery and terminal-state predicates and service-role transactions.
vi.mock('../../src/prisma/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/prisma/client.js')>()
  return {
    ...actual,
    prisma: {
      notification: {
        findMany: (args: Prisma.NotificationFindManyArgs) =>
          actual.prisma.notification.findMany({
            ...args,
            where: { AND: [args.where ?? {}, { id }] },
          }),
        updateMany: (args: Prisma.NotificationUpdateManyArgs) =>
          actual.prisma.notification.updateMany({
            ...args,
            where: { AND: [args.where ?? {}, { id }] },
          }),
      },
    },
  }
})

it.runIf(enabled)(
  'holds expired sending mail for manual review without a second send',
  async () => {
    const userId = randomUUID()
    const inspect = () =>
      runDatabaseTestTransaction((tx) =>
        tx.notification.findUniqueOrThrow({ where: { id } }),
      )
    const deliver = withServiceRoleJobHandler(handleDeliverQueuedJob)
    let acknowledge!: () => void
    const response = new Promise<void>((resolve) => {
      acknowledge = resolve
    })
    send.mockResolvedValue(undefined).mockImplementationOnce(() => response)
    // Only this test's clock reaches the due time. Other processes sharing
    // the database must never pick up the synthetic email for real delivery.
    const start = Date.now() + 24 * 60 * 60 * 1000
    await runDatabaseTestTransaction(async (tx) => {
      await tx.user.create({
        data: {
          id: userId,
          email: userId + '@example.invalid',
          fullName: 'Practice',
          role: 'student',
          status: 'active',
        },
      })
      await tx.notification.create({
        data: {
          id,
          userId,
          type: 'graded',
          channel: 'email',
          status: 'queued',
          payload: {},
          nextAttemptAt: new Date(start),
        },
      })
    })
    const expiry = start + 15 * 60 * 1000
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(start)
    // Hold the transport after the durable claim. A fresh pass sees the
    // same database state as it would after losing the original worker.
    const original = deliver()
    try {
      await Promise.race([
        vi.waitFor(() => expect(send).toHaveBeenCalledOnce(), { timeout: 3000 }),
        original.then(() => {
          throw new Error('Delivery ended before the transport responded')
        }),
      ])
      const claimed = await inspect()
      expect(claimed).toMatchObject({ status: 'sending', lastAttemptAt: new Date(start) })
      vi.setSystemTime(expiry - 1)
      await deliver()
      expect(await inspect()).toEqual(claimed)
      vi.setSystemTime(expiry)
      await deliver()
      const recovered = await inspect()
      expect(recovered).toMatchObject({
        status: 'delivery_unknown',
        failureReason: 'delivery_state_unknown',
        nextAttemptAt: null,
        sentAt: null,
        lastAttemptAt: claimed.lastAttemptAt,
        attemptCount: claimed.attemptCount,
      })

      await deliver()
      expect(await inspect()).toEqual(recovered)
      expect(send).toHaveBeenCalledOnce()

      // A late transport acknowledgment must not overwrite the manual decision.
      acknowledge()
      await original
      vi.setSystemTime(expiry + 3600000)
      await deliver()
      expect(await inspect()).toEqual(recovered)
      expect(send).toHaveBeenCalledOnce()
    } finally {
      acknowledge()
      vi.useRealTimers()
      try {
        await original
      } finally {
        await runDatabaseTestTransaction(async (tx) => {
          await tx.notification.deleteMany({ where: { id, userId } })
          await tx.user.delete({ where: { id: userId } })
        })
      }
    }
  },
)
