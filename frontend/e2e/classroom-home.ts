// frontend/e2e/classroom-home.ts controls the order of two real requests
// so a restore race cannot randomly prevent session and logout coverage.
import { expect, type Page } from '@playwright/test';

import { getProfileInitials } from '../src/features/profile/profileInitials';
import { checkDashboard } from './classroom-dashboard';

type HomeUser = { id: string; email: string; fullName: string; role: 'student' | 'teacher' | 'admin' };

async function checkMenu(page: Page, user: HomeUser) {
  const menu = page.getByRole('button', { name: 'Open account menu', exact: true });
  for (const name of ['Dashboard', 'Profile']) {
    await expect(menu).toHaveText(getProfileInitials(user.fullName));
    await menu.click();
    const path = '/' + user.role + '/' + name.toLowerCase();
    // Observe the first navigation so a role guard cannot hide a wrong destination.
    const firstPath = page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame())
      .then((frame) => new URL(frame.url()).pathname);
    await page.getByRole('menuitem', { name, exact: true }).click();
    expect(await firstPath).toBe(path);
    await expect(page).toHaveURL(path);
    if (name === 'Dashboard') {
      await checkDashboard(page, user);
    } else {
      await expect(page.locator('#profile-email')).toHaveValue(user.email);
      await expect(page.locator('#profile-role')).toHaveValue(user.role);
      await expect(page.locator('#profile-name')).toHaveValue(user.fullName);
    }
    await page.getByRole('button', { name: 'NCE', exact: true }).click();
    await expect(page).toHaveURL('/');
    await expect(page.locator('section:has(picture) h1')).toBeVisible();
  }
}

function gate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => { release = resolve; });
  return { ready, release };
}

export async function checkHome(
  page: Page,
  api: string,
  user: HomeUser,
  order: 'content-first' | 'refresh-first',
  visit: 'direct' | 'reload',
) {
  const refresh = api + '/auth/refresh';
  const content = api + '/cms/homepage-content';
  const sessionGate = gate();
  const contentGate = gate();
  let contentRequests = 0;
  await page.route(refresh, async (route) => {
    await sessionGate.ready;
    await route.continue();
  });
  await page.route(content, async (route) => {
    contentRequests += 1;
    await contentGate.ready;
    await route.continue();
  });
  const hero = page.locator('section:has(picture) h1');
  const menu = page.getByRole('button', { name: 'Open account menu', exact: true });
  async function restore() {
    const result = page.waitForResponse(refresh);
    sessionGate.release();
    const response = await result;
    expect(response.status()).toBe(200);
    expect((await response.json()).user).toMatchObject(user);
    await expect(menu).toBeVisible();
  }
  async function loadContent() {
    const result = page.waitForResponse(content);
    contentGate.release();
    const response = await result;
    expect(response.status()).toBe(200);
    expect(await response.finished()).toBeNull();
  }
  try {
    const [document] = await Promise.all([
      visit === 'direct' ? page.goto('/') : page.reload(),
      page.waitForRequest(refresh),
      page.waitForRequest(content),
    ]);
    expect(document?.status()).toBe(200);
    if (order === 'content-first') {
      await loadContent();
      await expect(hero).toBeVisible();
      await restore();
    } else {
      await restore();
      await loadContent();
    }
    await expect(page).toHaveURL('/');
    // Still fail the test, but collect reload evidence after a direct stall.
    await expect.soft(hero, 'AUTH-12 ' + order + ' ' + visit).toBeVisible({ timeout: 10_000 });
    expect(contentRequests).toBe(1);
  } finally {
    sessionGate.release();
    contentGate.release();
    await page.unrouteAll({ behavior: 'wait' });
  }
  await checkMenu(page, user);
}
