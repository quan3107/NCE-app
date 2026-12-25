/**
 * scripts/deployment/probeGoogle.ts — inspect the running API's OAuth destination.
 * The start route returns JSON. Never navigate to Google or forward session cookies.
 */
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const startPath = '/api/v1/auth/google'
const authorization = 'https://accounts.google.com/o/oauth2/v2/auth'

async function check(callback: string) {
  const { origin, protocol } = new URL(callback)
  if (protocol !== 'https:' || callback !== origin + startPath + '/callback') return false

  for (const conflict of [false, true]) {
    const response = await fetch(origin + startPath, {
      redirect: 'manual',
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
      headers: conflict
        ? { 'x-forwarded-host': 'conflict.invalid', 'x-forwarded-proto': 'http' }
        : {},
    })
    if (response.status !== 200) {
      await response.body?.cancel()
      return false
    }
    const { authorizationUrl } = await response.json()
    if (
      typeof authorizationUrl !== 'string' ||
      !authorizationUrl.startsWith(authorization + '?') ||
      /[\s#]/.test(authorizationUrl)
    )
      return false
    const redirects = new URL(authorizationUrl).searchParams.getAll('redirect_uri')
    if (redirects.length !== 1 || redirects[0] !== callback) return false
  }
  return true
}

export async function verifyGoogle(callback: string) {
  try {
    if (await check(callback)) return
  } catch {
    // URLs and response bodies may contain OAuth state or other sensitive data.
  }
  throw new Error('Google authorization destination could not be verified')
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  verifyGoogle(process.argv.length === 3 ? process.argv[2] : '').then(
    () => console.log('Google authorization destination verified'),
    () => {
      console.error('Google authorization destination could not be verified')
      process.exitCode = 1
    },
  )
}
