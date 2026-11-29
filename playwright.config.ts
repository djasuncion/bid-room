import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  reporter: 'list',
  timeout: 60_000,
  // Uses the installed Chrome, so no browser download is needed.
  use: { baseURL: 'http://localhost:4110', channel: 'chrome' },
  webServer: { command: 'node scripts/serve-out.mjs', url: 'http://localhost:4110', reuseExistingServer: false },
});
