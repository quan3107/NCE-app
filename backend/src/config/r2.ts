/**
 * File: src/config/r2.ts
 * Purpose: Read private R2 settings at the storage boundary.
 * Why: Unconfigured deployments must fail closed without disabling unrelated APIs.
 */
import { lstatSync, readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { z } from 'zod'
import { createHttpError } from '../utils/httpError.js'

const settingsSchema = z.object({
  accountId: z.string().regex(/^[a-f0-9]{32}$/i),
  bucket: z
    .string()
    .min(3)
    .max(63)
    .regex(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(32),
  jurisdiction: z.enum(['default', 'eu', 'us', 'fedramp']),
})

function mountedCredential(path: string | undefined) {
  if (!path || !isAbsolute(path)) return
  const file = lstatSync(path)
  if (!file.isFile() || file.size > 4096 || (file.mode & 0o037) !== 0) return
  const value = readFileSync(path, 'utf8').replace(/\r?\n$/, '')
  return /^[!-~]+$/.test(value) ? value : undefined
}

function credentials() {
  const {
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_ACCESS_KEY_ID_FILE,
    R2_SECRET_ACCESS_KEY_FILE,
  } = process.env
  if (R2_ACCESS_KEY_ID_FILE === undefined && R2_SECRET_ACCESS_KEY_FILE === undefined) {
    return {
      accessKeyId: R2_ACCESS_KEY_ID?.trim(),
      secretAccessKey: R2_SECRET_ACCESS_KEY?.trim(),
    }
  }
  // Never combine credentials from different deployments or fall back
  // to inline credentials after a mount or permission failure.
  if (R2_ACCESS_KEY_ID !== undefined || R2_SECRET_ACCESS_KEY !== undefined) return
  try {
    const accessKeyId = mountedCredential(R2_ACCESS_KEY_ID_FILE)
    const secretAccessKey = mountedCredential(R2_SECRET_ACCESS_KEY_FILE)
    if (accessKeyId !== secretAccessKey) return { accessKeyId, secretAccessKey }
  } catch {
    // Use the same safe configuration error for missing or unreadable mounts.
    return
  }
}

export function getR2Settings() {
  const result = settingsSchema.safeParse({
    accountId: process.env.R2_ACCOUNT_ID?.trim(),
    bucket: process.env.R2_BUCKET?.trim(),
    ...credentials(),
    jurisdiction: process.env.R2_JURISDICTION?.trim() || 'default',
  })
  if (!result.success) {
    // Never include validation input or provider credentials in API/log errors.
    const error = createHttpError(
      503,
      'File storage is not configured. Contact the administrator.',
    )
    // This fixed message contains no provider details and gives users a recovery path.
    error.expose = true
    throw error
  }
  const settings = result.data
  const jurisdiction =
    settings.jurisdiction === 'default' ? '' : `.${settings.jurisdiction}`
  return {
    ...settings,
    endpoint: `https://${settings.accountId}${jurisdiction}.r2.cloudflarestorage.com`,
  }
}
