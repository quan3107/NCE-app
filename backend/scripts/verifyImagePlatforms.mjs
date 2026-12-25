/**
 * File: backend/scripts/verifyImagePlatforms.mjs
 * Purpose: Build and check both Linux backend images locally.
 * Why: A builder's platform list alone cannot prove native modules work at runtime.
 */
import { spawnSync } from 'node:child_process'
import { relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const backend = fileURLToPath(new URL('../', import.meta.url))
const root = resolve(backend, '..')
const context = relative(root, backend)
const hostArch = { x64: 'amd64', arm64: 'arm64' }[process.arch] ?? process.arch
const nativePlatform = 'linux/' + hostArch
const commands = []

// Only record fixed arguments and probe names. Child output (including errors,
// image configuration and history) stays private even on nonzero exits.
function run(program, args, probe) {
  const display = probe ? [...args.slice(0, -1), '<' + probe + '>'] : args
  const command = [program, ...display].join(' ')
  const result = spawnSync(program, args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 1024 * 1024,
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
  })
  const exitCode = result.error ? null : result.status
  commands.push({ command, exitCode })
  return {
    exitCode,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  }
}

function output(program, args) {
  const result = run(program, args)
  return result.exitCode === 0 ? result.stdout.trim() : ''
}

function parseJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function matchedString(value, pattern) {
  return typeof value === 'string' && pattern.test(value) ? value : null
}

function isLocalSocket(endpoint) {
  return endpoint.startsWith('unix:///') || endpoint.startsWith('npipe:////./pipe/')
}

function inspectBuilder() {
  const info = output('docker', ['buildx', 'inspect'])
  const driver =
    info.match(
      /^[ \t]*Driver:[ \t]*(docker|docker-container|remote|kubernetes)[ \t]*$/m,
    )?.[1] ?? null
  const localDriver = driver === 'docker' || driver === 'docker-container'
  // A Docker driver can still target a remote daemon. Check every advertised
  // node and keep endpoint details out of the report.
  const endpoints = [...info.matchAll(/^[ \t]*Endpoint:[ \t]*(.*)$/gim)]
  const localEndpoints =
    endpoints.length > 0 &&
    endpoints.every(([, value]) => {
      const endpoint = value.trim()
      return endpoint === 'default' || isLocalSocket(endpoint)
    })
  const platforms = new Set()
  for (const [, list] of info.matchAll(/^[ \t]*Platforms:[ \t]*(.+)$/gm)) {
    for (const item of list.split(',')) {
      // Buildx may annotate a platform with a variant or a manual-selection star.
      const match = item.trim().match(/^linux\/([a-z0-9_]{1,16})(?:\/v\d+)?\*?$/)
      if (match) platforms.add('linux/' + match[1])
    }
  }
  return {
    driver,
    local: localDriver && localEndpoints,
    platforms: [...platforms].slice(0, 64),
  }
}

const builder = inspectBuilder()
// The daemon receiving --load and running the probes can differ from the builder.
const localDaemon = isLocalSocket(
  output('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']),
)
const revision = matchedString(output('git', ['rev-parse', 'HEAD']), /^[a-f0-9]{40}$/)
const status = run('git', ['status', '--porcelain'])
const dirty = status.exitCode === 0 ? status.stdout.length > 0 : null
const versionPattern = /\bv?(\d{1,4}\.\d{1,4}\.\d{1,4})\b/
const host = {
  os: process.platform,
  arch: process.arch,
  nativePlatform,
  node: process.version,
  localDaemon,
  docker: localDaemon
    ? (output('docker', ['version', '--format', '{{.Server.Version}}']).match(
        versionPattern,
      )?.[1] ?? null)
    : null,
  buildx: output('docker', ['buildx', 'version']).match(versionPattern)?.[1] ?? null,
}

function imageMetadata(tag) {
  const image = parseJson(output('docker', ['image', 'inspect', tag]))?.[0]
  if (!image?.Config) return null
  const { User, Cmd, Env } = image.Config
  // Never copy arbitrary environment values, command arguments or names to the report.
  return {
    tag,
    id: matchedString(image.Id, /^sha256:[a-f0-9]{64}$/),
    os: image.Os === 'linux' ? 'linux' : null,
    arch: ['amd64', 'arm64'].includes(image.Architecture) ? image.Architecture : null,
    variant: matchedString(image.Variant, /^v\d{1,2}$/),
    sizeBytes: Number.isSafeInteger(image.Size) ? image.Size : null,
    user: User === 'node' ? 'node' : null,
    cmd:
      JSON.stringify(Cmd) ===
      '["node","--import","./dist/config/deployment.js","dist/server.js"]'
        ? Cmd
        : null,
    NODE_ENV:
      Array.isArray(Env) && Env.includes('NODE_ENV=production') ? 'production' : null,
  }
}

function checkHistory(tag) {
  const history = output('docker', [
    'history',
    '--no-trunc',
    '--format',
    '{{.CreatedBy}}',
    tag,
  ])
  const sensitive =
    /secret|password|token|private[_-]?key|database_url|api[_-]?key|\.env\b/i
  const development =
    /(?:^|[\s/])(?:src|tests|__tests__|keys|storage|scripts|\.git)(?:\/|\s|$)/im
  const buildFiles =
    /devDependencies|tsconfig\.json|vitest\.config|eslint\.config|prisma\.config/i
  const unexpectedEnv = /^ENV (?!NODE_VERSION=|YARN_VERSION=|NODE_ENV=production\b)/m
  return (
    /^CMD \["node",? "--import",? "\.\/dist\/config\/deployment\.js",? "dist\/server\.js"\]/m.test(
      history,
    ) &&
    /^ENTRYPOINT \["docker-entrypoint\.sh"\]/m.test(history) &&
    /^USER node\b/m.test(history) &&
    /^ENV NODE_ENV=production\b/m.test(history) &&
    !sensitive.test(history) &&
    !development.test(history) &&
    !buildFiles.test(history) &&
    !unexpectedEnv.test(history)
  )
}

const runtimeProbe = `JSON.stringify({
  arch: process.arch, node: process.version,
  uid: process.getuid(), user: require('node:os').userInfo().username
})`

const filesProbe = String.raw`
  import { readFileSync, readdirSync, statSync } from 'node:fs'
  import assert from 'node:assert/strict'

  for (const file of [
    'package.json', 'dist/server.js', 'dist/app.js', 'dist/config/deployment.js',
    'dist/prisma/generated.js', 'dist/jobs/jobRunner.js',
  ]) {
    assert.ok(statSync('/app/' + file).isFile())
  }
  const pkg = JSON.parse(readFileSync('/app/package.json', 'utf8'))
  assert.ok(!('scripts' in pkg) && !('devDependencies' in pkg))

  assert.deepEqual(readdirSync('/app').sort(), ['dist', 'node_modules', 'package.json'])
  const runtimeEntries = new Set([
    'app.js', 'config', 'jobs', 'middleware', 'modules', 'prisma', 'server.js', 'types', 'utils',
  ])
  for (const name of readdirSync('/app/dist')) {
    assert.ok(runtimeEntries.has(name))
  }
  // Seed and database administration code lives alongside the runtime Prisma sources.
  assert.deepEqual(readdirSync('/app/dist/prisma').sort(), [
    'client.js', 'generated', 'generated.js', 'index.js',
  ])
  const excludedNames = new Set([
    'tests', '__tests__', 'keys', 'storage', 'node_modules', 'seeds', 'migrations',
  ])
  // Check directory entries so even a dangling link with an excluded name fails.
  function walk(prefix) {
    for (const entry of readdirSync('/app/' + prefix, { withFileTypes: true })) {
      const path = prefix + entry.name
      if (path === 'node_modules') continue
      assert.notEqual(path, 'dist/jobs/installPgBoss.js')
      assert.ok(!excludedNames.has(entry.name))
      assert.ok(!entry.name.startsWith('.'))
      assert.ok(!/\.(?:pem|key|p12|pfx)$/i.test(entry.name))
      assert.ok(!/\.(test|spec)\./.test(entry.name))
      assert.ok(!(path.startsWith('dist/') && path.endsWith('.map')))
      if (entry.isDirectory()) walk(path + '/')
    }
  }
  walk('')
  const binaries = readdirSync('/app/node_modules/.bin')
  for (const tool of ['prisma', 'tsc', 'tsx', 'vitest', 'eslint', 'prettier']) {
    assert.ok(!binaries.includes(tool))
  }
`

// Import the generated client directly. Loading the application would require
// runtime configuration, which is deliberately absent from every probe.
const dependenciesProbe = `
  import { PrismaClient } from './dist/prisma/generated.js'
  import bcrypt from 'bcrypt'
  import 'pg-boss'
  import assert from 'node:assert/strict'

  assert.equal(typeof PrismaClient, 'function')
  const hash = bcrypt.hashSync('smoke', 4)
  assert.ok(bcrypt.compareSync('smoke', hash))
  assert.equal(bcrypt.compareSync('different', hash), false)
`

function verdict(passed) {
  return passed ? 'passed' : 'failed'
}

function verify(platform, nodeArch) {
  const tag = 'nce-backend:verify-' + platform.replace('/', '-')
  const checks = {
    build: 'skipped',
    metadata: 'skipped',
    history: 'skipped',
    architecture: 'skipped',
    node24: 'skipped',
    nonRootNode: 'skipped',
    runtimeFilesAndExclusions: 'skipped',
    prismaBcryptPgBoss: 'skipped',
    missingConfiguration: 'skipped',
  }
  const target = {
    platform,
    executionMode: platform === nativePlatform ? 'native' : 'emulated',
    available: builder.platforms.includes(platform),
    status: 'blocked',
    image: null,
    actualArch: null,
    node: null,
    checks,
  }
  if (!builder.local || !host.localDaemon || !target.available) return target

  const build = run('docker', [
    'buildx',
    'build',
    '--platform',
    platform,
    '--load',
    '-t',
    tag,
    context,
  ])
  checks.build = verdict(build.exitCode === 0)
  // Never inspect or run a stale tag after an unsuccessful build.
  if (build.exitCode !== 0) {
    if (!/exec format error/i.test(build.stdout + build.stderr)) {
      target.status = 'failed'
    }
    return target
  }

  const image = imageMetadata(tag)
  target.image = image
  checks.metadata = verdict(
    image?.id &&
      image.os + '/' + image.arch === platform &&
      image.sizeBytes > 0 &&
      image.user &&
      image.cmd &&
      image.NODE_ENV,
  )
  checks.history = verdict(checkHistory(tag))

  const args = ['run', '--rm', '--network', 'none', '--platform', platform, tag]
  const runtime = run('docker', [...args, 'node', '-p', runtimeProbe], 'runtime')
  const data = parseJson(runtime.stdout)
  if (runtime.exitCode !== 0 || !data) {
    // A builder can advertise a target that the local daemon cannot execute.
    checks.architecture = 'failed'
    if (
      ![125, 126, 127].includes(runtime.exitCode) &&
      !/exec format error/i.test(runtime.stderr)
    ) {
      target.status = 'failed'
    }
    return target
  }

  target.actualArch = ['arm64', 'x64'].includes(data.arch) ? data.arch : null
  target.node = matchedString(data.node, /^v\d{1,4}\.\d{1,4}\.\d{1,4}$/)
  checks.architecture = verdict(target.actualArch === nodeArch)
  checks.node24 = verdict(target.node?.startsWith('v24.'))
  checks.nonRootNode = verdict(
    data.user === 'node' && Number.isInteger(data.uid) && data.uid > 0,
  )

  const moduleArgs = [...args, 'node', '--input-type=module', '-e']
  const files = run('docker', [...moduleArgs, filesProbe], 'files')
  checks.runtimeFilesAndExclusions = verdict(files.exitCode === 0)
  const dependencies = run('docker', [...moduleArgs, dependenciesProbe], 'dependencies')
  checks.prismaBcryptPgBoss = verdict(dependencies.exitCode === 0)

  const startup = run('docker', args)
  const messages = startup.stdout + startup.stderr
  checks.missingConfiguration = verdict(
    startup.exitCode === 1 &&
      messages.includes('Invalid environment configuration') &&
      /\bDATABASE_URL\b/.test(messages),
  )
  target.status = verdict(Object.values(checks).every((check) => check === 'passed'))
  return target
}

const targets = [verify('linux/amd64', 'x64'), verify('linux/arm64', 'arm64')]
const report = {
  revision,
  dirty,
  host,
  builder,
  targets,
  commands,
  skipped: ['Database readiness', 'Worker execution', 'Registry publishing'],
}
console.log(JSON.stringify(report, null, 2))
const metadataComplete = revision && dirty !== null && host.docker && host.buildx
if (!metadataComplete || targets.some((target) => target.status !== 'passed')) {
  process.exitCode = 1
}
