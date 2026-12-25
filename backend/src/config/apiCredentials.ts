/**
 * src/config/apiCredentials.ts — block owner inputs before loading the API.
 * The in-process job runner inherits this environment. Owner tools never import the server.
 */
import { lstatSync } from 'node:fs'

const ownerSettings = [
  'DIRECT_URL',
  'DIRECT_DATABASE_CA_CERT_PATH',
  'POSTGRES_PASSWORD',
  'POSTGRES_PASSWORD_FILE',
] as const

export function assertApiCredentials(env: NodeJS.ProcessEnv) {
  if (ownerSettings.some((name) => Object.hasOwn(env, name))) {
    throw new Error('Remove database owner settings from the deployed API')
  }

  // Include unreadable files and dangling links. Only the database service
  // should see this Compose secret, even when its environment variable is absent.
  if (lstatSync('/run/secrets/postgres_password', { throwIfNoEntry: false })) {
    throw new Error('Remove the database password mount from the deployed API')
  }
}

if (process.env.NODE_ENV === 'production') {
  assertApiCredentials(process.env)
}
