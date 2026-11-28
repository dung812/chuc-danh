import { defineConfig } from '@playwright/test';

/**
 * End-to-end tests run against the PRODUCTION build served with the real response headers (scripts/serve-dist.mjs),
 * so a Content-Security-Policy problem shows up here and not on the live site.
 *   npm run e2e           builds, then runs everything (headless)
 *   npm run e2e:only      runs against the existing dist/
 * Uses the Chrome installed on the machine (`channel: 'chrome'`). On a machine without Chrome:
 *   npx playwright install chromium   and set `channel` to undefined (or run with --project=chromium after adding it).
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4180',
    channel: 'chrome',
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    // most tests must not be influenced by a cache: pwa.spec.ts turns the service worker on
    serviceWorkers: 'block',
  },
  webServer: {
    command: 'node scripts/serve-dist.mjs dist 4180',
    url: 'http://localhost:4180',
    reuseExistingServer: !process.env.CI,
  },
});
