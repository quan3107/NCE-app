/**
 * Location: frontend/playwright.config.ts
 * Purpose: Configure Playwright browser checks for critical frontend workflows.
 * Why: Validates browser workflows against an environment-selected real backend.
 */

import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import path from 'node:path';

import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3010';
const frontendURL = new URL(baseURL);
if (frontendURL.protocol !== 'http:') {
  throw new Error('PLAYWRIGHT_BASE_URL must use http for the local Vite server.');
}
const frontendHost = frontendURL.hostname.replace(/^\[(.*)\]$/, '$1');
const frontendPort = frontendURL.port || '80';
const apiBaseURL =
  process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1';
// Validate grading targets before Playwright starts either server.
function checkGradeTargets(apiBase: string) {
  if (process.env.PLAYWRIGHT_CLASSROOM_GRADES !== 'true') return;
  const env = process.env;
  // npm start binds all interfaces. A local URL alone does not restrict
  // incoming connections to the temporary server.
  const addresses = Object.values(networkInterfaces()).flat();
  if (!addresses.some((item) => item?.address === '127.0.0.1') ||
      addresses.some((item) => !item?.internal)) {
    throw new Error('Grading requires a network namespace with loopback only.');
  }
  if (env.PLAYWRIGHT_R2_ENABLED === 'true' || Object.keys(env).some((key) => key.startsWith('R2_')) ||
      existsSync(path.resolve(__dirname, '../backend/.env')) || existsSync(path.resolve(__dirname, '.env'))) {
    throw new Error('Grading requires a clean CI environment without storage credentials or dotenv.');
  }
  if (!env.CI || env.NODE_ENV !== 'test' || env.PLAYWRIGHT_BACKEND_COMMAND !== 'npm start' ||
      env.PLAYWRIGHT_BACKEND_HEALTH_URL || env.DIRECT_URL || env.NCE_WORKERS_PAUSED !== 'true' ||
      (env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3010') !== 'http://127.0.0.1:3010' ||
      apiBase !== 'http://127.0.0.1:4000/api/v1') {
    throw new Error('Grading requires the isolated CI browser setup.');
  }
  for (const [name, role] of [['DATABASE_URL', 'nce_runtime'], ['JOB_DATABASE_URL', 'nce_job_runner']]) {
    const url = new URL(env[name] ?? '');
    if (url.protocol !== 'postgresql:' || url.host !== '127.0.0.1:5432' ||
        url.username !== role || url.pathname !== '/nce_test' || url.search || url.hash) {
      throw new Error('Expected the disposable grading database.');
    }
  }
}

checkGradeTargets(apiBaseURL);
const backendCommand = process.env.PLAYWRIGHT_BACKEND_COMMAND;
// Only forward an explicit allowance from the isolated browser job.
const backendEnvironment = process.env.AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS
  ? { AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS: process.env.AUTH_IP_RATE_LIMIT_MAX_ATTEMPTS }
  : undefined;
const reuseExistingServer = !process.env.CI;

const lessonSettings = lessonEnvironment();
const webServer = [
  ...(backendCommand
    ? [
        {
          command: backendCommand,
          cwd: path.resolve(__dirname, '../backend'),
          url:
            process.env.PLAYWRIGHT_BACKEND_HEALTH_URL ??
            'http://127.0.0.1:4000/health',
          env: { ...backendEnvironment, ...lessonSettings },
          reuseExistingServer,
          timeout: 120_000,
        },
      ]
    : []),
  {
    command: `npm run dev -- --host ${frontendHost} --port ${frontendPort} --strictPort`,
    cwd: __dirname,
    env: { VITE_API_BASE_URL: apiBaseURL },
    url: baseURL,
    reuseExistingServer,
    timeout: 120_000,
  },
];

// Fail before starting either server. Do not inherit a dotenv database
// or allow server reuse when this one-shot check changes learner progress.
function lessonEnvironment(): Record<string, string> {
  if (process.env.PLAYWRIGHT_CLASSROOM_LESSON !== 'true') return {};
  if (
    reuseExistingServer || backendCommand !== 'npm start' ||
    process.env.NODE_ENV !== 'test' || process.env.DIRECT_URL ||
    baseURL !== 'http://127.0.0.1:3010' || apiBaseURL !== 'http://127.0.0.1:4000/api/v1' ||
    process.env.PLAYWRIGHT_BACKEND_HEALTH_URL
  ) throw new Error('Lesson completion requires the disposable CI browser setup.');

  function database(value: string | undefined, role: string) {
    if (!value) throw new Error('Missing disposable database URL.');
    const url = new URL(value);
    if (
      url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' ||
      url.port !== '5432' || url.username !== role ||
      url.pathname !== '/nce_test' || url.search || url.hash
    ) throw new Error('Expected the disposable loopback test database.');
    return value;
  }
  return {
    DATABASE_URL: database(process.env.DATABASE_URL, 'nce_runtime'),
    JOB_DATABASE_URL: database(process.env.JOB_DATABASE_URL, 'nce_job_runner'),
    NCE_WORKERS_PAUSED: 'true',
    NODE_ENV: 'test',
  };
}

export default defineConfig({
  testDir: './e2e',
  testMatch: [
    'real-backend.spec.ts',
    'real-backend-auth-ordering.spec.ts',
    'real-backend-auth-storage-failure.spec.ts',
    'real-backend-mutations.spec.ts',
    'real-backend-generic-assignments.spec.ts',
    'real-backend-nce-educator-workflows.spec.ts',
    'real-backend-nce-protected-audio.spec.ts',
  ],
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer,
  projects: [
    {
      name: 'chromium',
      // The mutation spec changes the very same seeded administrator
      // observed across reloads. Keep this project serial even in CI.
      workers: 1,
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
