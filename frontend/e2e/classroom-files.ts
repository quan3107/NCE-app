// frontend/e2e/classroom-files.ts checks transfer recovery and actual popup responses.
import { expect, type Page } from '@playwright/test';

export async function retrySecondUpload(page: Page) {
  const input = page.locator('input[type="file"]');
  const second = { name: 'retry.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nRetry\n') };
  const remove = page.getByRole('button', { name: 'Remove retry.pdf' });
  const failed = page.waitForResponse((response) =>
    response.request().method() === 'PUT' && response.status() === 503,
  );
  const submit = page.getByRole('button', { name: 'Uploading...', exact: true });
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => { resume = resolve; });
  const retryURL = /\/pending\/.*\/retry\.pdf\?/;
  await page.route(retryURL, async (route) => {
    await pending;
    await route.continue();
  }, { times: 1 });
  const started = page.waitForRequest(retryURL);
  try {
    await input.setInputFiles(second);
    await started;
    await expect(submit).toBeDisabled();
  } finally {
    resume();
  }
  await failed;
  await expect(page.getByText('Upload failed with status 503.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remove e2e-essay.pdf' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Submit', exact: true })).toBeEnabled();
  await remove.click();
  const completed = page.waitForResponse((response) =>
    response.url().endsWith('/files/complete') && response.status() === 201,
  );
  await input.setInputFiles(second);
  await completed;
  await remove.click();
  await expect(page.getByText('retry.pdf')).toHaveCount(0);
}

export async function checkDownload(page: Page, fileId: string, key: string, localBytes?: Buffer) {
  const signed = page.waitForResponse((response) =>
    response.url().endsWith(`/files/${fileId}/download`),
  );
  const opened = page.waitForEvent('popup');
  // Chromium's PDF viewer replaces the document. Read the actual navigation
  // response before handing the unchanged bytes to the viewer.
  let received: Buffer | undefined;
  if (localBytes) {
    await page.context().route(/^http:\/\/127\.0\.0\.1:\d+\/classroom-test\/uploads\//, async (route) => {
      const result = await route.fetch({ maxRedirects: 0 });
      received = await result.body();
      await route.fulfill({ response: result });
    }, { times: 1 });
  }
  const navigation = page.context().waitForEvent('response', (response) =>
    response.request().isNavigationRequest() && new URL(response.url()).pathname.endsWith('/' + key),
  );
  await page.getByRole('button', { name: 'Download e2e-essay.pdf' }).click();
  const response = await signed;
  expect(response.status()).toBe(200);
  const location = await response.json();
  expect(Date.parse(location.expiresAt)).toBeGreaterThan(Date.now());
  const popup = await opened;
  const download = await navigation;
  expect(download.frame().page() === popup).toBe(true);
  expect(download.url() === location.url).toBe(true);
  expect(download.status()).toBe(200);
  if (localBytes) {
    expect(new URL(download.url()).hostname).toBe('127.0.0.1');
    expect(received).toEqual(localBytes);
    await popup.close();
  }
}
