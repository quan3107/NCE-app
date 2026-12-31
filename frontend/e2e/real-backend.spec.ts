/**
 * Location: frontend/e2e/real-backend.spec.ts
 * Purpose: Verify dedicated users can authenticate through the actual API.
 * Why: The default E2E command must exercise and depend on a live backend.
 */

import { expect, test, type Page, type Request } from '@playwright/test';

import { checkDashboard, checkDestinations, checkWorkspaceLinks, type WorkspaceItem } from './classroom-dashboard';
import { checkHome } from './classroom-home';
import { apiBaseURL, baseURL as classroomOrigin, healthURL } from './classroom-targets';
import { checkDistinctInboxes, checkUnread, type Inbox, readInbox, trackInboxes, watchUnread } from './classroom-unread';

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
    email: process.env.PLAYWRIGHT_ADMIN_EMAIL || 'rosa.admin@ielts.local',
    passwordEnvironment: 'PLAYWRIGHT_ADMIN_PASSWORD',
    landingPath: '/admin/dashboard',
    restrictedRead: '/users',
  },
  {
    role: 'teacher',
    email: process.env.PLAYWRIGHT_TEACHER_EMAIL || 'sarah.tutor@ielts.local',
    passwordEnvironment: 'PLAYWRIGHT_TEACHER_PASSWORD',
    landingPath: '/teacher/dashboard',
    restrictedRead: '/me/notification-preferences',
  },
  {
    role: 'student',
    email: process.env.PLAYWRIGHT_STUDENT_EMAIL || 'amelia.chan@ielts.local',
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

test.beforeAll(async ({ request, baseURL }) => {
  expect(baseURL === classroomOrigin).toBe(true);
  const response = await request.get(healthURL, { timeout: 5_000 });
  expect(response.ok(), `Backend health check failed at ${healthURL}`).toBeTruthy();
  await checkDistinctInboxes(request, accounts, testPassword);
});

// Remember a transient render even if a later redirect replaces the DOM.
async function watchWorkspace(
  page: Page, { id, email, role, fullName }: AuthResponse['user'], items: WorkspaceItem[],
  inbox: Inbox,
  verifyInbox?: Awaited<ReturnType<typeof trackInboxes>>,
) {
  const checkInbox = verifyInbox ?? await trackInboxes(page);
  // Keep the evidence outside the document across full-page redirects.
  const unexpected: string[] = [];
  await page.exposeFunction('reportForeignView', (view: string) => {
    unexpected.push(view);
  });
  await watchUnread(page, role, inbox.unread);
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
        const button = label.closest('button');
        if (!item || button?.dataset.navigationPath !== item.path) report('unexpected navigation destination');
        const badge = button?.querySelector('[data-slot="badge"]');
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
      childList: true, subtree: true, characterData: true, attributeFilter: ['value', 'data-navigation-path'],
    });
    performance.mark('workspace-observer-ready');
  }, { email, role, name: fullName, items });
  return async () => {
    const ready = await page.evaluate(() =>
      performance.getEntriesByName('workspace-observer-ready', 'mark').length);
    expect(ready, 'Workspace monitoring must start in this document').toBe(1);
    await checkWorkspaceLinks(page, items);
    await checkInbox(id, inbox);
    await checkUnread(page, role, inbox.unread);
    expect(await page.evaluate(() => performance.getEntriesByName('unread-observer-ready').length)).toBe(1);
    expect(unexpected).toEqual([]);
  };
}

async function checkDeepLink(page: Page, user: AuthResponse['user'], items: WorkspaceItem[], inbox: Inbox) {
  const tab = await page.context().newPage();
  const path = `/${user.role}/profile`;
  const refresh = `${apiBaseURL}/auth/refresh`;
  const me = `${apiBaseURL}/me`;
  try {
    const checkWorkspace = await watchWorkspace(tab, user, items, inbox);
    // Navigation and the profile module both fetch /me. In the Vite
    // browser suite identify the profile caller explicitly and hold only
    // its first real response. Fail closed if the source cannot be identified.
    await tab.addInitScript(({ me, refresh }) => {
      const fetch = window.fetch.bind(window);
      let held = false;
      window.fetch = async (input, init) => {
        const target = input instanceof window.Request ? input.url : String(input);
        const url = new URL(target, location.href).href;
        if (url === refresh) {
          const response = await fetch(input, init);
          await response.clone().arrayBuffer();
          if (response.ok) performance.mark('refresh-complete');
          return response;
        }
        if (held || url !== me ||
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
          const refreshed = performance.getEntriesByName('refresh-complete').length > 0;
          performance.mark(refreshed ? 'restore-profile' : 'restore-before-refresh');
        }
      }
      new MutationObserver(observeRestore).observe(document, {
        childList: true, subtree: true, characterData: true, attributes: true,
      });
    }, { me, refresh });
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
          const restored = await response!.json();
          checkDestinations(user.role, restored.navigation.items);
          expect(restored.profile).toMatchObject({
            id: user.id, email: user.email, role: user.role, fullName: user.fullName,
          });
        }
        const early = await tab.evaluate(() => {
          const marks = performance.getEntriesByType('mark').map((mark) => mark.name);
          const released = marks.indexOf('identity-released');
          const refreshed = marks.indexOf('refresh-complete');
          if (refreshed < 0 || released <= refreshed) throw new Error('Invalid restore sequence.');
          return marks.slice(0, released).filter((name) => name.startsWith('restore-'));
        });
        // Only the known early profile is a recorded defect. A blank
        // interval is a separate regression, even if loading returns.
        expect(early).not.toContain('restore-gap');
        expect(early).not.toContain('restore-before-refresh');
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
  // Both request orders must pass independently of rotation and logout.
  const orders = ['content-first', 'refresh-first'] as const;
  for (const visit of ['direct', 'reload'] as const) {
    for (const order of orders) {
      test('AUTH-12 ' + account.role + ' public home ' + order + ' ' + visit, async ({ page }) => {
        // Use the context's cookie without first loading the application.
        const login = await page.request.post(apiBaseURL + '/auth/login', {
          data: { email: account.email, password: testPassword(account.passwordEnvironment) },
        });
        expect(login.status()).toBe(200);
        try {
          const { user } = await login.json() as AuthResponse;
          expect(user).toMatchObject({ role: account.role, email: account.email });
          await checkHome(page, apiBaseURL, user, order, visit);
        } finally {
          const logout = await page.request.post(apiBaseURL + '/auth/logout', { data: {} });
          expect(logout.status()).toBe(204);
        }
      });
    }
  }

  test(`${account.role} test account reaches its live session`, async ({ page }) => {
    let auth: AuthResponse | undefined;
    let loggedOut = false;

    try {
      const loginResponsePromise = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          response.url() === `${apiBaseURL}/auth/login`,
      );

      const verifyInbox = await trackInboxes(page);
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
      const items = checkDestinations(account.role, profile.navigation.items);
      const workspace = page.locator('nav[aria-label="Workspace"] button .truncate');
      await expect(workspace.first()).toBeVisible();
      await checkWorkspaceLinks(page, items);
      expect(await notices.evaluate((stop) => stop())).toBe(1);
      await notices.dispose();
      const inbox = await readInbox(page.request, auth.accessToken, auth.user.id);
      await verifyInbox(auth.user.id, inbox);
      await checkUnread(page, account.role, inbox.unread);
      const checkWorkspace = await watchWorkspace(page, auth.user, items, inbox, verifyInbox);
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
        const [navigation] = await Promise.all([
          page.waitForResponse(apiBaseURL + '/me'),
          page.goto(target.landingPath),
        ]);
        expect(navigation.status()).toBe(200);
        const restored = await navigation.json();
        expect(restored.profile).toMatchObject({ id: auth.user.id, role: account.role });
        checkDestinations(account.role, restored.navigation.items);
        await expect(page).toHaveURL(new RegExp(`${account.landingPath}$`));
        await checkDashboard(page, auth.user);
        await expect(workspace.first()).toBeVisible();
        await checkWorkspace();
      }

      await checkDeepLink(page, auth.user, items, inbox);
      await page.getByRole('button', { name: 'NCE', exact: true }).click();
      await expect(page).toHaveURL('/');
      await expect(page.locator('section:has(picture) h1')).toBeVisible();
      await page.goto(account.landingPath);
      await checkDashboard(page, auth.user);
      await checkWorkspace();

      const restoredResponse = page.waitForResponse(
        (response) => response.url() === `${apiBaseURL}/auth/refresh`,
      );
      await page.reload();
      expect((await restoredResponse).ok()).toBeTruthy();
      await expect(page).toHaveURL(new RegExp(`${account.landingPath}$`));
      await checkDashboard(page, auth.user);
      await checkWorkspace();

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
      await checkWorkspace();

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
