// frontend/e2e/classroom-unread.ts checks the same notification counts
// the workspace displays, including transient values during restoration.
import { expect, type APIRequestContext, type APIResponse, type Page, type Request, type Response } from '@playwright/test';

import { apiBaseURL } from './classroom-targets';

type Role = 'admin' | 'teacher' | 'student';
type Seed = { role: Role; email: string; passwordEnvironment: string };
type Notification = { userId: string; readAt: string | null; status: string };

export async function unreadCount(request: APIRequestContext, token: string, userId: string) {
  const response = await request.get(apiBaseURL + '/notifications', {
    headers: { authorization: 'Bearer ' + token }, maxRedirects: 0,
  });
  return countOwned(response, userId);
}

async function countOwned(response: APIResponse | Response, userId: string) {
  expect(response.status()).toBe(200);
  const rows: Notification[] = await response.json();
  expect(rows.every((row) => row.userId === userId)).toBe(true);
  return rows.filter((row) => !row.readAt && row.status !== 'read').length;
}

// A fresh demo seed has one read student message and one unread teacher
// message. Earlier assignment cases may have added more. Require that
// swapping actors is still observable without changing either inbox.
export async function checkDistinctInboxes(
  request: APIRequestContext, accounts: Seed[], passwordFor: (name: string) => string,
) {
  const counts = new Set<number>();
  for (const { role, email, passwordEnvironment } of accounts) {
    if (role === 'admin') continue;
    const login = await request.post(apiBaseURL + '/auth/login', {
      data: { email, password: passwordFor(passwordEnvironment) }, maxRedirects: 0,
    });
    expect(login.status()).toBe(200);
    try {
      const { user, accessToken } = await login.json();
      expect(user).toMatchObject({ role, email });
      counts.add(await unreadCount(request, accessToken, user.id));
    } finally {
      expect((await request.post(apiBaseURL + '/auth/logout', { data: {} })).status()).toBe(204);
    }
  }
  expect(counts.size, 'Use a fresh demo seed with distinct notification counts').toBe(2);
}

// A failed inbox read also renders zero. Require the browser's own GET
// on each document before comparing the UI to the independent API count.
export function trackInboxes(page: Page) {
  const pending: Request[] = [];
  // A document response precedes its scripts. Drop requests queued by
  // the previous page, including any whose responses are still in flight.
  // Client-side redirects do not start another document.
  page.on('response', (response) => {
    const request = response.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) pending.length = 0;
  });
  page.on('request', (request) => {
    if (request.method() === 'GET' && request.url() === apiBaseURL + '/notifications' &&
        request.frame() === page.mainFrame()) {
      pending.push(request);
    }
  });
  return async (userId: string, expected: number) => {
    await expect.poll(() => pending.length).toBeGreaterThan(0);
    for (const request of pending.splice(0)) {
      const response = await request.response();
      expect(response).not.toBeNull();
      expect(await countOwned(response!, userId)).toBe(expected);
    }
  };
}

export async function checkUnread(page: Page, role: Role, count: number) {
  const bell = page.locator('header button[aria-label^="Notifications,"]');
  if (role === 'admin') {
    await expect(bell).toHaveCount(0);
    return;
  }
  await expect(bell).toHaveAttribute('aria-busy', 'false');
  await expect(bell).toHaveAttribute('aria-label', 'Notifications, ' + count + ' unread');
  const badge = page.locator('nav[aria-label="Workspace"] button[data-navigation-path="/' +
    role + '/notifications"] [data-slot="badge"]');
  const display = count > 99 ? '99+' : String(count);
  if (count) {
    await expect(badge).toHaveText(display);
    await expect(bell.locator('span')).toHaveText(display);
  } else {
    await expect(badge).toHaveCount(0);
    await expect(bell.locator('span')).toHaveCount(0);
  }
}

export async function watchUnread(page: Page, role: Role, count: number) {
  await page.addInitScript(({ role, count }) => {
    const report = (window as Window & { reportForeignView?: (view: string) => void }).reportForeignView;
    if (!report) throw new Error('Missing workspace observer binding.');
    const display = count > 99 ? '99+' : String(count);
    let loaded = false;
    let sidebarStarted = false;
    function inspect() {
      const bell = document.querySelector('header button[aria-label^="Notifications,"]');
      const workspace = document.querySelector('nav[aria-label="Workspace"]');
      const badge = workspace?.querySelector('button[data-navigation-path="/' +
        role + '/notifications"] [data-slot="badge"]');
      // The header receives /me before the sidebar switches to live
      // navigation. Once any row renders, require the complete indicator.
      if (workspace?.querySelector('button[data-navigation-path]')) sidebarStarted = true;
      const visibleCount = bell?.querySelector('span');
      if (badge && (!count || badge.textContent !== display)) report('foreign sidebar count');
      if (!bell) {
        if (loaded && location.pathname.startsWith('/' + role + '/')) report('missing notification bell');
        return;
      }
      const label = bell.getAttribute('aria-label');
      // A pending request starts at zero with no badge. Once the actual
      // count appears, even a temporary return to zero is a regression.
      if (role !== 'admin' && !loaded && bell.getAttribute('aria-busy') === 'true' &&
          !badge && !visibleCount && label === 'Notifications, 0 unread') return;
      if (count && sidebarStarted && !badge) report('missing sidebar count');
      if (role === 'admin' || label !== 'Notifications, ' + count + ' unread' ||
          (visibleCount?.textContent ?? '') !== (count ? display : '')) {
        report('foreign header count');
      }
      loaded = true;
    }
    new MutationObserver(inspect).observe(document, {
      childList: true, subtree: true, characterData: true, attributeFilter: ['aria-label', 'aria-busy', 'data-slot'],
    });
    function frame() {
      inspect();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    performance.mark('unread-observer-ready');
  }, { role, count });
}
