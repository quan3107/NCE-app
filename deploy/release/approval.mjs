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
    env.NCE_ENABLED !== 'true' ||
    !['publish', 'deploy'].includes(env.GITHUB_JOB)
  )
    return false
  const reviews = read(env.GITHUB_RUN_ID)
  if (!Array.isArray(reviews)) return false
  // Run history spans both jobs. Only deployment can request rehearsal,
  // and its dependency on publication keeps that review behind the build.
  const required = new Set(['rehearsal-publish'])
  if (env.GITHUB_JOB === 'deploy') required.add('rehearsal')
  for (const review of reviews) {
    if (
      review?.state !== 'approved' ||
      !review.user?.login ||
      !Array.isArray(review.environments) ||
      review.environments.length !== 1 ||
      !required.delete(review.environments[0]?.name)
    )
      return false
  }
  return required.size === 0 && gate(env)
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
