// tests/modules/submissions/submissions.speaking.test.ts protects all three references across a draft save and submission.
import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { withRecordingMetadata } from '../../../src/modules/submissions/submissions.recording-metadata.js'
import { createSubmissionSchema } from '../../../src/modules/submissions/submissions.schema.js'
import {
  createSubmission,
  listSubmissions,
} from '../../../src/modules/submissions/submissions.service.js'

// Keep the real service, schema, persistence logic and metadata join. Store only JSON copies.
const db = vi.hoisted(() => ({
  assignment: { findFirst: vi.fn() },
  enrollment: { findFirst: async () => ({ id: 'enrolled' }) },
  file: { findMany: vi.fn() },
  submission: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  grade: { findFirst: async () => null },
  aiFeedbackDraft: { updateMany: vi.fn() },
  aiObjectiveExplanation: { updateMany: vi.fn() },
  $queryRaw: async ({ sql }: { sql: string }) =>
    sql.includes('clock_timestamp') ? [{ now: new Date() }] : [{ id: 'enrolled' }],
  $transaction: vi.fn(),
}))
vi.mock('../../../src/prisma/client.js', () => ({ prisma: db }))
vi.mock('../../../src/modules/audit-logs/audit-logs.service.js', () => ({
  writeAuditLogSafely: vi.fn(),
}))
vi.mock('../../../src/modules/submissions/submissions.notifications.js', () => ({
  notifyTeachersAboutSubmittedWork: vi.fn(),
}))

it('saves, reloads and submits the same three owned recordings', async () => {
  const student = { id: randomUUID(), role: 'student' }
  const params = { assignmentId: randomUUID() }
  const id = randomUUID()
  const recordings = [1, 2, 3].map((index) => ({
    part: 'part' + index,
    fileId: 'a1e8f7a0-ea72-4934-938f-d760546d000' + index,
    durationSeconds: index === 1 ? 17 : 1,
  }))
  db.assignment.findFirst.mockResolvedValue({
    id: params.assignmentId,
    courseId: randomUUID(),
    type: 'speaking',
    assignmentConfig: null,
    dueAt: null,
    publishedAt: new Date(),
  })
  db.file.findMany.mockResolvedValue(
    recordings.map(({ fileId, part }, index) => ({
      id: fileId,
      ownerId: student.id,
      objectKey: 'uploads/' + student.id + '/' + fileId + '/' + part + '.wav',
      size: 3,
      mime: 'audio/wav',
      checksum: String(index + 1).repeat(64),
    })),
  )
  db.$transaction.mockImplementation((callback) => callback(db))
  let row: string | undefined
  db.submission.findUnique.mockImplementation(() => (row ? JSON.parse(row) : null))
  db.submission.findMany.mockImplementation(({ where }) => {
    expect(where).toMatchObject({ ...params, studentId: student.id })
    return row ? [JSON.parse(row)] : []
  })
  db.submission.create.mockImplementation(({ data }) => {
    expect(row).toBeUndefined()
    row = JSON.stringify({ id, ...data })
    return JSON.parse(row)
  })
  db.submission.update.mockImplementation(({ where, data }) => {
    expect(where.id).toBe(id)
    if (!row) throw new Error('Expected saved draft')
    row = JSON.stringify({ ...JSON.parse(row), ...data })
    return JSON.parse(row)
  })

  const draft = { status: 'draft', payload: { version: 1, attempt: 1, recordings } }
  await createSubmission(params, createSubmissionSchema.parse(draft), student)
  const saved = await listSubmissions(params, {}, student)
  expect(saved).toEqual([expect.objectContaining({ id, ...draft })])
  const [reloaded] = await withRecordingMetadata(saved)
  const enriched = recordings.map((item, index) => ({
    ...item,
    fileName: item.part + '.wav',
    size: 3,
    mime: 'audio/wav',
    checksum: String(index + 1).repeat(64),
  }))
  expect(reloaded.payload).toMatchObject({ recordings: enriched })

  const { payload } = createSubmissionSchema.parse({ payload: reloaded.payload })
  const items = (payload.recordings as typeof enriched).map(
    ({ part, fileId, durationSeconds }) => ({ part, fileId, durationSeconds }),
  )
  const final = {
    status: 'submitted',
    payload: { ...payload, recordings: items, submittedAt: new Date().toISOString() },
  }
  await createSubmission(params, createSubmissionSchema.parse(final), student)
  const submitted = await listSubmissions(params, {}, student)
  expect(submitted).toEqual([
    expect.objectContaining({
      id,
      status: 'submitted',
      payload: expect.objectContaining({ recordings, attempt: 1 }),
    }),
  ])
  const [finalRead] = await withRecordingMetadata(submitted)
  expect(finalRead.payload).toMatchObject({ recordings: enriched })
})
