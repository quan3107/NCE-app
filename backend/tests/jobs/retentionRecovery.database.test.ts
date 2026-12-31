// tests/jobs/retentionRecovery.database.test.ts checks committed cleanup batches across retries.
import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { handleCleanupJob } from '../../src/jobs/cleanupJob.js'
import { withServiceRoleJobHandler } from '../../src/jobs/serviceRoleJobHandler.js'
import type { Prisma } from '../../src/prisma/generated.js'
import { runDatabaseTestTransaction } from '../prisma/databaseTestClient.js'

const enabled = process.env.RUN_DATABASE_TESTS === 'true' || process.env.CI === 'true'
const userId = randomUUID()
const interruption = new Error('Lost worker after first committed session batch')
let interrupt = false

// Never scan or mutate another test's records. Keep real service-role queries
// and separate transactions. Audit writes are outside this fixture.
vi.mock('../../src/modules/audit-logs/audit-logs.service.js', () => ({
  writeAuditLogSafely: vi.fn(),
}))
vi.mock('../../src/prisma/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/prisma/client.js')>()
  return {
    ...actual,
    prisma: {
      authSession: {
        findMany: (args: Prisma.AuthSessionFindManyArgs) =>
          actual.prisma.authSession.findMany({
            ...args,
            where: { ...args.where, userId },
          }),
        async updateMany(args: Prisma.AuthSessionUpdateManyArgs) {
          const result = await actual.prisma.authSession.updateMany({
            ...args,
            where: { ...args.where, userId },
          })
          if (interrupt) {
            interrupt = false
            throw interruption
          }
          return result
        },
      },
      notification: {
        findMany: (args: Prisma.NotificationFindManyArgs) =>
          actual.prisma.notification.findMany({
            ...args,
            where: { ...args.where, userId },
          }),
        updateMany: (args: Prisma.NotificationUpdateManyArgs) =>
          actual.prisma.notification.updateMany({
            ...args,
            where: { ...args.where, userId },
          }),
      },
    },
  }
})

it.runIf(enabled)(
  'finishes interrupted cleanup.retention once and leaves fresh rows intact',
  async () => {
    const sessionIds = [randomUUID(), randomUUID(), randomUUID()]
    const old = new Date(Date.now() - 120 * 86400000)
    const fresh = new Date(Date.now() + 86400000)
    const [staleMail, recentMail] = [randomUUID(), randomUUID()]
    const cleanup = withServiceRoleJobHandler(handleCleanupJob)
    const state = () =>
      runDatabaseTestTransaction(async (tx) => ({
        sessions: await tx.authSession.findMany({
          where: { userId },
          orderBy: { id: 'asc' },
        }),
        mail: await tx.notification.findMany({
          where: { userId },
          orderBy: { id: 'asc' },
        }),
      }))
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
      await tx.authSession.createMany({
        data: sessionIds.map((id, index) => ({
          id,
          userId,
          familyId: randomUUID(),
          refreshTokenHash: randomUUID(),
          expiresAt: index === 2 ? fresh : old,
        })),
      })
      await tx.notification.createMany({
        data: [staleMail, recentMail].map((id) => ({
          id,
          userId,
          type: 'graded',
          channel: 'email' as const,
          status: 'dead_letter' as const,
          deadLetteredAt: id === staleMail ? old : new Date(),
          nextAttemptAt: old,
          failureReason: 'synthetic',
          payload: {},
        })),
      })
    })
    try {
      const before = await state()
      const retentionPolicy = {
        batchSize: 1,
        maxBatches: 5,
        authSessionRetentionDays: 30,
        notificationMetadataRetentionDays: 90,
      }
      const first = new Date()
      const retry = new Date(first.getTime() + 1000)
      interrupt = true
      await expect(
        cleanup(undefined, { retentionPolicy, now: () => first }),
      ).rejects.toBe(interruption)
      const partial = await state()
      const deleted = partial.sessions.filter((row) => row.deletedAt)
      expect(deleted).toHaveLength(1)
      expect(deleted[0].deletedAt).toEqual(first)
      expect(partial.mail).toEqual(before.mail)

      await cleanup(undefined, { retentionPolicy, now: () => retry })
      const recovered = await state()
      expect(recovered.sessions).toHaveLength(3)
      expect(recovered.sessions).toContainEqual(deleted[0])
      expect(recovered.sessions).toContainEqual(
        before.sessions.find((row) => row.id === sessionIds[2]),
      )
      const remaining = sessionIds.slice(0, 2).find((id) => id !== deleted[0].id)
      expect(recovered.sessions.find((row) => row.id === remaining)?.deletedAt).toEqual(
        retry,
      )
      expect(recovered.mail).toHaveLength(2)
      expect(recovered.mail).toContainEqual(
        before.mail.find((row) => row.id === recentMail),
      )
      expect(recovered.mail.find((row) => row.id === staleMail)).toMatchObject({
        status: 'dead_letter',
        deadLetteredAt: null,
        nextAttemptAt: null,
        failureReason: null,
      })
      await cleanup(undefined, {
        retentionPolicy,
        now: () => new Date(retry.getTime() + 1000),
      })
      expect(await state()).toEqual(recovered)
    } finally {
      await runDatabaseTestTransaction(async (tx) => {
        await tx.notification.deleteMany({ where: { userId } })
        await tx.authSession.deleteMany({ where: { userId } })
        await tx.user.delete({ where: { id: userId } })
      })
    }
  },
)
