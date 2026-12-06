import { defineConfig, devices } from '@playwright/test';

/**
 * Phase Ten cross-browser smoke.
 *
 * The main `playwright.config.ts` stays Chromium-only so the full 119-test gate
 * remains one browser. This config runs a representative read/navigation subset
 * on Firefox and WebKit against the exported build (or a supplied BASE_URL).
 *
 * Browser binaries are installed under the project with:
 *   PLAYWRIGHT_BROWSERS_PATH=0 npx playwright install chromium firefox webkit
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
      name: 'firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 390, height: 844 } },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 } },
    },
  ],
});
