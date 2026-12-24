/**
 * File: tests/prisma/nceContentSeeds.database.test.ts
 * Purpose: Verify replay restores the demo course's ordered lesson mappings.
 * Why: Replaying a seed must neither duplicate lessons nor leave stale sequences.
 */
import { expect, it, vi } from 'vitest'
import type { PrismaClient } from '../../src/prisma/generated.js'
import { seedNceContent } from '../../src/prisma/seeds/nceContent.seed.js'
import { runDatabaseTestTransaction } from './databaseTestClient.js'

// Keep both seed passes inside one rollback and avoid writing demo media.
vi.mock('../../src/prisma/seeds/nceAssets.seed.js', () => ({
  seedNceAssets: () => ({ assets: 0 }),
}))

it.runIf(process.env.CI === 'true' || process.env.RUN_DATABASE_TESTS === 'true')(
  'restores the original course lesson sequence on replay',
  async () => {
    const rollback = new Error('rollback demo course')
    await expect(
      runDatabaseTestTransaction(async (tx) => {
        const client = {
          $transaction: (run: (transaction: typeof tx) => Promise<unknown>) => run(tx),
        } as PrismaClient
        const { lessons } = await seedNceContent(client)
        const assignments = () =>
          tx.nceCourseLessonAssignment.findMany({
            where: {
              course: {
                title: 'New Concept English Book 1 Foundations',
                deletedAt: null,
              },
            },
            select: { courseId: true, lessonId: true, sequence: true },
            orderBy: { sequence: 'asc' },
          })
        const original = await assignments()
        expect(original).toHaveLength(lessons)
        await tx.nceCourseLessonAssignment.updateMany({
          where: { courseId: original[0].courseId },
          data: { sequence: { increment: lessons } },
        })
        await seedNceContent(client)
        expect(await assignments()).toEqual(original)
        throw rollback
      }),
    ).rejects.toBe(rollback)
  },
)
