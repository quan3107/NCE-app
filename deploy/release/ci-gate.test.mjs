// deploy/release/ci-gate.test.mjs exercises release decisions without workflow tokens or network access.
import assert from 'node:assert/strict'
import test from 'node:test'
import { approved } from './ci-gate.mjs'

const sha = 'a'.repeat(40)
const env = {
  GITHUB_REPOSITORY: 'quan3107/NCE-app',
  GITHUB_EVENT_NAME: 'workflow_dispatch',
  GITHUB_REF: 'refs/heads/main',
  GITHUB_SHA: sha,
  REVISION: sha,
  TARGET: 'rehearsal',
}
const ok = { head_sha: sha, status: 'completed', conclusion: 'success', run_attempt: 1 }
const run = {
  ...ok,
  id: 31,
  event: 'push',
  head_repository: { full_name: env.GITHUB_REPOSITORY },
  head_branch: 'main',
  path: '.github/workflows/ci.yml',
}
const jobs = [
  'Dependency audits and OpenAPI',
  'Frontend component tests',
  'Frontend install, lint, test, and build',
  'Backend lint and unit tests',
  'Backend build and database tests',
  'Backend build and browser tests',
].map((name) => ({ ...ok, name }))
function check(runs = [run], results = jobs, head = sha) {
  return approved(env, (path) => {
    if (
      path ===
      '/actions/workflows/ci.yml/runs?event=push&branch=main&head_sha=' +
        sha +
        '&per_page=2'
    )
      return { total_count: runs.length, workflow_runs: runs }
    if (path === '/actions/runs/31/jobs?filter=latest&per_page=100')
      return { total_count: results.length, jobs: results }
    assert.equal(path, '/git/ref/heads/main')
    return { object: { sha: head } }
  })
}
test('allows only complete CI for the current main release', () => {
  assert.equal(check(), true)
  assert.equal(check([], jobs), false)
  assert.equal(check([run, run]), false)
  assert.equal(check([run], jobs, 'b'.repeat(40)), false)
  for (const diff of [
    { event: 'pull_request' },
    { head_branch: 'other' },
    { head_sha: 'x' },
    { path: 'other' },
    { status: 'in_progress' },
    { conclusion: 'failure' },
    { run_attempt: 2 },
  ]) {
    assert.equal(check([{ ...run, ...diff }]), false)
  }
})
test('blocks missing, repeated, skipped or failed checks', () => {
  assert.equal(check([run], jobs.slice(1)), false)
  assert.equal(check([run], [...jobs, jobs[0]]), false)
  for (const conclusion of ['failure', 'cancelled', 'skipped', null]) {
    assert.equal(check([run], [{ ...jobs[0], conclusion }, ...jobs.slice(1)]), false)
  }
})
test('rejects untrusted selections before API access', () => {
  for (const diff of [
    { TARGET: 'production' },
    { REVISION: 'main' },
    { GITHUB_EVENT_NAME: 'push' },
    { GITHUB_REF: 'refs/tags/main' },
    { GITHUB_REPOSITORY: 'other' },
  ]) {
    assert.equal(
      approved({ ...env, ...diff }, () => assert.fail()),
      false,
    )
  }
})
