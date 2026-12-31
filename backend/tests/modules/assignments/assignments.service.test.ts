/**
 * File: tests/modules/assignments/assignments.service.test.ts
 * Purpose: Validate IELTS assignment config handling in the service layer.
 * Why: Ensures valid configs persist while invalid configs are rejected.
 */
import { describe, expect, it, beforeEach, vi } from 'vitest'
import type { Assignment } from '../../../src/prisma/index.js'
import { UserRole } from '../../../src/prisma/index.js'
import { ZodError } from 'zod'

vi.mock('../../../src/prisma/client.js', () => ({
  prisma: {
    $queryRaw: vi.fn(),
    auditLog: {
      create: vi.fn(),
    },
    $transaction: vi.fn(),
    assignment: {
      create: vi.fn(),
      count: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    course: {
      findFirst: vi.fn(),
    },
  },
}))

const prismaModule = await import('../../../src/prisma/client.js')
const prisma = vi.mocked(prismaModule.prisma, true)
const transactionAuditLogCreate = vi.fn()

const { createAssignment, getPendingAssignmentsCount, updateAssignment } =
  await import('../../../src/modules/assignments/assignments.service.js')

const courseId = '7f6c9f72-1e95-4f36-8f06-0f0a9ed0b1c2'
const assignmentId = '6c986d3c-5d72-40d4-96b5-b5e3725c9811'
const ownerTeacher = { id: 'teacher-owner', role: UserRole.teacher }

const readingConfig = {
  version: 1,
  timing: { enabled: true, durationMinutes: 60, enforce: false },
  instructions: 'Read and answer all questions.',
  attempts: { maxAttempts: null },
  sections: [],
}

const readingConfigWithAiOff = {
  ...readingConfig,
  aiPolicy: {
    writingFeedbackMode: 'off',
    objectiveExplanations: 'off',
    providerTier: 'auto',
  },
}

describe('assignments.service.createAssignment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    transactionAuditLogCreate.mockReset()
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma))
  })

  it('persists valid IELTS assignment configs', async () => {
    const record = { id: 'assignment-1' } as Assignment
    prisma.course.findFirst.mockResolvedValueOnce({ id: courseId })
    prisma.assignment.create.mockResolvedValueOnce(record)

    const result = await createAssignment(
      { courseId },
      {
        title: 'Reading Practice',
        type: 'reading',
        assignmentConfig: readingConfig,
      },
      ownerTeacher,
    )

    expect(prisma.assignment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          courseId,
          title: 'Reading Practice',
          type: 'reading',
          assignmentConfig: readingConfigWithAiOff,
        }),
      }),
    )
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: ownerTeacher.id,
        action: 'assignment.created',
        entity: 'assignment',
        entityId: 'assignment-1',
        eventData: expect.objectContaining({
          courseId,
          type: 'reading',
          published: false,
        }),
      }),
      select: { id: true },
    })
    expect(result).toBe(record)
  })

  it('persists validated generic assignment scores and publication state', async () => {
    const publishedAt = '2026-08-30T12:00:00.000Z'
    const record = { id: 'generic-assignment-1' } as Assignment
    prisma.course.findFirst.mockResolvedValueOnce({ id: courseId })
    prisma.assignment.create.mockResolvedValueOnce(record)

    await createAssignment(
      { courseId },
      {
        title: '  Research response  ',
        descriptionMd: '  Submit a concise response.  ',
        type: 'text',
        dueAt: '2026-09-01T12:00:00.000Z',
        assignmentConfig: { version: 1, maxScore: 75 },
        publishedAt,
      },
      ownerTeacher,
    )

    expect(prisma.assignment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        courseId,
        title: '  Research response  ',
        description: '  Submit a concise response.  ',
        type: 'text',
        assignmentConfig: { version: 1, maxScore: 75 },
        publishedAt: new Date(publishedAt),
      }),
    })
  })

  it('rejects IELTS assignments without assignment_config', async () => {
    await expect(
      createAssignment(
        { courseId },
        {
          title: 'Reading Practice',
          type: 'reading',
        } as never,
        ownerTeacher,
      ),
    ).rejects.toBeInstanceOf(ZodError)
  })
})

describe('assignments.service.updateAssignment', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('preserves unchanged historical maxima but rejects changes with excess precision', async () => {
    const assignmentConfig = { version: 1, maxScore: 75.125 }
    const existing = { id: assignmentId, courseId, type: 'text', assignmentConfig }
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma))
    prisma.assignment.findFirst.mockResolvedValue(existing as never)
    prisma.assignment.update.mockResolvedValueOnce(existing as never)
    const edit = (maxScore: number) =>
      updateAssignment(
        { courseId, assignmentId },
        { title: 'Revised', assignmentConfig: { maxScore, version: 1 } },
        ownerTeacher,
        true,
      )
    await edit(75.125)
    expect(prisma.assignment.update).toHaveBeenCalledWith({
      where: { id: assignmentId },
      data: { title: 'Revised' },
    })
    await expect(edit(75.126)).rejects.toMatchObject({ statusCode: 400 })
    expect(prisma.assignment.update).toHaveBeenCalledOnce()
  })

  it.each([true, false])(
    'preserves a historical maximum on a compatible type edit (echo %s)',
    async (echo) => {
      const assignmentConfig = { version: 1, maxScore: 75.125 }
      const existing = { id: assignmentId, courseId, type: 'text', assignmentConfig }
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma))
      prisma.assignment.findFirst.mockResolvedValueOnce(existing as never)
      prisma.assignment.update.mockResolvedValueOnce({
        ...existing,
        type: 'link',
      } as never)
      await updateAssignment(
        { courseId, assignmentId },
        { type: 'link', ...(echo && { assignmentConfig }) },
        ownerTeacher,
        echo,
      )
      expect(prisma.assignment.update).toHaveBeenCalledWith({
        where: { id: assignmentId },
        data: { type: 'link' },
      })
    },
  )

  it('rejects type-only IELTS updates when the stored AI policy is invalid for the target type', async () => {
    prisma.assignment.findFirst.mockResolvedValueOnce({
      id: assignmentId,
      type: 'writing',
      assignmentConfig: {
        version: 1,
        task1: { prompt: 'Summarize the chart.' },
        task2: { prompt: 'Discuss both views.' },
        aiPolicy: {
          writingFeedbackMode: 'teacher_reviewed',
          objectiveExplanations: 'off',
          providerTier: 'auto',
        },
      },
    })

    await expect(
      updateAssignment({ courseId, assignmentId }, { type: 'reading' }, ownerTeacher),
    ).rejects.toBeInstanceOf(ZodError)

    expect(prisma.assignment.update).not.toHaveBeenCalled()
  })

  it('audits AI policy changes without storing the full assignment config', async () => {
    prisma.$transaction.mockImplementation(async (callback) =>
      callback({
        ...prisma,
        auditLog: {
          create: transactionAuditLogCreate,
        },
      }),
    )
    prisma.assignment.findFirst.mockResolvedValueOnce({
      id: assignmentId,
      courseId,
      type: 'reading',
      assignmentConfig: readingConfigWithAiOff,
    })
    prisma.assignment.update.mockResolvedValueOnce({
      id: assignmentId,
      courseId,
      type: 'reading',
      assignmentConfig: {
        ...readingConfig,
        aiPolicy: {
          writingFeedbackMode: 'off',
          objectiveExplanations: 'on_demand_student_visible',
          providerTier: 'low_cost',
        },
      },
    } as never)

    await updateAssignment(
      { courseId, assignmentId },
      {
        assignmentConfig: {
          ...readingConfig,
          aiPolicy: {
            writingFeedbackMode: 'off',
            objectiveExplanations: 'on_demand_student_visible',
            providerTier: 'low_cost',
          },
        },
      },
      ownerTeacher,
    )

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: ownerTeacher.id,
        action: 'ai_feedback.policy_changed',
        entity: 'assignment',
        entityId: assignmentId,
        eventData: expect.objectContaining({
          courseId,
          assignmentId,
          writingFeedbackModeChanged: false,
          objectiveExplanationsChanged: true,
          providerTierChanged: true,
        }),
      }),
      select: { id: true },
    })
    expect(transactionAuditLogCreate).not.toHaveBeenCalled()
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain(
      'Read and answer all questions.',
    )
  })

  it('audits standard assignment field updates', async () => {
    prisma.$transaction.mockImplementation(async (callback) =>
      callback({
        ...prisma,
        auditLog: {
          create: transactionAuditLogCreate,
        },
      }),
    )
    const originalDueAt = new Date('2026-07-01T00:00:00.000Z')
    const updatedDueAt = new Date('2026-07-08T00:00:00.000Z')
    prisma.assignment.findFirst.mockResolvedValueOnce({
      id: assignmentId,
      courseId,
      title: 'Draft Reading',
      description: 'Old description',
      type: 'reading',
      dueAt: originalDueAt,
      latePolicy: null,
      assignmentConfig: readingConfigWithAiOff,
      publishedAt: null,
    })
    prisma.assignment.update.mockResolvedValueOnce({
      id: assignmentId,
      courseId,
      title: 'Published Reading',
      description: 'New description',
      type: 'reading',
      dueAt: updatedDueAt,
      latePolicy: null,
      assignmentConfig: readingConfigWithAiOff,
      publishedAt: updatedDueAt,
    } as never)

    await updateAssignment(
      { courseId, assignmentId },
      {
        title: 'Published Reading',
        descriptionMd: 'New description',
        dueAt: updatedDueAt.toISOString(),
        publishedAt: updatedDueAt.toISOString(),
      },
      ownerTeacher,
    )

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: ownerTeacher.id,
        action: 'assignment.updated',
        entity: 'assignment',
        entityId: assignmentId,
        eventData: expect.objectContaining({
          courseId,
          titleChanged: true,
          descriptionChanged: true,
          dueAtChanged: true,
          publishedAtChanged: true,
        }),
      }),
      select: { id: true },
    })
    expect(transactionAuditLogCreate).not.toHaveBeenCalled()
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain(
      'New description',
    )
    expect(JSON.stringify(prisma.auditLog.create.mock.calls)).not.toContain(
      'Old description',
    )
  })

  it('keeps assignment updates successful when audit writing fails', async () => {
    prisma.$transaction.mockImplementation(async (callback) =>
      callback({
        ...prisma,
        auditLog: {
          create: transactionAuditLogCreate,
        },
      }),
    )
    prisma.auditLog.create.mockRejectedValueOnce(new Error('audit failed'))
    prisma.assignment.findFirst.mockResolvedValueOnce({
      id: assignmentId,
      courseId,
      type: 'reading',
      assignmentConfig: readingConfigWithAiOff,
    })
    prisma.assignment.update.mockResolvedValueOnce({
      id: assignmentId,
      courseId,
      type: 'reading',
      assignmentConfig: {
        ...readingConfig,
        aiPolicy: {
          writingFeedbackMode: 'off',
          objectiveExplanations: 'on_demand_student_visible',
          providerTier: 'low_cost',
        },
      },
    } as never)

    const result = await updateAssignment(
      { courseId, assignmentId },
      {
        assignmentConfig: {
          ...readingConfig,
          aiPolicy: {
            writingFeedbackMode: 'off',
            objectiveExplanations: 'on_demand_student_visible',
            providerTier: 'low_cost',
          },
        },
      },
      ownerTeacher,
    )

    expect(result.id).toBe(assignmentId)
    expect(prisma.auditLog.create).toHaveBeenCalled()
    expect(transactionAuditLogCreate).not.toHaveBeenCalled()
  })

  it('audits deleted assignments', async () => {
    prisma.assignment.findFirst.mockResolvedValueOnce({ id: assignmentId })
    prisma.assignment.update.mockResolvedValueOnce({
      id: assignmentId,
      deletedAt: new Date('2026-06-29T00:00:00.000Z'),
    } as never)

    const { deleteAssignment } =
      await import('../../../src/modules/assignments/assignments.service.js')

    await deleteAssignment({ courseId, assignmentId }, ownerTeacher)

    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        actorId: ownerTeacher.id,
        action: 'assignment.deleted',
        entity: 'assignment',
        entityId: assignmentId,
        eventData: expect.objectContaining({
          courseId,
          lifecycleChanged: true,
        }),
      }),
      select: { id: true },
    })
  })
})

describe('assignments.service.getPendingAssignmentsCount', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('counts only pending assignments in active courses', async () => {
    prisma.assignment.count.mockResolvedValueOnce(0)

    await getPendingAssignmentsCount('student-1')

    expect(prisma.assignment.count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          course: expect.objectContaining({
            deletedAt: null,
          }),
        }),
      }),
    )
  })
})
