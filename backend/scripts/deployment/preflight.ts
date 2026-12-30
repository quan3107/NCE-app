/**
 * scripts/deployment/preflight.ts — one offline check per hosted API process.
 * Import the real production readers only inside a redacted error boundary.
 */
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'
import { accessSync, constants, readFileSync, statSync } from 'node:fs'
import { isAbsolute, resolve } from 'node:path'
import { assertDatabaseIdentities } from './databaseIdentities.js'

function requireSetting(valid: unknown) {
  if (!valid) throw new Error('Invalid deployment input')
}

function runtimePath(input: string) {
  requireSetting(isAbsolute(input))
  // Match the API's lexical normalization before the OS follows symlinks.
  return resolve(input)
}

function checkMounts(privateInput: string, publicInput: string, audioInput: string) {
  const privatePath = runtimePath(privateInput)
  const publicPath = runtimePath(publicInput)
  const audio = runtimePath(audioInput)
  for (const file of [privatePath, publicPath]) {
    requireSetting(statSync(file).isFile())
  }
  requireSetting((statSync(privatePath).mode & 0o037) === 0)
  // Parse the same unmodified PEM text as the token service.
  const privateKey = createPrivateKey(readFileSync(privatePath, 'utf8'))
  const publicPem = readFileSync(publicPath, 'utf8')
  // OpenSSL can ignore trailing blocks. Never accept private material in
  // the less restricted public file, even after a matching public key.
  const singlePublicKey =
    /^-----BEGIN ((?:RSA )?PUBLIC KEY)-----\r?\n[A-Za-z0-9+/=\r\n]+-----END \1-----\s*$/
  requireSetting(singlePublicKey.test(publicPem))
  const publicKey = createPublicKey(publicPem)
  requireSetting(
    privateKey.asymmetricKeyType === 'rsa' &&
      (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048 &&
      createPublicKey(privateKey).equals(publicKey),
  )
  // Exercise RS256 as the API does without issuing a usable token.
  const challenge = Buffer.from('nce-hosted-preflight')
  const signature = sign('RSA-SHA256', challenge, privateKey)
  requireSetting(verify('RSA-SHA256', challenge, publicKey, signature))
  requireSetting(statSync(audio).isDirectory())
  accessSync(audio, constants.R_OK | constants.X_OK)
}

async function main() {
  let stage = 'API environment'
  try {
    // This must run first. A non-production mode can load developer dotenv files.
    await import('../../src/config/deployment.js')
    await import('../../src/config/apiCredentials.js')
    const { config } = await import('../../src/config/env.js')
    const env = process.env
    requireSetting(config.nodeEnv === 'production' && config.port <= 65535)
    requireSetting(
      config.google.clientId.trim() &&
        config.google.clientSecret.trim() &&
        config.email.brevoApiKey.trim() &&
        config.email.senderName.trim(),
    )
    requireSetting(!config.aiFeedback.enabled && !config.google.testFixture.enabled)
    requireSetting(
      !env.JWT_PRIVATE_KEY && !env.JWT_PUBLIC_KEY && !env.NODE_TLS_REJECT_UNAUTHORIZED,
    )
    requireSetting(config.trustProxy.length && env.TRUST_PROXY?.trim())
    // Compile the trust list exactly as the server does, without listening.
    const { default: express } = await import('express')
    express().set('trust proxy', config.trustProxy)
    await import('../../src/config/logger.js')
    requireSetting(
      config.cors.allowedOrigins.every((origin) => new URL(origin).protocol === 'https:'),
    )

    stage = 'approved targets'
    const [database, callback, account, jurisdiction, bucket, origins] =
      process.argv.slice(2)
    requireSetting(
      process.argv.length === 8 &&
        database &&
        callback &&
        account &&
        jurisdiction &&
        bucket &&
        // Recovery and notifications link to the first effective origin.
        origins === config.cors.allowedOrigins.join(','),
    )

    stage = 'database identities'
    assertDatabaseIdentities(env, database)

    stage = 'Google callback'
    const registered = new URL(callback)
    requireSetting(
      registered.protocol === 'https:' &&
        callback === registered.origin + '/api/v1/auth/google/callback' &&
        config.google.redirectUri === callback,
    )

    stage = 'private storage'
    const { getR2Settings } = await import('../../src/config/r2.js')
    const settings = getR2Settings()
    requireSetting(
      settings.accountId === account &&
        settings.bucket === bucket &&
        settings.jurisdiction === jurisdiction &&
        !bucket.includes('.'),
    )

    stage = 'key and audio mounts'
    requireSetting(config.nceAssets.root === env.NCE_ASSET_ROOT)
    checkMounts(
      config.jwt.privateKeyPath,
      config.jwt.publicKeyPath,
      config.nceAssets.root,
    )
    console.log('Hosted settings passed offline preflight')
  } catch {
    // Zod issues, URL parser errors and filesystem diagnostics can expose inputs.
    console.error(`Hosted preflight failed at ${stage}`)
    process.exitCode = 1
  }
}

await main()
