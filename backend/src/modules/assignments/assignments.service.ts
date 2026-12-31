/**
 * File: src/modules/assignments/assignments.service.ts
 * Purpose: Implement assignment data access and validation via Prisma.
 * Why: Keeps assignment-specific operations encapsulated away from controllers.
 */
import { Prisma, UserRole } from '../../prisma/index.js'

import { prisma } from '../../prisma/client.js'
import type { CourseManager } from '../courses/courses.types.js'
import { semanticValuesEqual } from '../../utils/semanticValue.js'
import { createHttpError, createNotFoundError } from '../../utils/httpError.js'
import {
  AI_FEEDBACK_AUDIT_ACTIONS,
  recordAiFeedbackAudit,
} from '../audit-logs/ai-feedback-audit.js'
import { writeAuditLogSafely } from '../audit-logs/audit-logs.service.js'
import {
  assignmentAccessWhere,
  ensureCourseAssignmentAccess,
} from './assignments.authorization.js'
import {
  buildAiPolicyChangeAuditEventData,
  buildAssignmentUpdateAuditEventData,
} from './assignments.audit.js'
import {
  assignmentIdParamsSchema,
  courseScopedParamsSchema,
  type CreateAssignmentPayload,
  type UpdateAssignmentPayload,
} from './assignments.schema.js'
import { validateWritingRubrics } from './assignments.helpers.js'
import { assignmentForStudent } from './assignments.student-content.js'
import { collectionPage, collectionPageQuerySchema } from '../../utils/collectionPage.js'
import { courseAssignmentAccessWhere } from '../courses/courses.shared.js'
import { isIeltsAssignmentType, parseAssignmentConfigForType } from './ielts.schema.js'
import { buildAssignmentUpdateData } from './assignments.update.js'

function parseOptionalDate(
  value: string | undefined,
  fieldName: string,
): Date | undefined {
  if (!value) {
    return undefined
  }
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    throw createHttpError(400, `${fieldName} must be an ISO date string.`)
  }
  return parsed
}

export async function listAssignments(params: unknown, actor: CourseManager) {
  const { courseId } = courseScopedParamsSchema.parse(params)
  const assignments = await prisma.assignment.findMany({
    where: assignmentAccessWhere(courseId, actor, 'read'),
    orderBy: { createdAt: 'desc' },
    ...(actor.role === UserRole.student
      ? { include: {
          submissions: {
            where: { studentId: actor.id, deletedAt: null },
            select: { id: true, status: true, grade: { select: { gradedAt: true } } },
            take: 1,
          },
        } }
      : {}),
  })
  return actor.role === UserRole.student ? assignments.map(assignmentForStudent) : assignments
}

export async function listAccessibleAssignments(query: unknown, actor: CourseManager) {
  const { cursor, limit } = collectionPageQuerySchema.parse(query)
  const assignments = await prisma.assignment.findMany({
    where: {
      deletedAt: null,
      course: courseAssignmentAccessWhere(actor, 'read'),
      ...(actor.role === UserRole.student ? { publishedAt: { not: null } } : {}),
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    ...(actor.role === UserRole.student
      ? { include: {
          submissions: {
            where: { studentId: actor.id, deletedAt: null },
            select: { id: true, status: true, grade: { select: { gradedAt: true } } },
            take: 1,
          },
        } }
      : {}),
  })
  const page = collectionPage(assignments, limit)
  return {
    ...page,
    items: actor.role === UserRole.student
      ? page.items.map(assignmentForStudent)
      : page.items,
  }
}

/**
 * Get count of pending assignments for a student.
 * Pending = published, not submitted, not past due date.
 */
export async function getPendingAssignmentsCount(studentId: string): Promise<number> {
  const now = new Date()

  const count = await prisma.assignment.count({
    where: {
      deletedAt: null,
      publishedAt: { not: null },
      dueAt: { gt: now },
      course: {
        deletedAt: null,
        enrollments: {
          some: {
            userId: studentId,
            deletedAt: null,
          },
        },
      },
      submissions: {
        none: {
          studentId,
          deletedAt: null,
        },
      },
    },
  })

  return count
}

type AssignmentWithSubmissions = {
  type: string
  id: string
  createdAt: Date
  updatedAt: Date
  deletedAt: Date | null
  title: string
  description: string | null
  courseId: string
  dueAt: Date | null
  latePolicy: unknown
  assignmentConfig: unknown
  publishedAt: Date | null
  submissions?: Array<{
    id: string
    status: string
    grade?: {
      gradedAt: Date | null
    } | null
  }>
}

export async function getAssignment(params: unknown, user: CourseManager) {
  const { assignmentId } = assignmentIdParamsSchema.parse(params)
  const { courseId } = courseScopedParamsSchema.parse(params)

  // For students, include their submission and grade info to check visibility
  const includeSubmissions = user.role === UserRole.student

  const assignment = (await prisma.assignment.findFirst({
    where: assignmentAccessWhere(courseId, user, 'read', assignmentId),
    include: includeSubmissions
      ? {
          submissions: {
            where: { studentId: user.id, deletedAt: null },
            select: {
              id: true,
              status: true,
              grade: {
                select: {
                  gradedAt: true,
                },
              },
            },
            take: 1,
          },
        }
      : undefined,
  })) as AssignmentWithSubmissions | null

  if (!assignment) {
    throw createNotFoundError('Assignment', assignmentId)
  }

  if (user.role === UserRole.student) {
    return assignmentForStudent(assignment)
  }

  // Admins and teachers get full data (remove submissions from response)
  if ('submissions' in assignment) {
    const { submissions: ignoredSubmissions, ...rest } = assignment
    return rest
  }

  return assignment
}

export async function createAssignment(
  params: unknown,
  payload: CreateAssignmentPayload,
  actor: CourseManager,
  invalidMaximum = false,
) {
  if (invalidMaximum && !isIeltsAssignmentType(payload.type)) {
    throw createHttpError(400, 'Use at most two decimal places for the maximum score.')
  }
  const { courseId } = courseScopedParamsSchema.parse(params)
  const dueAt = parseOptionalDate(payload.dueAt, 'dueAt')
  const publishedAt = parseOptionalDate(payload.publishedAt, 'publishedAt')
  // Cast validated maps to Prisma JSON input, since Zod cannot enforce JsonValue types.
  const latePolicy = payload.latePolicy
    ? (payload.latePolicy as Prisma.InputJsonObject)
    : undefined
  const validatedAssignmentConfig = parseAssignmentConfigForType(
    payload.type,
    payload.assignmentConfig,
  )

  await ensureCourseAssignmentAccess(courseId, actor)

  // Validate rubric IDs for writing assignments
  if (payload.type === 'writing') {
    await validateWritingRubrics(validatedAssignmentConfig, courseId)
  }

  const assignmentConfig =
    validatedAssignmentConfig !== undefined
      ? (validatedAssignmentConfig as Prisma.InputJsonObject)
      : undefined

  const assignment = await prisma.assignment.create({
    data: {
      courseId,
      title: payload.title,
      description: payload.descriptionMd,
      type: payload.type,
      dueAt,
      latePolicy,
      assignmentConfig,
      publishedAt,
    },
  })

  await writeAuditLogSafely({
    actorId: actor.id,
    action: 'assignment.created',
    entity: 'assignment',
    entityId: assignment.id,
    eventData: {
      courseId,
      type: payload.type,
      published: publishedAt !== undefined,
    },
  })

  return assignment
}

export async function updateAssignment(
  params: unknown,
  payload: UpdateAssignmentPayload,
  actor: CourseManager,
  invalidMaximum = false,
) {
  const { assignmentId } = assignmentIdParamsSchema.parse(params)
  const { courseId } = courseScopedParamsSchema.parse(params)
  const dueAt = parseOptionalDate(payload.dueAt, 'dueAt')
  const publishedAt = parseOptionalDate(payload.publishedAt, 'publishedAt')
  const latePolicy = payload.latePolicy
    ? (payload.latePolicy as Prisma.InputJsonObject)
    : undefined

  const { existing, updated } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`
      SELECT "id"
      FROM "assignments"
      WHERE "id" = ${assignmentId}::uuid
        AND "course_id" = ${courseId}::uuid
      FOR UPDATE
    `)

    const existing = await tx.assignment.findFirst({
      where: assignmentAccessWhere(courseId, actor, 'manage', assignmentId),
    })
    if (!existing) {
      throw createNotFoundError('Assignment', assignmentId)
    }

    // A full edit can echo a historical maximum that predates hundredths.
    // Leave identical stored config untouched, including its original precision.
    const targetType = payload.type ?? existing.type
    const maximum = payload.assignmentConfig?.maxScore
    const keepHistoricalConfig =
      !isIeltsAssignmentType(existing.type) &&
      !isIeltsAssignmentType(targetType) &&
      typeof maximum === 'number' &&
      maximum > 0 &&
      maximum <= 10_000 &&
      maximum !== Number(maximum.toFixed(2)) &&
      semanticValuesEqual(payload.assignmentConfig, existing.assignmentConfig)
    if (invalidMaximum && !isIeltsAssignmentType(targetType) && !keepHistoricalConfig) {
      throw createHttpError(400, 'Use at most two decimal places for the maximum score.')
    }
    const changes = keepHistoricalConfig
      ? { ...payload, assignmentConfig: undefined }
      : payload
    const updateData = await buildAssignmentUpdateData(existing, changes, courseId, {
      dueAt,
      publishedAt,
      latePolicy,
    })
    const updated = await tx.assignment.update({
      where: { id: assignmentId },
      data: updateData,
    })
    return { existing, updated }
  })

  const assignmentAuditEventData = buildAssignmentUpdateAuditEventData(
    existing,
    updated,
    courseId,
  )
  if (Object.keys(assignmentAuditEventData).length > 1) {
    await writeAuditLogSafely({
      actorId: actor.id,
      action: 'assignment.updated',
      entity: 'assignment',
      entityId: assignmentId,
      eventData: assignmentAuditEventData,
    })
  }

  const aiPolicyAuditEventData = buildAiPolicyChangeAuditEventData(
    existing.assignmentConfig,
    updated.assignmentConfig,
    courseId,
    assignmentId,
  )
  if (
    aiPolicyAuditEventData.writingFeedbackModeChanged ||
    aiPolicyAuditEventData.objectiveExplanationsChanged ||
    aiPolicyAuditEventData.providerTierChanged
  ) {
    await recordAiFeedbackAudit(
      {
        actorId: actor.id,
        action: AI_FEEDBACK_AUDIT_ACTIONS.policyChanged,
        entity: 'assignment',
        entityId: assignmentId,
        eventData: aiPolicyAuditEventData,
      },
      undefined,
      true,
    )
  }

  return updated
}

export async function deleteAssignment(params: unknown, actor: CourseManager) {
  const { assignmentId } = assignmentIdParamsSchema.parse(params)
  const { courseId } = courseScopedParamsSchema.parse(params)

  const existing = await prisma.assignment.findFirst({
    where: assignmentAccessWhere(courseId, actor, 'manage', assignmentId),
    select: { id: true },
  })
  if (!existing) {
    throw createNotFoundError('Assignment', assignmentId)
  }

  const deletedAt = new Date()
  await prisma.assignment.update({
    where: { id: assignmentId },
    data: { deletedAt },
  })

  await writeAuditLogSafely({
    actorId: actor.id,
    action: 'assignment.deleted',
    entity: 'assignment',
    entityId: assignmentId,
    eventData: {
      courseId,
      lifecycleChanged: true,
    },
  })
}
