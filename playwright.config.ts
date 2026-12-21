import { defineConfig } from '@playwright/test'

// Exercise the production bundles and worker under a static hosting subdirectory.
const baseURL =
  process.env.PRINTCARD_URL?.replace(/\/?$/, '/') || 'http://127.0.0.1:4173/printcard/'

export default defineConfig({
  testDir: './tests/e2e',
  workers: 2,
  reporter: 'list',
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 7_000,
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    // Playwright's Firefox build does not emulate mobile viewports.
    { name: 'firefox', use: { browserName: 'firefox' }, grepInvert: /Touch layout/ },
  ],
  webServer: process.env.PRINTCARD_URL
    ? undefined
    : {
        command:
          'npm run package && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort --base /printcard/',
        url: baseURL,
        timeout: 120_000,
      },
})
