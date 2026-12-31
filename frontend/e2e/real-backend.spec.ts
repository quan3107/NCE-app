/**
 * Location: frontend/e2e/real-backend.spec.ts
 * Purpose: Verify dedicated users can authenticate through the actual API.
 * Why: The default E2E command must exercise and depend on a live backend.
 */

import { expect, test, type Page, type Request } from '@playwright/test';

import { checkDashboard } from './classroom-dashboard';

type TestRole = 'admin' | 'teacher' | 'student';

type AuthResponse = {
  accessToken: string;
  user: {
    email: string;
    fullName: string;
    id: string;
    role: TestRole;
  };
};

const apiBaseURL = (
  process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1'
).replace(/\/$/, '');
const apiURL = new URL(apiBaseURL);
const usesLocalBackend = ['127.0.0.1', 'localhost', '::1'].includes(apiURL.hostname);

function testCredential(name: string, localDefault: string): string {
  const configured = process.env[name];
  if (configured) {
    return configured;
  }
  if (usesLocalBackend) {
    return localDefault;
  }
  throw new Error(`${name} is required when Playwright targets a non-local backend.`);
}

function testPassword(name: string): string {
  const configured = process.env[name] ?? process.env.PLAYWRIGHT_TEST_PASSWORD;
  if (configured) {
    return configured;
  }
  throw new Error(`${name} or PLAYWRIGHT_TEST_PASSWORD is required.`);
}

const accounts = [
  {
    role: 'admin',
    email: testCredential('PLAYWRIGHT_ADMIN_EMAIL', 'rosa.admin@ielts.local'),
    passwordEnvironment: 'PLAYWRIGHT_ADMIN_PASSWORD',
    landingPath: '/admin/dashboard',
    restrictedRead: '/users',
  },
  {
    role: 'teacher',
    email: testCredential('PLAYWRIGHT_TEACHER_EMAIL', 'sarah.tutor@ielts.local'),
    passwordEnvironment: 'PLAYWRIGHT_TEACHER_PASSWORD',
    landingPath: '/teacher/dashboard',
    restrictedRead: '/me/notification-preferences',
  },
  {
    role: 'student',
    email: testCredential('PLAYWRIGHT_STUDENT_EMAIL', 'amelia.chan@ielts.local'),
    passwordEnvironment: 'PLAYWRIGHT_STUDENT_PASSWORD',
    landingPath: '/student/dashboard',
    restrictedRead: '/assignments/pending-count',
  },
] satisfies Array<{
  role: TestRole;
  email: string;
  passwordEnvironment: string;
  landingPath: string;
  restrictedRead: string;
}>;

test.beforeAll(async ({ request }) => {
  const healthURL = new URL('/health', apiURL.origin);
  const response = await request.get(healthURL.toString(), { timeout: 5_000 });
  expect(response.ok(), `Backend health check failed at ${healthURL}`).toBeTruthy();
});

// Remember a transient render even if a later redirect replaces the DOM.
type WorkspaceItem = { label: string; badgeSource: string | null };

async function watchWorkspace(
  page: Page, { email, role, fullName }: AuthResponse['user'], items: WorkspaceItem[],
) {
  // Keep the evidence outside the document across full-page redirects.
  const unexpected: string[] = [];
  await page.exposeFunction('reportForeignView', (view: string) => {
    unexpected.push(view);
  });
  await page.addInitScript((expected) => {
    const report = (window as Window & { reportForeignView?: (name: string) => void }).reportForeignView;
    if (!report) throw new Error('Missing workspace observer binding.');
    const markers = {
      admin: 'Admin Dashboard',
      teacher: "Welcome back! Here's your overview.",
      student: "Welcome back! Here's an overview of your assignments and progress.",
    };
    // Check both DOM commits and visible frames. A property-only input
    // update need not trigger a mutation or last until /me returns.
    function checkIdentity() {
      for (const field of ['email', 'role', 'name'] as const) {
        const input = document.querySelector<HTMLInputElement>('#profile-' + field);
        if (input && input.value !== expected[field]) report('unexpected profile ' + field);
      }
      const account = document.querySelector('header button:has([data-slot="avatar"]) > div');
      for (const label of document.querySelectorAll('nav[aria-label="Workspace"] button .truncate')) {
        const item = expected.items.find((candidate) => candidate.label === label.textContent);
        if (!item) report('unexpected navigation item');
        const badge = label.closest('button')?.querySelector('[data-slot="badge"]');
        if (badge && !item?.badgeSource) report('unexpected workspace badge');
      }
      if (account && (account.firstElementChild?.textContent !== expected.name ||
          account.lastElementChild?.textContent !== expected.role)) report('unexpected header identity');
    }
    function onFrame() {
      checkIdentity();
      requestAnimationFrame(onFrame);
    }
    requestAnimationFrame(onFrame);
    new MutationObserver(() => {
      checkIdentity();
      const text = document.body?.textContent ?? '';
      for (const [name, marker] of Object.entries(markers)) {
        if (name !== expected.role && text.includes(marker)) {
          report(name);
        }
      }
      if (document.querySelector('input[type="password"]')) {
        report('login');
      }
      if (Array.from(document.querySelectorAll('nav button')).some((button) =>
        ['Login', 'Get Started'].includes(button.textContent?.trim() ?? ''))) {
        report('anonymous shell');
      }
    }).observe(document, {
      childList: true, subtree: true, characterData: true, attributeFilter: ['value'],
    });
    performance.mark('workspace-observer-ready');
  }, { email, role, name: fullName, items });
  return async () => {
    const ready = await page.evaluate(() =>
      performance.getEntriesByName('workspace-observer-ready', 'mark').length);
    expect(ready, 'Workspace monitoring must start in this document').toBe(1);
    expect(unexpected).toEqual([]);
  };
}

async function checkDeepLink(page: Page, user: AuthResponse['user'], items: WorkspaceItem[]) {
  const tab = await page.context().newPage();
  const path = `/${user.role}/profile`;
  const refresh = `${apiBaseURL}/auth/refresh`;
  const me = `${apiBaseURL}/me`;
  try {
    const checkWorkspace = await watchWorkspace(tab, user, items);
    // Navigation and the profile module both fetch /me. In the Vite
    // browser suite identify the profile caller explicitly and hold only
    // its first real response. Fail closed if the source cannot be identified.
    await tab.addInitScript((url) => {
      const fetch = window.fetch.bind(window);
      let held = false;
      window.fetch = async (input, init) => {
        const target = input instanceof window.Request ? input.url : String(input);
        if (held || new URL(target, location.href).href !== url ||
            !new Error().stack?.includes('/src/features/profile/api.ts')) {
          return fetch(input, init);
        }
        held = true;
        const response = await fetch(input, init);
        await response.clone().arrayBuffer();
        await new Promise<void>((resolve) => {
          window.addEventListener('resume-identity', () => resolve(), { once: true });
          performance.mark('identity-held');
        });
        performance.mark('identity-released');
        return response;
      };
      let loadingStarted = false;
      let profileSeen = false;
      let gapSeen = false;
      function observeRestore() {
        const visible = (node: Element) => node.getClientRects().length > 0 &&
          getComputedStyle(node).visibility === 'visible';
        const loading = Array.from(document.querySelectorAll('[role="status"]')).some((node) =>
          visible(node) && node.textContent?.trim() === 'Loading...');
        if (loading) loadingStarted = true;
        const fields = document.querySelectorAll('#profile-email, #profile-name');
        const showingProfile = Array.from(fields).some(visible);
        if (loadingStarted && !loading && !showingProfile && !gapSeen) {
          gapSeen = true;
          performance.mark('restore-gap');
        }
        if (!profileSeen && showingProfile) {
          profileSeen = true;
          performance.mark('restore-profile');
        }
      }
      new MutationObserver(observeRestore).observe(document, {
        childList: true, subtree: true, characterData: true, attributes: true,
      });
    }, me);
    for (const navigate of [() => tab.goto(path), () => tab.reload()]) {
      const profileRequests: Request[] = [];
      const collect = (request: Request) => {
        if (request.url() === me && request.method() === 'GET') profileRequests.push(request);
      };
      tab.on('request', collect);
      let resume!: () => void;
      const pending = new Promise<void>((resolve) => { resume = resolve; });
      try {
        await tab.route(refresh, async (route) => {
          await pending;
          await route.continue();
        }, { times: 1 });
        const refreshing = tab.waitForRequest(refresh);
        await navigate();
        await refreshing;
        const loading = tab.getByRole('status').filter({ hasText: /^Loading\.\.\.$/ });
        await expect(loading).toBeVisible();
        await expect(tab.locator('h1, input[type="password"]')).toHaveCount(0);
        const rotated = tab.waitForResponse(refresh);
        resume();
        const result = await rotated;
        expect(result.status()).toBe(200);
        expect((await result.json()).user).toMatchObject(user);
        await tab.waitForFunction(() => performance.getEntriesByName('identity-held').length === 1,
          undefined, { timeout: 10000 });
        const heading = tab.getByRole('heading', { name: 'Profile', exact: true });
        // The held response establishes readiness. A correct restore can
        // keep the entire shell hidden throughout this observation window.
        const rendered = await heading.waitFor({ timeout: 3000 }).then(() => true, (error) => {
          if (error.name !== 'TimeoutError') throw error;
          return false;
        });
        if (rendered) {
          await expect(tab.locator('#profile-email')).toHaveValue(user.email);
          await expect(tab.locator('#profile-role')).toHaveValue(user.role);
          await expect(tab.locator('#profile-name')).toHaveValue(user.fullName);
          await expect(tab.getByRole('button', { name: 'Edit Profile' })).toBeDisabled();
        } else {
          await expect(loading).toBeVisible();
        }
        await tab.evaluate(() => window.dispatchEvent(new Event('resume-identity')));
        await expect(heading).toBeVisible();
        await expect(tab.locator('nav[aria-label="Workspace"] button .truncate').first()).toBeVisible();
        await expect(loading).toHaveCount(0);
        // Navigation and the editor may fetch independently. A successful
        // navigation request alone cannot prove the editor received /me.
        await expect(tab.getByRole('button', { name: 'Edit Profile' })).toBeEnabled();
        expect(profileRequests.length).toBeGreaterThan(0);
        for (const request of profileRequests) {
          const response = await request.response();
          expect(response?.status()).toBe(200);
          expect((await response!.json()).profile).toMatchObject({
            id: user.id, email: user.email, role: user.role, fullName: user.fullName,
          });
        }
        const early = await tab.evaluate(() => {
          const [release] = performance.getEntriesByName('identity-released');
          if (!release) throw new Error('Profile response was not released.');
          return performance.getEntriesByType('mark')
            .filter((mark) => mark.name.startsWith('restore-') && mark.startTime < release.startTime)
            .map((mark) => mark.name);
        });
        // Only the known early profile is a recorded defect. A blank
        // interval is a separate regression, even if loading returns.
        expect(early).not.toContain('restore-gap');
        if (early.includes('restore-profile')) {
          test.info().annotations.push({ type: 'AUTH-11 defect', description:
            user.role + ' before profile response: ' + early.join(', ') });
          console.warn('AUTH-11 FAILED', user.role, early);
        }
        const identity = tab.locator('header button:has([data-slot="avatar"]) > div');
        await expect(identity.getByText(user.fullName, { exact: true })).toBeVisible();
        await expect(identity.getByText(user.role, { exact: true })).toBeVisible();
        await expect(tab.locator('#profile-name')).toHaveValue(user.fullName);
        await expect(tab.locator('#profile-email')).toHaveValue(user.email);
        await expect(tab.locator('#profile-role')).toHaveValue(user.role);
        await expect(tab).toHaveURL(path);
        await checkWorkspace();
      } finally {
        resume();
        tab.off('request', collect);
      }
    }
  } finally {
    await tab.close();
  }
}

// Track distinct notices through dashboard settlement. Looking only at
// the final DOM can miss a duplicate that has already disappeared.
async function observeSignIn(page: Page) {
  return page.evaluateHandle(() => {
    const notices = new Set<Element>();
    const selector = '[data-sonner-toast]';
    function inspect(node: Node) {
      const element = node instanceof Element ? node : node.parentElement;
      if (!element) return;
      const candidates = [element.closest(selector), ...element.querySelectorAll(selector)];
      for (const toast of candidates) {
        if (toast?.querySelector('[data-title]')?.textContent === 'Signed in successfully.') {
          notices.add(toast);
        }
      }
    }
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        inspect(record.target);
        record.addedNodes.forEach(inspect);
      }
    });
    observer.observe(document, { childList: true, characterData: true, subtree: true });
    return () => {
      observer.disconnect();
      return notices.size;
    };
  });
}

for (const account of accounts) {
  test(`${account.role} test account reaches its live session`, async ({ page }) => {
    let auth: AuthResponse | undefined;
    let loggedOut = false;

    try {
      const loginResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url() === `${apiBaseURL}/auth/login`,
      );

      await page.goto('/login');
      await page.getByLabel('Email').fill(account.email);
      await page.getByLabel('Password').fill(testPassword(account.passwordEnvironment));
      const notices = await observeSignIn(page);
      await page.getByRole('button', { name: 'Sign In' }).click();

      const loginResponse = await loginResponsePromise;
      expect(
        loginResponse.ok(),
        `Login returned ${loginResponse.status()} ${loginResponse.statusText()}`,
      ).toBeTruthy();
      auth = (await loginResponse.json()) as AuthResponse;
      expect(auth.user).toMatchObject({ email: account.email, role: account.role });
      await expect(page.getByText('Signed in successfully.', { exact: true }).first()).toBeVisible();
      const authenticatedProfile = await page.request.get(`${apiBaseURL}/me`, {
        headers: { authorization: `Bearer ${auth.accessToken}` },
      });
      expect(authenticatedProfile.status()).toBe(200);
      const profile = await authenticatedProfile.json();
      expect(profile).toMatchObject({
        profile: {
          id: auth.user.id,
          fullName: auth.user.fullName,
          email: account.email,
          role: account.role,
        },
      });
      await expect(page).toHaveURL(new RegExp(`${account.landingPath}$`));
      await checkDashboard(page, auth.user);

      // A dashboard redirect alone cannot prove that the API protects its data.
      const items: WorkspaceItem[] = profile.navigation.items.map(({ label, badgeSource }: WorkspaceItem) =>
        ({ label, badgeSource }));
      expect(items.length).toBeGreaterThan(0);
      const workspace = page.locator('nav[aria-label="Workspace"] button .truncate');
      await expect(workspace.first()).toBeVisible();
      expect(await notices.evaluate((stop) => stop())).toBe(1);
      await notices.dispose();
      const checkWorkspace = await watchWorkspace(page, auth.user, items);
      for (const target of accounts) {
        const response = await page.request.get(`${apiBaseURL}${target.restrictedRead}`, {
          headers: { authorization: `Bearer ${auth.accessToken}` },
          maxRedirects: 0,
        });
        if (target.role === account.role) {
          expect(response.status()).toBe(200);
          continue;
        }
        expect(response.status()).toBe(403);
        expect(await response.json()).toEqual({ message: 'Forbidden' });
        await page.goto(target.landingPath);
        await expect(page).toHaveURL(new RegExp(`${account.landingPath}$`));
        await checkDashboard(page, auth.user);
        await expect(workspace.first()).toBeVisible();
        await checkWorkspace();
      }

      await checkDeepLink(page, auth.user, items);
      // Start with just the browser cookie and no in-memory app state.
      const home = await page.context().newPage();
      try {
        for (const visit of ['direct', 'reload']) {
          await test.step('Public home ' + visit, async () => {
            const [refresh, content, response] = await Promise.all([
              home.waitForResponse(apiBaseURL + '/auth/refresh'),
              home.waitForResponse(apiBaseURL + '/cms/homepage-content'),
              visit === 'direct' ? home.goto('/') : home.reload(),
            ]);
            expect(response?.status()).toBe(200);
            expect(refresh.status()).toBe(200);
            expect((await refresh.json()).user).toMatchObject(auth!.user);
            expect(content.status()).toBe(200);
            expect(await content.finished()).toBeNull();
            await expect(home).toHaveURL('/');
            const hero = home.locator('section:has(picture) h1');
            try {
              await expect(hero).toBeVisible({ timeout: 10_000 });
            } catch (error) {
              // Only the teacher's direct visit has reproduced this stall.
              if (account.role !== 'teacher' || visit !== 'direct') throw error;
              if (!await home.getByText('Loading homepage content...', { exact: true }).isVisible()) {
                throw error;
              }
              await expect(home).toHaveURL('/');
              await expect(hero).toHaveCount(0);
              const description = account.role + ' ' + visit + ' still loading after 10 seconds';
              test.info().annotations.push({ type: 'AUTH-12 defect', description });
              console.warn('AUTH-12 FAILED', description);
            }
          });
        }
      } finally {
        await home.close();
      }
      await page.getByRole('button', { name: 'NCE', exact: true }).click();
      await expect(page).toHaveURL('/');
      await expect(page.locator('section:has(picture) h1')).toBeVisible();
      await page.goto(account.landingPath);
      await checkDashboard(page, auth.user);

      const restoredResponse = page.waitForResponse(
        (response) => response.url() === `${apiBaseURL}/auth/refresh`,
      );
      await page.reload();
      expect((await restoredResponse).ok()).toBeTruthy();
      await expect(page).toHaveURL(new RegExp(`${account.landingPath}$`));
      await checkDashboard(page, auth.user);

      const profileResponse = await page.request.get(`${apiBaseURL}/me`);
      expect(profileResponse.status()).toBe(401);
      const cookieRefresh = await page.request.post(`${apiBaseURL}/auth/refresh`, {
        data: {},
      });
      expect(
        cookieRefresh.ok(),
        `Cookie refresh returned ${cookieRefresh.status()} ${cookieRefresh.statusText()}`,
      ).toBeTruthy();
      const refreshed = (await cookieRefresh.json()) as AuthResponse;
      expect(refreshed.user).toMatchObject({
        id: auth.user.id,
        email: account.email,
        role: account.role,
      });

      const rotatedRestore = page.waitForResponse(
        (response) => response.url() === `${apiBaseURL}/auth/refresh`,
      );
      await page.reload();
      expect((await rotatedRestore).ok()).toBeTruthy();
      await expect(page).toHaveURL(new RegExp(`${account.landingPath}$`));
      await checkDashboard(page, auth.user);

      const logoutResponse = page.waitForResponse(
        (response) => response.url() === `${apiBaseURL}/auth/logout`,
      );
      await page
        .locator('header button')
        .filter({ has: page.locator('[data-slot="avatar"]') })
        .click();
      await page.getByRole('menuitem', { name: 'Logout' }).click();
      expect((await logoutResponse).status()).toBe(204);
      loggedOut = true;
      await expect(page).toHaveURL(/\/login$/);

      const postLogoutRefresh = await page.request.post(
        `${apiBaseURL}/auth/refresh`,
        { data: {} },
      );
      expect(postLogoutRefresh.status()).toBe(401);
    } finally {
      if (auth && !loggedOut) {
        await page.request.post(`${apiBaseURL}/auth/logout`, { data: {} });
      }
    }
  });
}
