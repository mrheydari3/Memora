import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { devPortFor } from './scripts/dev-port';

const externalBaseURL = process.env.BASE_URL;

/**
 * Specs that assert behaviour which exists only under the development server.
 *
 * `startup.spec.ts` holds hydration open with the `memora:test:hydrate-delay`
 * seam, and that seam is compiled out of a production export. `phase7.spec.ts`
 * asserts that a *preview* removes a stale worker; an export owns its worker on
 * purpose. Against an export these two fail on their own premise, not on a
 * defect: the route body is already mounted and `Only online in this preview`
 * is not on the page. They run in the dev-server suite (`npm run test:e2e`
 * with no BASE_URL); here they are scoped out of the export run instead of
 * being skipped inside the spec, weakened or deleted.
 * `playwright.cross-browser.config.ts` carries the same list, because that
 * gate also points at an export.
 */
export const developmentOnlySpecs = ['**/startup.spec.ts', '**/phase7.spec.ts'];
// The port belongs to this worktree, so a server for another checkout cannot be
// mistaken for ours (STAB-024).
const devPort = Number(process.env.MEMORA_DEV_PORT ?? devPortFor(__dirname));
const devBaseURL = `http://127.0.0.1:${devPort}`;

// Linux's chrome-headless-shell aborts in Skia when a glyph needs a system
// fallback but fontconfig has no configuration. The app already ships every
// face it renders, so point the browser at those files.
if (process.platform === 'linux' && !process.env.FONTCONFIG_FILE) {
  process.env.FONTCONFIG_FILE = join(__dirname, 'tests/e2e/fontconfig.conf');
}

/**
 * Playwright config for the audit's regression suite.
 *
 * The dev server is reused when it is already up (the audit harness runs
 * against the same origin), and started only when a bare `npm run test:e2e` is
 * executed. Snapshots live in tests/e2e/__screenshots__ and are committed, so a
 * layout change that shifts a pane shows up as a diff instead of a surprise.
 */
export default defineConfig({
  testDir: './tests/e2e',
  // The prefetch spec needs the built export: it reloads the page with the
  // network off, which only works when the shipped service worker has the shell.
  // Against the dev server it has nowhere to come from, so it is only part of
  // the run that points at the export (BASE_URL, the CI export job).
  testIgnore: externalBaseURL
    ? developmentOnlySpecs
    : [
        '**/offline-prefetch.spec.ts',
        '**/phase6-deploy.spec.ts',
        '**/phase7-budget.spec.ts',
        '**/phase9-offline-settings.spec.ts',
      ],
  timeout: 90_000,
  // A run that hangs must end and say where. The per-test timeout cannot stop a
  // page that never yields to the event loop, so the run itself gets a ceiling:
  // it stops and names the test it was on. Set high enough for a full cold
  // start on a slow machine, low enough that a stall costs minutes, not hours.
  globalTimeout: Number(process.env.PLAYWRIGHT_GLOBAL_TIMEOUT ?? 25 * 60_000),
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' } },
  // Specs are independent: each test owns its browser context and seeds its
  // own localStorage. Run files and tests side by side so the full 61-test
  // suite completes inside one `npm run test:e2e` call instead of timing out.
  fullyParallel: true,
  workers: Number(process.env.PLAYWRIGHT_WORKERS ?? 4),
  reporter: [['list']],
  use: {
    baseURL: externalBaseURL ?? devBaseURL,
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 } } }],
  // When BASE_URL points at an already-running server, do not start a second
  // Expo instance. Otherwise start one on this worktree's own port and never
  // reuse a listener we did not start: a foreign build on the same port made a
  // full run test another checkout (STAB-024).
  webServer: externalBaseURL
    ? undefined
    : {
        command: `BROWSER=none npx expo start --web --port ${devPort}`,
        url: devBaseURL,
        reuseExistingServer: false,
        timeout: 180_000,
      },
});
