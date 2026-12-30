// deploy/release/ci-gate.mjs requires push CI for the exact main commit, even after an approval wait.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = 'quan3107/NCE-app'
const required = [
  'Dependency audits and OpenAPI',
  'Frontend component tests',
  'Backend build and database tests',
  'Backend build and browser tests',
  'Frontend install, lint, test, and build',
  'Backend lint and unit tests',
]

function read(path) {
  return JSON.parse(
    execFileSync('gh', ['api', '--hostname', 'github.com', 'repos/' + repo + path], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  )
}

function successful(result, sha) {
  return (
    result.status === 'completed' &&
    result.conclusion === 'success' &&
    result.head_sha === sha
  )
}

export function approved(env, get = read) {
  const sha = env.REVISION
  if (
    env.GITHUB_REPOSITORY !== repo ||
    env.GITHUB_EVENT_NAME !== 'workflow_dispatch' ||
    env.GITHUB_REF !== 'refs/heads/main' ||
    env.TARGET !== 'rehearsal' ||
    sha !== env.GITHUB_SHA ||
    !/^[0-9a-f]{40}$/.test(sha)
  )
    return false
  const runs = get(
    '/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=' +
      sha +
      '&per_page=2',
  )
  if (runs.total_count !== 1 || runs.workflow_runs.length !== 1) return false
  const [run] = runs.workflow_runs
  if (
    !Number.isSafeInteger(run.id) ||
    !Number.isSafeInteger(run.run_attempt) ||
    run.head_repository?.full_name !== repo ||
    run.event !== 'push' ||
    run.head_branch !== 'main' ||
    run.path !== '.github/workflows/ci.yml' ||
    !successful(run, sha)
  )
    return false
  const result = get('/actions/runs/' + run.id + '/jobs?filter=latest&per_page=100')
  const jobs = result.jobs
  // Missing jobs, partial reruns and skipped checks need a complete new CI run.
  if (
    !Array.isArray(jobs) ||
    jobs.length !== result.total_count ||
    !jobs.every((job) => job.run_attempt === run.run_attempt && successful(job, sha)) ||
    !required.every((name) => jobs.filter((job) => job.name === name).length === 1)
  )
    return false
  return get('/git/ref/heads/main').object?.sha === sha
}

if (resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url)) {
  try {
    if (!approved(process.env)) throw new Error()
    console.log('Main revision and CI checks verified')
  } catch {
    console.error(
      'Release blocked. Verify the main revision and rerun the complete CI workflow if needed.',
    )
    process.exitCode = 1
  }
}
