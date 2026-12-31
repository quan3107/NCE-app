/**
 * Location: frontend/e2e/real-backend-oauth.spec.ts
 * Purpose: Verify Google OAuth success and recovery through the local provider.
 * Why: Real browser redirects must cover PKCE/state without external credentials.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const frontendOrigin = 'http://127.0.0.1:3010';
const backendOrigin = 'http://127.0.0.1:4000';
const apiBaseURL = `${backendOrigin}/api/v1`;
const temporaryCookieNames = new Set([
  'googleOAuthState',
  'googleOAuthVerifier',
  'googleOAuthReturnTo',
  'googleLinkToken',
]);

async function expectTemporaryCookiesCleared(context: BrowserContext) {
  const cookies = await context.cookies(`${apiBaseURL}/auth/google/callback`);
  expect(cookies.filter((cookie) => temporaryCookieNames.has(cookie.name))).toEqual([]);
}

async function revokeContextSession(context: BrowserContext) {
  await context.request.post(`${apiBaseURL}/auth/logout`, { data: {} });
}

async function beginGoogleSignIn(page: Page) {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(
    new RegExp(`^${backendOrigin}/api/v1/auth/google/test-provider\\?`),
  );
  await expect(page.getByRole('heading', { name: 'Local Google OAuth fixture' })).toBeVisible();
}

async function logoutFromShell(page: Page) {
  await page
    .locator('header button')
    .filter({ has: page.locator('[data-slot="avatar"]') })
    .click();
  await page.getByRole('menuitem', { name: 'Logout' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

// This synthetic provider regression is separate from real Google acceptance.
// Seeded password-only accounts now require the same explicit linking consent.
async function finishProviderLogin(page: Page, role: string, landing: string) {
  await page.getByRole('link', { name: `Continue as ${role}` }).click();
  await page.waitForURL((url) =>
    url.pathname === landing || url.searchParams.get('googleAuth') === 'link_required',
  );
  if (new URL(page.url()).searchParams.get('googleAuth') === 'link_required') {
    const password = process.env.PLAYWRIGHT_TEST_PASSWORD ?? '';
    expect(password, 'PLAYWRIGHT_TEST_PASSWORD is required for linking.').not.toBe('');
    await page.getByLabel('Existing account password').fill(password);
    await page.getByRole('button', { name: 'Link accounts', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Google account linked' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Continue with Google' }).click();
    await page.getByRole('link', { name: `Continue as ${role}` }).click();
  }
  await expect(page).toHaveURL(new RegExp(`${landing}$`));
}

async function checkDashboard(page: Page, role: 'Student' | 'Teacher' | 'Admin') {
  const marker = { Student: 'Overall Progress', Teacher: 'Recent Submissions', Admin: 'Notification deliveries' };
  await expect(page.getByRole('heading', {
    name: role === 'Admin' ? 'Admin Dashboard' : 'Dashboard', exact: true,
  })).toBeVisible();
  await expect(page.getByText(marker[role], { exact: true }).first()).toBeVisible();
  if (role === 'Admin') {
    await expect(page.getByRole('button', { name: 'Refresh', exact: true }).first()).toBeEnabled();
    await expect(page.getByText('Unable to load dashboard data.')).toHaveCount(0);
  }
}

for (const account of [
  { role: 'Student', landing: '/student/dashboard', email: 'amelia.chan@ielts.local' },
  { role: 'Teacher', landing: '/teacher/dashboard', email: 'sarah.tutor@ielts.local' },
  { role: 'Admin', landing: '/admin/dashboard', email: 'rosa.admin@ielts.local' },
] as const) {
  test(`local OAuth creates one ${account.role.toLowerCase()} session`, async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    const remoteProviderRequests: string[] = [];
    let callbackUrl = '';
    page.on('request', (request) => {
      const url = request.url();
      if (/accounts\.google\.com|oauth2\.googleapis\.com|www\.googleapis\.com\/oauth2/.test(url)) {
        remoteProviderRequests.push(url);
      }
      const candidate = new URL(url);
      if (
        candidate.pathname === '/api/v1/auth/google/callback' &&
        candidate.searchParams.has('code')
      ) {
        callbackUrl = url;
      }
    });

    try {
      await beginGoogleSignIn(page);
      const profile = page.waitForResponse(`${apiBaseURL}/me`);
      await finishProviderLogin(page, account.role, account.landing);
      const response = await profile;
      expect(response.status()).toBe(200);
      const { profile: identity } = await response.json();
      expect(identity).toMatchObject({
        id: expect.any(String),
        fullName: expect.any(String),
        email: account.email,
        role: account.role.toLowerCase(),
      });
      const header = page.locator('header button:has([data-slot="avatar"]) > div');
      const checkIdentity = async () => {
        await checkDashboard(page, account.role);
        await expect(header.getByText(identity.fullName, { exact: true })).toBeVisible();
        await expect(header.getByText(identity.role, { exact: true })).toBeVisible();
      };
      await checkIdentity();
      const rotation = page.waitForResponse(`${apiBaseURL}/auth/refresh`);
      await page.reload();
      const refreshed = await rotation;
      expect(refreshed.status()).toBe(200);
      expect((await refreshed.json()).user).toMatchObject({
        id: identity.id,
        fullName: identity.fullName,
        role: identity.role,
        email: identity.email,
      });
      await expect(page).toHaveURL(new RegExp(`${account.landing}$`));
      await checkIdentity();
      expect(remoteProviderRequests).toEqual([]);
      expect(callbackUrl).toContain('state=');
      await expectTemporaryCookiesCleared(context);

      const refreshCookies = (
        await context.cookies(`${apiBaseURL}/auth/refresh`)
      ).filter((cookie) => cookie.name === 'refreshToken');
      expect(refreshCookies).toHaveLength(1);
      const replay = await context.request.get(callbackUrl, { maxRedirects: 0 });
      expect(replay.status()).toBe(400);
      await logoutFromShell(page);
    } finally {
      await revokeContextSession(context);
      await context.close();
    }
  });
}

test('cancellation and token failure clear artifacts and remain retryable', async ({
  browser,
}) => {
  for (const failureLink of ['Cancel sign-in', 'Simulate token failure']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await beginGoogleSignIn(page);
      await page.getByRole('link', { name: failureLink }).click();
      await expect(
        page.getByRole('heading', { name: 'Google sign-in could not complete' }),
      ).toBeVisible();
      await expectTemporaryCookiesCleared(context);
      expect(
        (await context.cookies(`${apiBaseURL}/auth/refresh`)).some(
          (cookie) => cookie.name === 'refreshToken',
        ),
      ).toBe(false);

      await page.getByRole('button', { name: 'Return to login' }).click();
      await page.getByRole('button', { name: 'Continue with Google' }).click();
      await finishProviderLogin(page, 'Student', '/student/dashboard');
      await logoutFromShell(page);
    } finally {
      await revokeContextSession(context);
      await context.close();
    }
  }
});

test('missing or mismatched callback state fails without a session', async ({ browser }) => {
  for (const state of [null, 'mismatched-state-value']) {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      await beginGoogleSignIn(page);
      const callback = new URL(`${apiBaseURL}/auth/google/callback`);
      callback.searchParams.set('code', 'nce_test_invalid_code');
      if (state) callback.searchParams.set('state', state);
      await page.goto(callback.toString());

      await expect(
        page.getByRole('heading', { name: 'Google sign-in could not complete' }),
      ).toBeVisible();
      await expectTemporaryCookiesCleared(context);
      expect(
        (await context.cookies(`${apiBaseURL}/auth/refresh`)).some(
          (cookie) => cookie.name === 'refreshToken',
        ),
      ).toBe(false);
    } finally {
      await revokeContextSession(context);
      await context.close();
    }
  }
});

test('unsafe return URLs are rejected before temporary cookies are stored', async ({
  browser,
}) => {
  const context = await browser.newContext();
  try {
    const response = await context.request.get(`${apiBaseURL}/auth/google`, {
      headers: { origin: frontendOrigin },
      params: { returnTo: 'https://attacker.example/capture' },
    });
    expect(response.status()).toBe(400);
    await expectTemporaryCookiesCleared(context);
  } finally {
    await revokeContextSession(context);
    await context.close();
  }
});

test('back navigation releases the OAuth reservation and allows retry', async ({
  page,
}) => {
  await beginGoogleSignIn(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();

  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await finishProviderLogin(page, 'Student', '/student/dashboard');
  await logoutFromShell(page);
});
