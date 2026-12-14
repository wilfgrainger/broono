import { defineConfig } from '@playwright/test'

// PW_PORT lets parallel checkouts run their own preview server.
const port = Number(process.env.PW_PORT || 4173)

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    headless: true,
    // The default weight unit follows the device language; en-GB gives stones and pounds.
    locale: 'en-GB',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    // Use a preinstalled Chromium when its Playwright build differs from the pinned one.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: {
    // Test the production build so the strict Content-Security-Policy is exercised too.
    command: `pnpm run build && pnpm exec vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
