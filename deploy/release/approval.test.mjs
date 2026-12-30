// deploy/release/approval.test.mjs tests protected workflow decisions offline.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { authorized } from './approval.mjs'

const env = { GITHUB_RUN_ATTEMPT: '1', GITHUB_RUN_ID: '1234', NCE_ENABLED: 'true' }
const approved = {
  state: 'approved',
  user: { login: 'reviewer' },
  environments: [{ name: 'rehearsal' }],
}

test('require a fresh enabled workflow and an approval on that run', () => {
  for (const overrides of [
    { GITHUB_RUN_ATTEMPT: '2' },
    { GITHUB_RUN_ID: 'not-a-run' },
    { NCE_ENABLED: '' },
  ]) {
    assert.equal(
      authorized(
        { ...env, ...overrides },
        () => assert.fail(),
        () => assert.fail(),
      ),
      false,
    )
  }
  for (const history of [
    [],
    null,
    [{ ...approved, state: 'rejected' }],
    [{ ...approved, environments: [{ name: 'production' }] }],
    [{ ...approved, user: null }],
  ]) {
    assert.equal(
      authorized(
        env,
        () => history,
        () => assert.fail(),
      ),
      false,
    )
  }
})
test('recheck exact main push results after waiting for approval', () => {
  for (const success of [true, false]) {
    assert.equal(
      authorized(
        env,
        (id) => {
          assert.equal(id, env.GITHUB_RUN_ID)
          return [approved]
        },
        (context) => {
          assert.equal(context, env)
          return success
        },
      ),
      success,
    )
  }
})
