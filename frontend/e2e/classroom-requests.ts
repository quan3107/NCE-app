// frontend/e2e/classroom-requests.ts scopes API evidence to one browser
// document so a late response from before a reload cannot satisfy a check.
import { expect, type Page, type Request, type Response } from '@playwright/test';

export function trackDocumentReads(page: Page, url: string) {
  const pending: Request[] = [];
  let started = false;
  function reset(response: Response) {
    const request = response.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) {
      pending.length = 0;
      started = true;
    }
  }
  function collect(request: Request) {
    if (started && request.method() === 'GET' && request.url() === url &&
        request.frame() === page.mainFrame()) {
      pending.push(request);
    }
  }
  page.on('response', reset);
  page.on('request', collect);
  return {
    async take() {
      await expect.poll(() => pending.length).toBeGreaterThan(0);
      return pending.splice(0);
    },
    stop() {
      page.off('response', reset);
      page.off('request', collect);
    },
  };
}
