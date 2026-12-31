// tests/jobs/classroomMail.database.test.ts exercises classroom mail through real queue handlers in a rolled-back fixture.
import { randomUUID } from 'node:crypto'
import { afterEach, expect, it, vi } from 'vitest'
import { config } from '../../src/config/env.js'
import { withPrismaClient } from '../../src/prisma/client.js'
import { runDatabaseTestTransaction } from '../prisma/databaseTestClient.js'

const enabled = process.env.RUN_DATABASE_TESTS === 'true' || process.env.CI === 'true'
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

it.runIf(enabled)(
  'delivers both channels once and respects course muting and revocation',
  async () => {
    const origin = 'https://app.example.test'
    const student = randomUUID()
    const revoked = randomUUID()
    const muted = randomUUID()
    const teacher = randomUUID()
    const email = student + '@example.invalid'
    const mutedEmail = muted + '@example.invalid'
    const mail: Array<{ subject: string; textContent: string; to: { email: string }[] }> =
      []
    vi.stubEnv('NCE_MAIL_ENVIRONMENT', 'rehearsal')
    vi.stubEnv('NCE_REHEARSAL_RECIPIENTS', [email, mutedEmail].join(','))
    vi.stubGlobal('fetch', async (url: string, options: RequestInit) => {
      if (url !== 'https://api.brevo.com/v3/smtp/email' || options.method !== 'POST') {
        throw new Error('Unexpected transport')
      }
      mail.push(JSON.parse(String(options.body)))
      return new Response(null, { status: 201 })
    })
    vi.doMock('../../src/config/env.js', () => ({
      config: {
        ...config,
        cors: { allowedOrigins: [origin, 'https://secondary.example.test'] },
      },
    }))
    const { createAnnouncement } =
      await import('../../src/modules/announcements/announcements.service.js')
    const { handleDueSoonJob } = await import('../../src/jobs/deadlineReminders.js')
    const { handleDeliverQueuedJob } =
      await import('../../src/jobs/notificationDelivery.js')

    // The handlers scan the queue. Keep all their writes in the fixture transaction.
    const rollback = new Error('End classroom fixture')
    const exercise = runDatabaseTestTransaction((tx) =>
      withPrismaClient(tx, async () => {
        const prisma = tx
        // Run the worker queries under their real restricted role. Only
        // the disposable fixture setup uses the migration login.
        const job = async (handler: () => Promise<void>) => {
          await tx.$executeRaw`SET LOCAL ROLE service_role`
          await tx.$executeRaw`SELECT set_config('app.current_user_role', 'service_role', true)`
          await handler()
          await tx.$executeRaw`RESET ROLE`
          await tx.$executeRaw`SELECT set_config('app.current_user_role', '', true)`
        }
        await prisma.user.createMany({
          data: [student, muted, revoked, teacher].map((id) => ({
            id,
            email: id + '@example.invalid',
            fullName: 'Test User',
            role: id === teacher ? ('teacher' as const) : ('student' as const),
            status: 'active' as const,
          })),
        })
        const { id: courseId } = await prisma.course.create({
          data: { title: 'Practice', ownerId: teacher },
        })
        await prisma.enrollment.createMany({
          data: [student, muted, revoked].map((userId) => ({
            courseId,
            userId,
            remindersMuted: userId === muted,
            roleInCourse: 'student' as const,
          })),
        })
        await createAnnouncement(
          { courseId },
          {
            title: 'Class update',
            body: 'Bring your book.',
            publish: true,
            requestId: randomUUID(),
          },
          { id: teacher, role: 'teacher' },
        )
        const hour = 3_600_000
        const assignment = await prisma.assignment.create({
          data: {
            courseId,
            title: 'Practice task',
            type: 'text',
            dueAt: new Date(Date.now() + 25 * hour),
            publishedAt: new Date(),
          },
        })
        const reminders = () =>
          prisma.notification.findMany({
            where: { payload: { path: ['assignmentId'], equals: assignment.id } },
            select: {
              userId: true,
              channel: true,
              status: true,
              type: true,
              payload: true,
            },
          })
        await job(handleDueSoonJob)
        expect(await reminders()).toEqual([])
        const dueAt = new Date(Date.now() + 23 * hour)
        await prisma.assignment.update({ where: { id: assignment.id }, data: { dueAt } })
        await job(handleDueSoonJob)
        await job(handleDueSoonJob)
        const queued = await reminders()
        expect(queued).toHaveLength(4)
        for (const userId of [student, revoked]) {
          for (const channel of ['inapp', 'email']) {
            expect(queued).toContainEqual({
              userId,
              channel,
              type: 'due_soon',
              status: 'queued',
              payload: expect.objectContaining({
                assignmentId: assignment.id,
                dueAt: dueAt.toISOString(),
              }),
            })
          }
        }
        await prisma.enrollment.updateMany({
          where: { courseId, userId: revoked },
          data: { deletedAt: new Date() },
        })
        await job(handleDeliverQueuedJob)
        await job(handleDeliverQueuedJob)

        expect(mail).toHaveLength(3)
        const announcements = mail.filter(
          (item) => item.subject === 'Course announcement',
        )
        expect(announcements).toHaveLength(2)
        expect(announcements.map((item) => item.to[0].email).sort()).toEqual(
          [email, mutedEmail].sort(),
        )
        for (const announcement of announcements) {
          expect(announcement.to).toHaveLength(1)
          expect(announcement.textContent).toContain('Bring your book.')
          expect(announcement.textContent).toContain(
            origin + '/student/courses/' + courseId + '/announcements',
          )
        }
        const reminder = mail.find((item) => item.subject === 'Assignment due soon')
        expect(reminder?.to.map((to) => to.email)).toEqual([email])
        expect(reminder?.textContent).toContain(dueAt.toISOString())
        expect(reminder?.textContent).toContain(
          origin + '/student/assignments/' + assignment.id,
        )
        for (const channel of ['inapp', 'email'] as const) {
          const outcomes = (userId: string) =>
            prisma.notification.findMany({
              where: { userId, channel },
              select: { type: true, status: true },
            })
          const published = { type: 'announcement', status: 'sent' }
          expect(await outcomes(teacher)).toEqual([])
          expect(await outcomes(muted)).toEqual([published])
          const active = await outcomes(student)
          expect(active).toEqual(
            expect.arrayContaining([published, { type: 'due_soon', status: 'sent' }]),
          )
          expect(active).toHaveLength(2)
          const suppressed = await outcomes(revoked)
          expect(suppressed.map((row) => row.type).sort()).toEqual([
            'announcement',
            'due_soon',
          ])
          expect(suppressed.map((row) => row.status)).toEqual([
            'suppressed',
            'suppressed',
          ])
        }
        throw rollback
      }),
    )
    await expect(exercise).rejects.toBe(rollback)
  },
  20_000,
)
