import { defineConfig } from '@playwright/test'

// PW_PORT lets parallel checkouts run their own preview server.
const port = Number(process.env.PW_PORT || 4173)
// Use a preinstalled Chromium when its Playwright build differs from the pinned one.
const launch = process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}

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
  },
  projects: [
    {
      // Behaviour, layout and accessibility, on the app's no-WebGL look (a supported fallback).
      // CI runners have no GPU, so drawing the glass in software made every test 3-6x slower
      // and pushed them past the timeout on a busy runner.
      name: 'app',
      testIgnore: /glass\.spec\.ts/,
      use: { launchOptions: { ...launch, args: ['--disable-webgl', '--disable-webgl2'] } },
    },
    {
      // The Liquid Glass itself, with WebGL on.
      name: 'glass',
      testMatch: /glass\.spec\.ts/,
      use: { launchOptions: launch },
    },
  ],
  webServer: {
    // Test the production build so the strict Content-Security-Policy is exercised too.
    command: `pnpm run build && pnpm exec vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
