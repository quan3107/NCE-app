// tests/jobs/deadlineRecovery.database.test.ts exercises a retry after a committed batch.
import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { handleDueSoonJob } from '../../src/jobs/deadlineReminders.js'
import { withServiceRoleJobHandler } from '../../src/jobs/serviceRoleJobHandler.js'
import type { Prisma } from '../../src/prisma/generated.js'
import { runDatabaseTestTransaction } from '../prisma/databaseTestClient.js'

const enabled = process.env.RUN_DATABASE_TESTS === 'true' || process.env.CI === 'true'
const courseId = randomUUID()
const interruption = new Error('Worker stopped after a committed assignment')
let interrupt = false

// Scope the scan to this class. Each actual worker query still uses its own
// service-role transaction, so a failure after createMany cannot undo it.
vi.mock('../../src/prisma/client.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/prisma/client.js')>()
  return {
    ...actual,
    prisma: {
      assignment: {
        findMany: (args: Prisma.AssignmentFindManyArgs) =>
          actual.prisma.assignment.findMany({
            ...args,
            where: { ...args.where, courseId },
          }),
      },
      notification: {
        async createMany(args: Prisma.NotificationCreateManyArgs) {
          const result = await actual.prisma.notification.createMany(args)
          if (interrupt) {
            interrupt = false
            throw interruption
          }
          return result
        },
      },
    },
  }
})

it.runIf(enabled)(
  'fills the missing deadline without replacing either committed channel',
  async () => {
    const teacher = randomUUID()
    const student = randomUUID()
    const assignments = [randomUUID(), randomUUID()]
    const dueAt = new Date(Date.now() + 3600000)
    const schedule = withServiceRoleJobHandler(handleDueSoonJob)
    const rows = () =>
      runDatabaseTestTransaction((tx) =>
        tx.notification.findMany({
          where: { userId: student },
          orderBy: { reminderKey: 'asc' },
          select: {
            id: true,
            reminderKey: true,
            type: true,
            channel: true,
            status: true,
          },
        }),
      )
    await runDatabaseTestTransaction(async (tx) => {
      await tx.user.createMany({
        data: [teacher, student].map((id) => ({
          id,
          email: id + '@example.invalid',
          fullName: 'Practice',
          role: id === teacher ? ('teacher' as const) : ('student' as const),
          status: 'active' as const,
        })),
      })
      await tx.course.create({
        data: { id: courseId, title: 'Recovery', ownerId: teacher },
      })
      await tx.enrollment.create({
        data: { courseId, userId: student, roleInCourse: 'student' },
      })
      await tx.assignment.createMany({
        data: assignments.map((id) => ({
          id,
          courseId,
          title: 'Practice',
          type: 'text' as const,
          publishedAt: new Date(),
          dueAt,
        })),
      })
    })
    try {
      interrupt = true
      await expect(schedule()).rejects.toBe(interruption)
      const partial = await rows()
      expect(partial).toHaveLength(2)
      expect(partial.map((row) => row.channel).sort()).toEqual(['email', 'inapp'])
      expect(new Set(partial.map((row) => row.reminderKey?.split(':')[0])).size).toBe(1)
      await schedule()
      const recovered = await rows()
      expect(recovered).toHaveLength(4)
      expect(recovered).toEqual(expect.arrayContaining(partial))
      for (const id of assignments) {
        for (const channel of ['inapp', 'email']) {
          expect(recovered).toContainEqual(
            expect.objectContaining({
              type: 'due_soon',
              channel,
              status: 'queued',
              reminderKey: [id, dueAt.toISOString(), student, channel].join(':'),
            }),
          )
        }
      }
      await schedule()
      expect(await rows()).toEqual(recovered)
    } finally {
      await runDatabaseTestTransaction(async (tx) => {
        await tx.notification.deleteMany({ where: { userId: student } })
        await tx.assignment.deleteMany({ where: { courseId } })
        await tx.enrollment.deleteMany({ where: { courseId } })
        await tx.course.delete({ where: { id: courseId } })
        await tx.user.deleteMany({ where: { id: { in: [teacher, student] } } })
      })
    }
  },
)
