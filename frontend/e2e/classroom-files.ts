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
  await expect(page.getByText('retry.pdf', { exact: true }).locator('..')).toContainText('application/pdf');
  await remove.click();
  await expect(page.getByText('retry.pdf')).toHaveCount(0);
}

export async function checkDownload(page: Page, fileId: string, key: string, expected: Buffer) {
  // The app creates a blank popup before requesting the attachment. Register
  // the download listener before the signed location arrives.
  const attachment = page.waitForEvent('popup').then((popup) => popup.waitForEvent('download', { timeout: 10000 }));
  const signed = page.waitForResponse((response) =>
    response.url().endsWith(`/files/${fileId}/download`),
  );
  await page.getByRole('button', { name: 'Download e2e-essay.pdf' }).click();
  const response = await signed;
  expect(response.status()).toBe(200);
  const location = await response.json();
  expect(Date.parse(location.expiresAt)).toBeGreaterThan(Date.now());
  const download = await attachment;
  expect(download.url() === location.url).toBe(true);
  expect(new URL(download.url()).pathname.endsWith('/' + key)).toBe(true);
  expect(await download.failure()).toBeNull();
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(Buffer.concat(chunks)).toEqual(expected);
  await download.delete();
  await download.page().close();
}
