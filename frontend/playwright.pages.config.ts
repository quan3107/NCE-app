/**
 * frontend/playwright.pages.config.ts runs the bundled SPA offline so a
 * rehearsal never needs a development server or a live API.
 */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  testMatch: 'pages.spec.ts',
  forbidOnly: true,
  use: {
    browserName: 'chromium',
    offline: true,
    serviceWorkers: 'block',
  },
});
