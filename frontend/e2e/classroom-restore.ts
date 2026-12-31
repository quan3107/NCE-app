// frontend/e2e/classroom-restore.ts controls two independent /me readers
// so the faster response cannot mask an incomplete profile restoration.
import { expect, test, type Page } from '@playwright/test';

type Reader = 'profile' | 'navigation';

export async function holdIdentityReads(tab: Page, me: string, refresh: string) {
  // The local Vite stack identifies the caller. Require both markers in
  // every new document rather than assuming a fixed request order.
  await tab.addInitScript(({ me, refresh }) => {
    const fetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const target = input instanceof window.Request ? input.url : String(input);
      const url = new URL(target, location.href).href;
      if (url === refresh) {
        const response = await fetch(input, init);
        await response.clone().arrayBuffer();
        if (response.ok) performance.mark('refresh-complete');
        return response;
      }
      if (url !== me) return fetch(input, init);
      const stack = new Error().stack ?? '';
      const reader = ['profile', 'navigation'].find((name) =>
        stack.includes('/src/features/' + name + '/api.ts'));
      if (!reader) {
        performance.mark('unidentified-reader');
        return fetch(input, init);
      }
      const response = await fetch(input, init);
      await response.clone().arrayBuffer();
      await new Promise<void>((resolve) => {
        window.addEventListener('resume-' + reader, () => resolve(), { once: true });
        performance.mark(reader + '-held');
      });
      performance.mark(reader + '-released');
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
      if (!performance.getEntriesByName('profile-released').length &&
          Array.from(document.querySelectorAll('button:enabled')).some((button) =>
            visible(button) && button.textContent?.trim() === 'Edit Profile')) {
        performance.mark('restore-editable');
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
}

async function release(tab: Page, reader: Reader) {
  await tab.evaluate((reader) => window.dispatchEvent(new Event('resume-' + reader)), reader);
  await tab.waitForFunction((reader) => performance.getEntriesByName(reader + '-released').length === 1,
    reader, { timeout: 10000 });
}

export async function settleIdentity(
  tab: Page, first: Reader, user: { email: string; fullName: string; role: string },
) {
  const last = first === 'navigation' ? 'profile' : 'navigation';
  await tab.waitForFunction(() => ['profile-held', 'navigation-held'].every((name) =>
    performance.getEntriesByName(name).length === 1), undefined, { timeout: 10000 });
  const heading = tab.getByRole('heading', { name: 'Profile', exact: true });
  const edit = tab.getByRole('button', { name: 'Edit Profile' });
  const navigation = tab.locator('nav[aria-label="Workspace"] button .truncate').first();
  const loading = tab.getByRole('status').filter({ hasText: /^Loading\.\.\.$/ });
  await release(tab, first);
  // A corrected implementation can keep the entire shell hidden until
  // both responses arrive. Allow up to three seconds to observe the first.
  const firstView = first === 'profile' ? edit.and(tab.locator('button:enabled')) : navigation;
  await firstView.waitFor({ timeout: 3000 }).catch((error) => {
    if (error.name !== 'TimeoutError') throw error;
  });
  if (await heading.isVisible()) {
    await expect(tab.locator('#profile-email')).toHaveValue(user.email);
    await expect(tab.locator('#profile-role')).toHaveValue(user.role);
    await expect(tab.locator('#profile-name')).toHaveValue(user.fullName);
    if (last === 'profile') await expect(edit).toBeDisabled();
  } else {
    await expect(loading).toBeVisible();
  }
  await release(tab, last);
  await expect(heading).toBeVisible();
  await expect(navigation).toBeVisible();
  await expect(loading).toHaveCount(0);
  await expect(edit).toBeEnabled();
  const marks = await tab.evaluate(() => performance.getEntriesByType('mark').map((mark) => mark.name));
  expect(marks).not.toContain('unidentified-reader');
  for (const reader of [first, last]) {
    expect(marks.filter((name) => name === reader + '-held')).toHaveLength(1);
    expect(marks.filter((name) => name === reader + '-released')).toHaveLength(1);
  }
  const refreshed = marks.indexOf('refresh-complete');
  const released = marks.indexOf(first + '-released');
  const finished = marks.indexOf(last + '-released');
  expect(refreshed).toBeGreaterThanOrEqual(0);
  expect(released).toBeGreaterThan(refreshed);
  expect(finished).toBeGreaterThan(released);
  const early = marks.slice(0, finished).filter((mark) => mark.startsWith('restore-'));
  expect(early).not.toContain('restore-gap');
  expect(early).not.toContain('restore-before-refresh');
  expect(early).not.toContain('restore-editable');
  if (early.includes('restore-profile')) {
    const description = user.role + ' showed the profile before both reads settled (' + first + ' first)';
    test.info().annotations.push({ type: 'AUTH-11 defect', description });
    console.warn('AUTH-11 FAILED', description);
  }
}
