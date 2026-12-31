/**
 * File: src/modules/grades/grades.service.ts
 * Purpose: Implement grading persistence and retrieval via Prisma.
 * Why: Keeps scoring routines decoupled from controllers.
 */
import {
  AssignmentType,
  EnrollmentRole,
  NotificationChannel,
  Prisma,
  UserRole,
} from '../../prisma/index.js'

import { buildGradeReadWhere } from './grades.read-access.js'
import { validateGradePoints } from './grades.points.js'
import { prisma } from '../../prisma/client.js'
import { createHttpError, createNotFoundError } from '../../utils/httpError.js'
import { semanticValuesEqual } from '../../utils/semanticValue.js'
import { enqueueNotification } from '../notifications/notifications.service.js'
import { writeAuditLogSafely } from '../audit-logs/audit-logs.service.js'
import { getStudentVisibleAiFeedbackDraft } from '../ai-feedback/ai-feedback.repository.js'
import {
  calculateIeltsManualBand,
  isIeltsManualAssignment,
  validateIeltsCriterionBreakdown,
} from '../scoring/ieltsManualGrading.js'
import { gradePayloadSchema, submissionScopedParamsSchema } from './grades.schema.js'

type GradingActor = {
  id: string
  role: UserRole
}

type SubmissionForGrading = {
  assignment: {
    course: {
      ownerId: string
      enrollments: Array<{
        userId: string
        roleInCourse: EnrollmentRole
        deletedAt: Date | null
      }>
    } | null
  }
}

type StudentAiFeedbackDraft = Awaited<ReturnType<typeof getStudentVisibleAiFeedbackDraft>>

const learnerFacingFeedbackKeys = new Set([
  'feedbackMd',
  'feedback',
  'content',
  'summary',
  'band_estimate',
  'rationale',
  'strengths',
  'improvement_areas',
  'next_steps',
])

function assertCanGradeSubmission(
  submission: SubmissionForGrading,
  actor: GradingActor | undefined,
): asserts actor is GradingActor {
  if (!actor) {
    throw createHttpError(401, 'Authentication is required to grade.')
  }

  if (actor.role === UserRole.admin) {
    return
  }

  if (actor.role !== UserRole.teacher) {
    throw createHttpError(403, 'Only teachers and admins can grade.')
  }

  const course = submission.assignment.course
  const teachesCourse =
    course?.ownerId === actor.id ||
    course?.enrollments.some(
      (enrollment) =>
        enrollment.userId === actor.id &&
        enrollment.roleInCourse === EnrollmentRole.teacher &&
        enrollment.deletedAt === null,
    )

  if (!teachesCourse) {
    throw createHttpError(403, 'You do not have permission to grade this submission.')
  }
}

type GradePayload = ReturnType<typeof gradePayloadSchema.parse>

function normalizeGradePayload(
  assignmentType: AssignmentType,
  data: GradePayload,
  existing: boolean,
): GradePayload {
  if (!isIeltsManualAssignment(assignmentType)) return data

  // Historical bands can have incomplete criteria. Never recompute one for a comment.
  if (
    existing &&
    data.feedbackMd !== undefined &&
    Object.keys(data).every(
      (key) => key === 'feedbackMd' || key === 'expectedSubmissionVersion',
    )
  ) {
    return data
  }
  if (!data.rubricBreakdown || data.rubricBreakdown.length === 0) {
    throw createHttpError(
      400,
      'IELTS writing and speaking grades require criterion breakdowns.',
    )
  }

  try {
    validateIeltsCriterionBreakdown(assignmentType, data.rubricBreakdown)
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Invalid IELTS grade breakdown.'
    throw createHttpError(400, message)
  }

  const band = calculateIeltsManualBand(data.rubricBreakdown)
  return { ...data, rawScore: band, finalScore: band, band }
}

function numericGradeValueMatches(
  current: unknown,
  requested: number | undefined,
): boolean {
  if (requested === undefined) {
    return true
  }
  if (current === null || current === undefined) {
    return false
  }
  return Number(current) === requested
}

function sanitizeLearnerFeedback(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }

  const sanitized = Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(([key]) =>
      learnerFacingFeedbackKeys.has(key),
    ),
  )

  return Object.keys(sanitized).length > 0 ? sanitized : null
}

export function toStudentAiFeedback(draft: StudentAiFeedbackDraft) {
  if (!draft || draft.status !== 'accepted') {
    return undefined
  }

  const feedback = sanitizeLearnerFeedback(draft.generatedFeedback)
  if (!feedback) {
    return undefined
  }

  return {
    label: 'provisional AI feedback',
    status: draft.status,
    feedback,
  }
}

export function toProvisionalOnlyGrade(
  draft: StudentAiFeedbackDraft,
  submissionId: string,
) {
  if (!draft) {
    return undefined
  }

  const studentAiFeedback = toStudentAiFeedback(draft)

  if (!studentAiFeedback) {
    return undefined
  }

  return {
    id: draft.id,
    submissionId,
    feedback: null,
    feedbackLabel: 'teacher feedback',
    provisionalOnly: true,
    studentAiFeedback,
  }
}

async function writeGradeAuditLog(input: {
  actorId: string
  entityId: string
  submissionId: string
  graderId: string
  before: {
    rubricBreakdown?: unknown
    rawScore?: unknown
    adjustments?: unknown
    finalScore?: unknown
    band?: unknown
    feedback?: unknown
  } | null
  after: {
    rubricBreakdown?: unknown
    rawScore?: unknown
    adjustments?: unknown
    finalScore?: unknown
    band?: unknown
    feedback?: unknown
  }
}) {
  const scoreChanged =
    !semanticValuesEqual(input.before?.rubricBreakdown, input.after.rubricBreakdown) ||
    !semanticValuesEqual(input.before?.rawScore, input.after.rawScore) ||
    !semanticValuesEqual(input.before?.adjustments, input.after.adjustments) ||
    !semanticValuesEqual(input.before?.finalScore, input.after.finalScore) ||
    !semanticValuesEqual(input.before?.band, input.after.band)
  const feedbackChanged = !semanticValuesEqual(
    input.before?.feedback,
    input.after.feedback,
  )
  if (!scoreChanged && !feedbackChanged) {
    return
  }

  await writeAuditLogSafely({
    actorId: input.actorId,
    action: 'grade.upserted',
    entity: 'grade',
    entityId: input.entityId,
    eventData: {
      submissionId: input.submissionId,
      graderId: input.graderId,
      scoreChanged,
      feedbackChanged,
    },
  })
}

export function feedbackLabelForGrade(grade: {
  aiFeedbackDrafts?: Array<{
    status: string
    visibilityMode: string
  }>
}): 'teacher feedback' | 'teacher-reviewed AI-assisted feedback' {
  const aiAssisted = grade.aiFeedbackDrafts?.some(
    (draft) =>
      (draft.status === 'approved' || draft.status === 'finalized') &&
      (draft.visibilityMode === 'teacher_reviewed' ||
        draft.visibilityMode === 'instant_student_visible'),
  )

  return aiAssisted ? 'teacher-reviewed AI-assisted feedback' : 'teacher feedback'
}

export async function upsertGrade(
  params: unknown,
  payload: unknown,
  actor?: GradingActor,
  expectedSubmissionPayload?: unknown,
  invalidPointTokens = false,
) {
  const { submissionId } = submissionScopedParamsSchema.parse(params)
  const { expectedGradeUpdatedAt, ...data } = gradePayloadSchema.parse(payload)
  const submission = await prisma.submission.findFirst({
    where: {
      id: submissionId,
      deletedAt: null,
      assignment: {
        deletedAt: null,
        course: { deletedAt: null },
      },
    },
    include: {
      assignment: {
        select: {
          id: true,
          title: true,
          type: true,
          courseId: true,
          course: {
            select: {
              title: true,
              ownerId: true,
              enrollments: {
                where: actor
                  ? {
                      userId: actor.id,
                      roleInCourse: EnrollmentRole.teacher,
                      deletedAt: null,
                    }
                  : undefined,
                select: {
                  userId: true,
                  roleInCourse: true,
                  deletedAt: true,
                },
              },
            },
          },
        },
      },
      student: { select: { id: true } },
    },
  })
  if (!submission) {
    throw createNotFoundError('Submission', submissionId)
  }
  assertCanGradeSubmission(submission, actor)
  const rubricBreakdown = data.rubricBreakdown as Prisma.InputJsonArray | undefined
  const adjustments = data.adjustments as Prisma.InputJsonArray | undefined

  const gradedAt = new Date()
  const { gradeBefore, grade } = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw(Prisma.sql`
      SELECT s.id FROM submissions s
      JOIN assignments a ON a.id = s.assignment_id
      WHERE s.id = ${submissionId}::uuid
      FOR UPDATE OF s FOR SHARE OF a
    `)
    const lockedSubmission = await tx.submission.findUnique({
      where: { id: submissionId },
      include: { assignment: { select: { type: true, assignmentConfig: true } } },
    })
    if (
      !lockedSubmission ||
      (expectedSubmissionPayload === undefined &&
        ((lockedSubmission.payload as { version?: number } | null)?.version ?? 1) !==
          (data.expectedSubmissionVersion ?? 1)) ||
      !semanticValuesEqual(
        lockedSubmission.payload,
        expectedSubmissionPayload ?? submission.payload,
      )
    ) {
      throw createHttpError(409, 'The student replaced this work. Reload before grading.')
    }
    const gradeBefore = await tx.grade.findFirst({
      where: { submissionId, deletedAt: null },
    })
    const previousTime = gradeBefore?.updatedAt?.getTime()
    if (expectedGradeUpdatedAt && Date.parse(expectedGradeUpdatedAt) !== previousTime) {
      throw createHttpError(409, 'The grade changed. Reload before grading.')
    }
    const { assignment } = lockedSubmission
    if (assignment.type !== submission.assignment.type) {
      throw createHttpError(409, 'The assignment changed. Reload before grading.')
    }
    const normalizedData = normalizeGradePayload(assignment.type, data, !!gradeBefore)
    validateGradePoints(assignment, normalizedData, gradeBefore, invalidPointTokens)
    const gradeContentChanged =
      !gradeBefore ||
      (rubricBreakdown !== undefined &&
        !semanticValuesEqual(gradeBefore.rubricBreakdown, rubricBreakdown)) ||
      !numericGradeValueMatches(gradeBefore.rawScore, normalizedData.rawScore) ||
      (adjustments !== undefined &&
        !semanticValuesEqual(gradeBefore.adjustments, adjustments)) ||
      !numericGradeValueMatches(gradeBefore.finalScore, normalizedData.finalScore) ||
      !numericGradeValueMatches(gradeBefore.band, normalizedData.band) ||
      (normalizedData.feedbackMd !== undefined &&
        !semanticValuesEqual(gradeBefore.feedback, normalizedData.feedbackMd))
    const grade = await tx.grade.upsert({
      where: { submissionId },
      create: {
        submissionId,
        graderId: actor.id,
        rubricBreakdown,
        rawScore: normalizedData.rawScore,
        adjustments,
        finalScore: normalizedData.finalScore,
        band: normalizedData.band,
        feedback: normalizedData.feedbackMd,
        gradedAt,
      },
      update: {
        deletedAt: null,
        // Ensure even consecutive writes in the same millisecond have different revisions.
        updatedAt: new Date(Math.max(Date.now(), (previousTime ?? 0) + 1)),
        ...(gradeContentChanged ? { graderId: actor.id, gradedAt } : {}),
        rubricBreakdown: rubricBreakdown ?? (!gradeBefore ? Prisma.DbNull : undefined),
        rawScore: normalizedData.rawScore ?? (!gradeBefore ? null : undefined),
        adjustments: adjustments ?? (!gradeBefore ? Prisma.DbNull : undefined),
        finalScore: normalizedData.finalScore ?? (!gradeBefore ? null : undefined),
        band: normalizedData.band ?? (!gradeBefore ? null : undefined),
        feedback: normalizedData.feedbackMd ?? (!gradeBefore ? null : undefined),
      },
    })
    await tx.submission.update({
      where: { id: submissionId },
      data: { status: 'graded' },
    })
    // Queue publication atomically with the grade, so a scoring retry cannot lose it.
    if (gradeContentChanged) {
      const channels: NotificationChannel[] = ['inapp', 'email']
      const payloadJson: Prisma.InputJsonObject = {
        submissionId,
        assignmentId: submission.assignment.id,
        assignmentTitle: submission.assignment.title,
        courseId: submission.assignment.courseId,
        courseTitle: submission.assignment.course?.title ?? '',
        gradedAt: new Date().toISOString(),
      }

      await enqueueNotification(
        {
          userId: submission.student.id,
          type: 'graded',
          payload: payloadJson,
          channels,
        },
        tx,
      )
    }
    return { gradeBefore, grade }
  })
  await writeGradeAuditLog({
    actorId: actor.id,
    entityId: grade.id ?? submissionId,
    submissionId,
    graderId: actor.id,
    before: gradeBefore,
    after: grade,
  })

  return grade
}

export async function getGrade(params: unknown, actor?: GradingActor) {
  const { submissionId } = submissionScopedParamsSchema.parse(params)
  const grade = await prisma.grade.findFirst({
    where: buildGradeReadWhere(submissionId, actor),
    include: {
      grader: {
        select: {
          fullName: true,
        },
      },
      aiFeedbackDrafts: {
        where: {
          deletedAt: null,
          status: {
            in: ['approved', 'finalized'],
          },
          visibilityMode: {
            in: ['teacher_reviewed', 'instant_student_visible'],
          },
        },
        select: {
          id: true,
          status: true,
          visibilityMode: true,
        },
        orderBy: [{ decidedAt: 'desc' }, { createdAt: 'desc' }],
        take: 1,
      },
    },
  })
  if (!grade) {
    if (actor?.role === UserRole.student) {
      const provisionalGrade = toProvisionalOnlyGrade(
        await getStudentVisibleAiFeedbackDraft({
          submissionId,
          studentId: actor.id,
        }),
        submissionId,
      )

      if (provisionalGrade) {
        return provisionalGrade
      }
    }

    throw createNotFoundError('Grade', submissionId)
  }
  const studentAiFeedback =
    actor?.role === UserRole.student
      ? toStudentAiFeedback(
          await getStudentVisibleAiFeedbackDraft({
            submissionId,
            studentId: actor.id,
          }),
        )
      : undefined
  const { grader, aiFeedbackDrafts, ...gradePayload } = grade
  return {
    ...gradePayload,
    graderName: grader.fullName,
    feedbackLabel: feedbackLabelForGrade({ aiFeedbackDrafts }),
    ...(studentAiFeedback ? { studentAiFeedback } : {}),
  }
}
