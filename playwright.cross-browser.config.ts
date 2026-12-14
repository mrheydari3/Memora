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

/**
 * The export this gate runs against.
 *
 * Playwright starts the static server itself and waits for this URL before the
 * first test, so a run can never start against a port nothing is listening on —
 * the earlier failure mode was a hand-started server whose shell had exited.
 */
const exportPort = Number(process.env.MEMORA_EXPORT_PORT ?? 8090);
const exportBaseURL = process.env.BASE_URL ?? `http://127.0.0.1:${exportPort}`;

export default defineConfig({
  testDir: './tests/e2e',
  // This gate always points at an export, so the development-only specs are
  // out of scope for the same reason as in playwright.config.ts: their subject
  // (`memora:test:hydrate-delay`, a preview that removes its worker) does not
  // exist in a production build. They keep their full assertions in the
  // dev-server suite. See the note on `developmentOnlySpecs` there.
  testIgnore: ['**/startup.spec.ts', '**/phase7.spec.ts', '**/phase1b-skeletons.spec.ts'],
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: Number(process.env.PLAYWRIGHT_WORKERS ?? 2),
  reporter: [['list']],
  webServer: {
    command: `node scripts/serve-dist.mjs --port=${exportPort}`,
    url: exportBaseURL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
  use: {
    baseURL: exportBaseURL,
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
