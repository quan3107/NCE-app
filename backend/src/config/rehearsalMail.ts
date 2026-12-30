/**
 * src/config/rehearsalMail.ts — restrict all rehearsal sends to exact,
 * controlled addresses. The fixture job uses the same list parser.
 */
import { z } from 'zod'

export function approvedRecipients(list: string | undefined): Set<string> {
  const entries = list?.split(',') ?? []
  const address = z
    .email()
    .max(254)
    .refine((entry) => {
      const [local, domain] = entry.split('@')
      return (
        local.length <= 64 &&
        domain
          ?.split('.')
          .every(
            (label) =>
              label.length <= 63 && !label.startsWith('-') && !label.endsWith('-'),
          )
      )
    })
  if (
    !entries.length ||
    entries.some(
      (entry) =>
        !address.safeParse(entry).success ||
        entry !== entry.toLowerCase() ||
        entry.includes('*'),
    )
  ) {
    throw new Error('Invalid rehearsal mail approval')
  }
  return new Set(entries)
}

export function checkMailRecipient(to: string, env: NodeJS.ProcessEnv) {
  const mode = env.NCE_MAIL_ENVIRONMENT
  const list = env.NCE_REHEARSAL_RECIPIENTS
  if (mode === 'rehearsal') {
    if (approvedRecipients(list).has(to)) return
  } else if (list === undefined) {
    // Both hosted environments run in production mode. Only the future
    // production deployment can explicitly enable unrestricted delivery.
    if (mode === 'production' && env.NODE_ENV === 'production') return
    if (
      mode === undefined &&
      (env.NODE_ENV === 'development' ||
        env.NODE_ENV === 'test' ||
        env.NODE_ENV === undefined)
    )
      return
  }
  throw new Error('Email delivery blocked by recipient policy')
}
