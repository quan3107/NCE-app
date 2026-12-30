/**
 * frontend/e2e/pages.spec.ts checks the production SPA on synthetic sibling
 * origins. The local fallback models Pages routing without publishing files.
 */
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { expect, test } from '@playwright/test';
import { courseId, installClassroomApi, student } from './classroom-workflow.fixture';

const app = 'https://app.example.test';
const api = 'https://api.example.test/api/v1';

function buildSite(directory: string) {
  const marker = randomUUID();
  execFileSync(process.execPath, [
    resolve('node_modules/vite/bin/vite.js'), 'build', '--outDir', directory,
  ], {
    env: {
      PATH: process.env.PATH,
      NCE_APPROVED_API_BASE_URL: api,
      VITE_API_BASE_URL: api,
      BREVO_API_KEY: marker,
    },
    timeout: 30000,
  });

  const files = new Map<string, string>();
  for (const name of readdirSync(directory, { recursive: true, encoding: 'utf8' })) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) continue;
    expect(readFileSync(path).includes(marker), 'Private marker in bundle').toBe(false);
    files.set('/' + name.split(sep).join('/'), path);
  }
  expect(files.has('/404.html')).toBe(false);
  expect(files.has('/index.html')).toBe(true);
  return files;
}

test('bundled login and student assignment survive uncached navigation', async ({ page }, info) => {
  const files = buildSite(info.outputPath('site'));
  const classroom = await installClassroomApi(page);
  const id = 'assignment-pages';
  const title = 'Rehearsal writing task';
  classroom.activeUser = student;
  classroom.assignments.push({
    id, title, courseId, description: null, type: 'writing', dueAt: null,
    latePolicy: null, publishedAt: '2026-01-01T00:00:00Z', assignmentConfig: null,
  });

  let signedIn = false;
  let refreshes = 0;
  const unexpected: string[] = [];
  // This route runs first. Only the exact API can reach the classroom fixture.
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.href.startsWith(api + '/')) {
      if (url.href === api + '/auth/refresh' && request.method() === 'POST') {
        if (!signedIn) return route.fulfill({ status: 401, json: {} });
        refreshes++;
      }
      return route.fallback();
    }
    if (url.origin === app) {
      const file = files.get(url.pathname) ??
        (request.isNavigationRequest() ? files.get('/index.html') : undefined);
      if (file) return route.fulfill({ path: file });
    }
    // Do not fetch external typography or let other requests escape.
    if (url.origin === 'https://fonts.googleapis.com' && request.resourceType() === 'stylesheet') {
      return route.fulfill({ contentType: 'text/css', body: '' });
    }
    unexpected.push(url.origin);
    return route.abort();
  });

  await page.goto(app + '/login');
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();

  signedIn = true;
  const detail = app + '/student/assignments/' + id;
  // Playwright routing disables HTTP caching. Each load must bootstrap
  // authentication and fetch the protected assignment from scratch.
  for (const navigate of [() => page.goto(detail), () => page.reload()]) {
    const before = refreshes;
    const response = await navigate();
    expect(response?.status()).toBe(200);
    await expect(page.getByText(title, { exact: true }).first()).toBeVisible();
    await expect(page).toHaveURL(detail);
    expect(refreshes).toBeGreaterThan(before);
  }
  expect(unexpected).toEqual([]);
});
