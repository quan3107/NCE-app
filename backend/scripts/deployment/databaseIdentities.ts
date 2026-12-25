/**
 * scripts/deployment/databaseIdentities.ts — validate hosted PostgreSQL URLs offline.
 * Compare both with a separately approved host:port/database before any connection.
 */
import { isIP } from 'node:net'

function readPassword(input: string | undefined, role: string, target: string) {
  // Accept one authority with an explicit port. pg allows query parameters to
  // replace credentials and hosts, so allow only a single verified TLS mode.
  const match = input?.match(
    /^postgres(?:ql)?:\/\/([^:@/?#]+):([^@/?#]+)@([a-zA-Z0-9.-]+|\[[0-9a-fA-F:]+\]):([1-9]\d{0,4})\/([a-zA-Z0-9_-]+)(?:\?sslmode=verify-full)?$/,
  )
  if (!match || !input || /[\s\\]/.test(input)) return
  const [, user, password, host, port, database] = match
  if (Number(port) > 65535 || `${host}:${port}/${database}` !== target) return
  if (host.startsWith('[')) {
    if (isIP(host.slice(1, -1)) !== 6) return
  } else if (
    host
      .split('.')
      .some((label) => !/^[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/.test(label))
  ) {
    return
  }
  try {
    if (decodeURIComponent(user) !== role) return
    const decoded = decodeURIComponent(password)
    if (decoded.trim() && !decoded.includes('\0')) return decoded
  } catch {
    // Do not propagate parser errors or their inputs.
    return
  }
}

export function assertDatabaseIdentities(env: NodeJS.ProcessEnv, target: string) {
  const runtime = readPassword(env.DATABASE_URL, 'nce_runtime', target)
  const jobs = readPassword(env.JOB_DATABASE_URL, 'nce_job_runner', target)
  // Even with complete URLs, pg inherits session options from the environment.
  // Keep the same ambient PG* boundary as the short-lived owner launcher.
  const inheritedOptions = Object.entries(env).some(
    ([name, value]) => /^PG/i.test(name) && Boolean(value),
  )
  if (inheritedOptions || !runtime || !jobs || runtime === jobs) {
    throw new Error(
      'Require separate nce_runtime and nce_job_runner credentials on the approved database',
    )
  }
}
