// deploy/release/approval.mjs rejects unprotected or replayed workflow runs.
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { approved } from './ci-gate.mjs'

function history(run) {
  return JSON.parse(
    execFileSync(
      'gh',
      [
        'api',
        '--hostname',
        'github.com',
        'repos/quan3107/NCE-app/actions/runs/' + run + '/approvals',
      ],
      { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' },
    ),
  )
}

export function authorized(env, read = history, gate = approved) {
  if (
    env.GITHUB_RUN_ATTEMPT !== '1' ||
    !/^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID) ||
    env.NCE_ENABLED !== 'true'
  )
    return false
  const reviews = read(env.GITHUB_RUN_ID)
  if (!Array.isArray(reviews) || !reviews.length) return false
  // An environment auto-created without required reviewers has no approval.
  if (
    !reviews.every(
      (review) =>
        review.state === 'approved' &&
        review.user?.login &&
        review.environments?.some((environment) => environment.name === 'rehearsal'),
    )
  )
    return false
  return gate(env)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (!authorized(process.env)) throw Error()
  } catch {
    console.error(
      'Missing protected rehearsal approval or successful current main checks',
    )
    process.exitCode = 1
  }
}
