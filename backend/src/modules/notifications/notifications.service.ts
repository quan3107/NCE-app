/**
 * File: src/modules/notifications/notifications.service.ts
 * Purpose: Implement notification persistence workflows via Prisma.
 * Why: Keeps notification logic isolated from transport-specific code.
 */
import {
  NotificationChannel,
  NotificationStatus,
  Prisma,
  UserRole,
} from '../../prisma/index.js'

import { logger } from '../../config/logger.js'
import { isReminderEligible } from '../../jobs/deadlineReminders.js'
import { courseAssignmentAccessWhere } from '../courses/courses.shared.js'
import { prisma } from '../../prisma/client.js'
import { createHttpError, createNotFoundError } from '../../utils/httpError.js'
import {
  createNotificationSchema,
  DEFAULT_NOTIFICATION_LIMIT,
  markNotificationsReadSchema,
  notificationQuerySchema,
  notificationIdParamsSchema,
} from './notifications.schema.js'

type NotificationActor = {
  id: string
  role: UserRole
}

type NotificationRecord = Awaited<ReturnType<typeof prisma.notification.findMany>>[number]

const RESENDABLE_STATUSES = new Set<NotificationStatus>([
  NotificationStatus.failed,
  NotificationStatus.dead_letter,
  NotificationStatus.suppressed,
  NotificationStatus.delivery_unknown,
])

export async function listNotificationDeliveries(query: unknown) {
  const { limit = DEFAULT_NOTIFICATION_LIMIT, cursor } =
    notificationQuerySchema.parse(query)
  const rows = await prisma.notification.findMany({
    where: { deletedAt: null },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    // Operational metadata only: payloads can contain private educational content.
    select: {
      id: true,
      userId: true,
      type: true,
      channel: true,
      status: true,
      attemptCount: true,
      lastAttemptAt: true,
      nextAttemptAt: true,
      deadLetteredAt: true,
    },
  })
  return {
    data: rows.slice(0, limit),
    nextCursor: rows.length > limit ? rows[limit - 1]!.id : null,
  }
}

export async function listNotifications(actor: NotificationActor, query: unknown) {
  const { limit: rawLimit, cursor } = notificationQuerySchema.parse(query)
  const limit = rawLimit ?? DEFAULT_NOTIFICATION_LIMIT

  const notifications = await prisma.notification.findMany({
    where: {
      deletedAt: null,
      userId: actor.id,
      AND: [
        { type: { not: 'weekly_digest' } },
        {
          OR: [
            { type: { not: 'due_soon' } },
            { type: 'due_soon', channel: 'inapp', status: 'sent' },
          ],
        },
      ],
      OR: [
        { announcementId: null },
        {
          channel: 'inapp',
          announcement: {
            deletedAt: null,
            course: courseAssignmentAccessWhere(actor, 'read'),
          },
        },
      ],
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    ...(cursor
      ? {
          cursor: { id: cursor },
          skip: 1,
        }
      : {}),
  })

  const hasMore = notifications.length > limit
  const visibleNotifications = hasMore ? notifications.slice(0, limit) : notifications
  const eligibility = await Promise.all(
    visibleNotifications.map(
      (item) =>
        item.type !== 'due_soon' || isReminderEligible(actor.id, item.payload, false),
    ),
  )
  const data = visibleNotifications
    .filter((_item, index) => eligibility[index])
    .map(toDisplayNotification)
  const nextCursor = hasMore
    ? (visibleNotifications[visibleNotifications.length - 1]?.id ?? null)
    : null

  return {
    data,
    nextCursor,
  }
}

export async function createNotification(payload: unknown) {
  const data = createNotificationSchema.parse(payload)
  // Default payload to empty object for required JSON column.
  const payloadJson = (data.payload ?? {}) as Prisma.InputJsonObject

  const notification = await prisma.notification.create({
    data: {
      userId: data.userId,
      type: data.template,
      payload: payloadJson,
      channel: data.channel,
      // New notifications start queued until delivery jobs update status.
      status: 'queued',
    },
  })

  return toDisplayNotification(notification)
}

export async function getNotificationById(params: unknown, actor: NotificationActor) {
  const { notificationId } = notificationIdParamsSchema.parse(params)
  const where: Prisma.NotificationWhereInput = {
    id: notificationId,
    deletedAt: null,
  }

  if (actor.role !== UserRole.admin) {
    where.userId = actor.id
    where.OR = [
      { announcementId: null },
      {
        announcement: {
          deletedAt: null,
          course: courseAssignmentAccessWhere(actor, 'read'),
        },
      },
    ]
  }

  const notification = await prisma.notification.findFirst({
    where,
  })
  if (!notification) {
    throw createNotFoundError('Notification', notificationId)
  }
  if (actor.role !== UserRole.admin) {
    if (
      notification.type === 'weekly_digest' ||
      (notification.type === 'due_soon' &&
        (notification.channel !== 'inapp' ||
          notification.status !== 'sent' ||
          !(await isReminderEligible(actor.id, notification.payload, false))))
    ) {
      throw createNotFoundError('Notification', notificationId)
    }
    return toDisplayNotification(notification)
  }
  return notification
}

function toDisplayNotification(notification: NotificationRecord) {
  return {
    id: notification.id,
    userId: notification.userId,
    type: notification.type,
    payload: notification.payload,
    channel: notification.channel,
    status: notification.status,
    sentAt: notification.sentAt,
    readAt: notification.readAt,
    createdAt: notification.createdAt,
    updatedAt: notification.updatedAt,
    deletedAt: notification.deletedAt,
  }
}

export async function resendNotification(params: unknown) {
  const { notificationId } = notificationIdParamsSchema.parse(params)
  const notification = await prisma.notification.findFirst({
    where: { id: notificationId, deletedAt: null },
  })

  if (!notification) {
    throw createNotFoundError('Notification', notificationId)
  }

  if (!RESENDABLE_STATUSES.has(notification.status)) {
    throw createHttpError(409, 'Notification is not in a resendable state.', {
      status: notification.status,
    })
  }

  // Restored email may already have reached the provider after the snapshot.
  if (
    (notification.announcementId ||
      notification.type === 'due_soon' ||
      notification.failureReason === 'restore_delivery_unverified') &&
    notification.status === 'delivery_unknown'
  ) {
    throw createHttpError(
      409,
      'Confirm delivery with the email provider; this uncertain notification cannot be resent safely.',
    )
  }

  const resendResult = await prisma.notification.updateMany({
    where: {
      id: notificationId,
      deletedAt: null,
      status: notification.status,
      failureReason: notification.failureReason,
    },
    data: {
      attemptCount: 0,
      deadLetteredAt: null,
      failureReason: null,
      lastAttemptAt: null,
      // Eligible immediately. Preserve the requeue time across read receipts.
      nextAttemptAt: new Date(),
      readAt: null,
      sentAt: null,
      status: NotificationStatus.queued,
    },
  })
  if (resendResult.count !== 1) {
    throw createHttpError(409, 'Notification state changed before resend.', {
      status: notification.status,
    })
  }

  const resentNotification = await prisma.notification.findFirst({
    where: { id: notificationId, deletedAt: null },
  })
  if (!resentNotification) {
    throw createNotFoundError('Notification', notificationId)
  }

  logger.info(
    {
      event: 'notification_delivery_resent',
      notification_id: notificationId,
      previous_status: notification.status,
    },
    'Notification queued for resend',
  )

  return resentNotification
}

export async function markNotificationsRead(payload: unknown, actor: NotificationActor) {
  const data = markNotificationsReadSchema.parse(payload)

  if (actor.role !== UserRole.admin && actor.id !== data.userId) {
    throw createHttpError(403, 'Forbidden')
  }

  const where: Prisma.NotificationWhereInput = {
    userId: data.userId,
    deletedAt: null,
  }

  if (data.notificationIds && data.notificationIds.length > 0) {
    where.id = { in: data.notificationIds }
  }

  const result = await prisma.notification.updateMany({
    where: {
      ...where,
      readAt: null,
    },
    data: {
      readAt: new Date(),
    },
  })

  return {
    userId: data.userId,
    updatedCount: result.count,
  }
}

type EnqueueNotificationInput = {
  eventKey?: string
  userId: string
  type: string
  payload: Prisma.InputJsonObject
  channels: NotificationChannel[]
}

export async function enqueueNotification(
  input: EnqueueNotificationInput,
  client: Pick<Prisma.TransactionClient, 'notification'> = prisma,
): Promise<void> {
  const payload = (input.payload ?? {}) as Prisma.InputJsonObject
  if (input.channels.length === 0) {
    return
  }

  await client.notification.createMany({
    ...(input.eventKey ? { skipDuplicates: true } : {}),
    data: input.channels.map((channel) => ({
      userId: input.userId,
      type: input.type,
      payload,
      channel,
      status: 'queued',
      ...(input.eventKey
        ? { eventKey: `${input.eventKey}:${input.userId}:${channel}` }
        : {}),
    })),
  })
}
