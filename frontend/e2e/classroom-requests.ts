// frontend/e2e/classroom-requests.ts matches Chromium API reads to the
// committed document. A frame alone survives reloads and can mix actors.
import { expect, type Page } from '@playwright/test';

type Read = {
  loaderId: string;
  frameId?: string;
  authorization?: string;
  status?: number;
  done: boolean;
};

export async function trackDocumentReads<T>(page: Page, url: string) {
  const session = await page.context().newCDPSession(page);
  const reads = new Map<string, Read>();
  session.on('Network.requestWillBeSent', ({ requestId, loaderId, frameId, request }) => {
    if (request.method !== 'GET' || request.url !== url) return;
    const authorization = Object.entries(request.headers)
      .find(([name]) => name.toLowerCase() === 'authorization')?.[1];
    reads.set(requestId, { loaderId, frameId, authorization, done: false });
  });
  session.on('Network.responseReceived', ({ requestId, loaderId, response }) => {
    const read = reads.get(requestId);
    if (read && read.loaderId === loaderId && response.url === url) read.status = response.status;
  });
  session.on('Network.loadingFinished', ({ requestId }) => {
    const read = reads.get(requestId);
    if (read) read.done = true;
  });
  await session.send('Network.enable');
  return {
    async take(token?: string): Promise<T[]> {
      const { frameTree: { frame } } = await session.send('Page.getFrameTree');
      expect(Boolean(frame.loaderId)).toBe(true);
      const current = () => [...reads].filter(([, read]) =>
        read.loaderId === frame.loaderId && read.frameId === frame.id);
      await expect.poll(() => current().length).toBeGreaterThan(0);
      const results: T[] = [];
      for (const [requestId, read] of current()) {
        await expect.poll(() => read.done).toBe(true);
        expect(read.status).toBe(200);
        if (token !== undefined) expect(read.authorization === 'Bearer ' + token).toBe(true);
        const { body, base64Encoded } = await session.send('Network.getResponseBody', { requestId });
        results.push(JSON.parse(base64Encoded ? Buffer.from(body, 'base64').toString() : body));
        reads.delete(requestId);
      }
      return results;
    },
    stop: () => session.detach(),
  };
}
