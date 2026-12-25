/**
 * tests/modules/auth/signingRecovery.test.ts — exercise production RSA reloads.
 * Keep real session rotation and audio signing, with disposable persistence.
 */
import { generateKeyPairSync, randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { applyBackendTestEnvDefaults } from '../../setup/testEnvDefaults.js'

vi.mock('../../../src/modules/auth/auth.audit.js', () => ({
  writeAuthAuditLogSafely: vi.fn(),
}))

const fixture = vi.hoisted(() => ({
  findSession: vi.fn(),
  findUser: vi.fn(),
  findCourse: vi.fn(),
  findAssignments: vi.fn(),
  createSession: vi.fn(),
  runWithRole: (_role: unknown, run: () => unknown) => run(),
}))
vi.mock('../../../src/prisma/client.js', () => ({ runWithRole: fixture.runWithRole }))
vi.mock('../../../src/config/prismaClient.js', () => {
  const authSession = {
    findFirst: fixture.findSession,
    updateMany: async () => ({ count: 1 }),
    create: fixture.createSession,
  }
  return {
    runWithRole: fixture.runWithRole,
    prisma: {
      user: { findFirst: fixture.findUser },
      course: { findFirst: fixture.findCourse },
      nceCourseLessonAssignment: { findMany: fixture.findAssignments },
      authSession,
      $executeRaw: vi.fn(),
      $queryRaw: vi.fn(),
      $transaction: (run: (tx: unknown) => unknown) => run({ authSession }),
    },
  }
})

function generatePair() {
  return generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  })
}

async function restart(root: string, pair: ReturnType<typeof generatePair>) {
  writeFileSync(join(root, 'private'), pair.privateKey, { mode: 0o600 })
  writeFileSync(join(root, 'public'), pair.publicKey, { mode: 0o600 })
  vi.resetModules()
  return import('../../../src/modules/auth/auth.tokens.js')
}

const key = 'nce/lesson.mp3'
const courseId = randomUUID()
const actor = { id: randomUUID(), role: 'student', status: 'active' } as const

async function requestAudio() {
  const { getNceAssetContentLocation } =
    await import('../../../src/modules/nce-attempts/nce-attempts.service.js')
  const location = await getNceAssetContentLocation({ courseId }, { key }, actor)
  const url = new URL(location.url, 'https://api.example.test')
  expect(url.pathname).toBe(`/api/v1/courses/${courseId}/nce-assets/content/audio`)
  expect(url.searchParams.get('key')).toBe(key)
  return url.searchParams.get('token') ?? ''
}

it('restores both token types and renews them after single-pair rotation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'nce-rotation-'))
  const original = process.env
  try {
    process.env = {}
    applyBackendTestEnvDefaults()
    Object.assign(process.env, {
      NODE_ENV: 'production',
      JWT_PRIVATE_KEY_PATH: join(root, 'private'),
      JWT_PUBLIC_KEY_PATH: join(root, 'public'),
      NCE_ASSET_ROOT: root,
    })
    mkdirSync(join(root, 'nce'))
    writeFileSync(join(root, key), 'synthetic audio')
    const familyId = randomUUID()
    const session = { id: randomUUID(), familyId, userId: actor.id }
    const refreshToken = randomUUID()
    const { hashValue } = await import('../../../src/modules/auth/auth.crypto.js')
    const storedHash = hashValue(refreshToken)
    fixture.findSession.mockImplementation(({ where }) =>
      where.refreshTokenHash === storedHash ? session : null,
    )
    fixture.createSession.mockImplementation(({ data }) => data)
    fixture.findUser.mockResolvedValue({
      ...actor,
      email: 'student@example.test',
      fullName: 'Student',
    })
    fixture.findCourse.mockResolvedValue({
      enrollments: [{ userId: actor.id, roleInCourse: actor.role, user: actor }],
    })
    fixture.findAssignments.mockResolvedValue([
      { lesson: { exercises: [{ content: { audioKey: key } }] } },
    ])

    const backup = generatePair()
    const first = await restart(root, backup)
    const access = first.signAccessToken({ ...actor, userId: actor.id, familyId })
    const audio = await requestAudio()
    const restored = await restart(root, backup)
    for (const claims of [
      restored.verifyAccessToken(access),
      restored.verifyNceAssetToken(audio),
    ]) {
      expect(claims.sub).toBe(actor.id)
      expect(claims.exp - claims.iat).toBe(900)
    }

    const next = await restart(root, generatePair())
    expect(() => next.verifyAccessToken(access)).toThrow('invalid signature')
    expect(() => next.verifyNceAssetToken(audio)).toThrow('invalid signature')
    const { handleSessionRefresh } =
      await import('../../../src/modules/auth/auth.refresh.js')
    const renewed = await handleSessionRefresh({}, { refreshToken })
    expect(fixture.createSession).toHaveBeenCalledOnce()
    expect(renewed.refreshToken !== refreshToken).toBe(true)
    const claims = next.verifyAccessToken(renewed.accessToken)
    expect(claims.sub).toBe(actor.id)
    expect(claims.sid).toBe(familyId)
    const replacement = next.verifyNceAssetToken(await requestAudio())
    expect(replacement.sub).toBe(claims.sub)
    expect(replacement.courseId).toBe(courseId)
    expect(replacement.key).toBe(key)
  } finally {
    process.env = original
    vi.resetModules()
    rmSync(root, { recursive: true, force: true })
  }
}, 30000)
