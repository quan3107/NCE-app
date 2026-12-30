// deploy/release/rollback-fixture.mjs supplies synthetic previous releases for local tests only.
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export function stageFixture(dir, id) {
  const put = (path, data) =>
    writeFileSync(join(dir, path), data, { flag: 'wx', mode: 0o600 })
  const archive = join(id, 'rollback')
  mkdirSync(join(dir, archive), { recursive: true, mode: 0o700 })
  if (!existsSync(join(dir, 'release.current'))) {
    put(
      'release.current',
      [
        'd'.repeat(40),
        'sha256:' + '1'.repeat(64),
        'sha256:' + '2'.repeat(64),
        randomUUID(),
      ].join(' ') + '\n',
    )
  }
  if (!existsSync(join(dir, 'pages.current'))) {
    put(
      'pages.current',
      [
        'app-rehearsal',
        randomUUID(),
        'e'.repeat(40),
        'sha256:' + createHash('sha256').update('bundle').digest('hex'),
      ].join(' ') + '\n',
    )
  }
  put(join(archive, 'backend'), readFileSync(join(dir, 'release.current')))
  put(join(archive, 'pages'), readFileSync(join(dir, 'pages.current')))
  put(join(archive, 'manifest'), 'bundle')
  for (const name of ['frontend', 'api', 'owner']) put(join(archive, name + '.tar'), name)
}
