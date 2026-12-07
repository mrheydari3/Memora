import { defineConfig, devices } from '@playwright/test';

/**
 * Cross-browser smoke: Chromium and WebKit.
 *
 * Firefox is out of scope for this project. The gate is the two engines Memora
 * actually ships to: Chromium, and WebKit as the closest stand-in for iOS Safari.
 *
 * The main `playwright.config.ts` uses Chromium for the full Chromium suite. This
 * config runs a representative read/navigation subset on both engines against a
 * supplied BASE_URL.
 *
 * Browser binaries are installed under the project with:
 *   PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium webkit
 */
process.env.PLAYWRIGHT_BROWSERS_PATH ??= '0';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: Number(process.env.PLAYWRIGHT_WORKERS ?? 2),
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL ?? 'http://127.0.0.1:8081',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 } },
    },
  ],
});
