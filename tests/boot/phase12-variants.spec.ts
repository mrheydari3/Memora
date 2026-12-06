import { chromium, expect, test } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIST_EXISTS, BUILD_HINT, startDistServer, stopDistServer } from './distServer';
import { waitForLaunch } from '../e2e/v4';

/**
 * The installed-window variants.
 *
 * What can be checked here is that each variant is a *separate installable
 * document*: its own metas, its own manifest identity, its own scope, its own
 * root unit — and that production's document is untouched. What cannot be
 * checked here is the geometry those documents produce on iOS, because a
 * Chromium page never lays itself out short of its screen. That is the owner's
 * install, not this suite; the overlay exists to record it.
 */

const PORT = Number(process.env.VARIANTS_PORT ?? '3115');

type Expected = {
  key: string;
  /** The home-screen label, so five icons are tellable apart. */
  label: string;
  /** `apple-mobile-web-app-status-bar-style`, or null when the tag is gone. */
  statusBar: string | null;
  viewportFit: 'cover' | 'auto';
  /** Root unit, or null for production's `100%`. */
  rootHeight: '100vh' | '100lvh' | null;
};

const VARIANTS: Expected[] = [
  { key: 'a', label: 'A', statusBar: 'black', viewportFit: 'cover', rootHeight: null },
  { key: 'b', label: 'B', statusBar: null, viewportFit: 'auto', rootHeight: null },
  { key: 'c', label: 'C', statusBar: null, viewportFit: 'cover', rootHeight: null },
  { key: 'd-vh', label: 'D·vh', statusBar: 'black', viewportFit: 'cover', rootHeight: '100vh' },
  { key: 'd-lvh', label: 'D·lvh', statusBar: 'black', viewportFit: 'cover', rootHeight: '100lvh' },
];

const count = (source: string, needle: string) => source.split(needle).length - 1;

test.skip(!DIST_EXISTS, BUILD_HINT);

test.describe('installed-window variants', () => {
  let base = '';

  test.beforeAll(async () => {
    base = await startDistServer(PORT);
  });

  test.afterAll(() => {
    stopDistServer();
  });

  for (const variant of VARIANTS) {
    test(`${variant.key}: its own document, its own manifest, its own root unit`, async () => {
      const documentPath = join('dist', 'v', variant.key, 'index.html');
      const manifestPath = join('dist', 'v', variant.key, 'manifest.webmanifest');
      expect(existsSync(documentPath), `${documentPath} must be written by build:web`).toBe(true);
      expect(existsSync(manifestPath), `${manifestPath} must be written by build:web`).toBe(true);

      const html = readFileSync(documentPath, 'utf8');
      expect(html, 'the viewport meta carries the variant fit').toContain(
        `viewport-fit=${variant.viewportFit}`
      );

      if (variant.statusBar === null) {
        expect(
          html,
          'the deprecated status-bar tag must be absent (WebKit 317153); the note above it names the key, which is why this looks for the element'
        ).not.toContain('<meta name="apple-mobile-web-app-status-bar-style"');
      } else {
        expect(html).toContain(
          `<meta name="apple-mobile-web-app-status-bar-style" content="${variant.statusBar}" />`
        );
      }

      // The manifest link is what makes this icon its own app.
      expect(html).toContain(`<link rel="manifest" href="/v/${variant.key}/manifest.webmanifest" />`);
      // The flag the overlay and the app read.
      expect(html).toContain(`window.__MEMORA_VARIANT__ = {"key":"${variant.key}"`);

      if (variant.rootHeight === null) {
        expect(count(html, 'height: 100%;'), 'control keeps the initial containing block').toBe(2);
      } else {
        expect(
          count(html, `height: ${variant.rootHeight};`),
          'html, body and #root all take the variant unit'
        ).toBe(2);
        expect(count(html, 'height: 100%;'), 'the control unit is replaced, not duplicated').toBe(0);
      }
      // A root in normal flow: the generator replaces the unit on `html`,
      // `body` and `#root` and nothing else, so the root never becomes fixed.
      const rootStart = html.indexOf('#root {');
      expect(rootStart, 'the document styles the root').toBeGreaterThan(-1);
      const rootRule = html.slice(rootStart, html.indexOf('}', rootStart));
      expect(rootRule, 'the root stays in normal flow').not.toContain('position');
      expect(rootRule).toContain('height: 100');

      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const scope = `/v/${variant.key}/`;
      expect(manifest.id).toBe(scope);
      expect(manifest.start_url).toBe(scope);
      expect(manifest.scope).toBe(scope);
      expect(manifest.display).toBe('standalone');
      expect(manifest.name).toBe(`Memora ${variant.label}`);
      // Icons stay absolute: the scope must not break the launch image.
      for (const icon of manifest.icons) expect(icon.src.startsWith('/')).toBe(true);
    });
  }

  test('the five manifests are five identities', async () => {
    const ids = new Set<string>();
    const scopes = new Set<string>();
    for (const variant of VARIANTS) {
      const manifest = JSON.parse(
        readFileSync(join('dist', 'v', variant.key, 'manifest.webmanifest'), 'utf8')
      );
      ids.add(manifest.id);
      scopes.add(manifest.scope);
    }
    expect(ids.size, 'iOS can only hold five separate apps if every id differs').toBe(VARIANTS.length);
    expect(scopes.size).toBe(VARIANTS.length);
  });

  test('the production document is untouched', async () => {
    const html = readFileSync(join('dist', 'index.html'), 'utf8');
    expect(html, 'no variant flag in production').not.toContain('__MEMORA_VARIANT__');
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="black" />');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />');
    expect(count(html, 'height: 100%;')).toBe(2);
    expect(html).not.toContain('height: 100lvh;');
  });

  test('a variant document is served, boots the app and opens the read-out on five taps', async () => {
    // The static server resolves a directory to its index.html, which is the
    // same rule Vercel applies before the SPA rewrite. A variant URL must never
    // fall through to the production document.
    const document = await (await fetch(`${base}/v/b/`)).text();
    expect(document, 'the variant document, not the production shell').toContain(
      'viewport-fit=auto'
    );

    const page = await (await chromium.launch()).newPage();
    try {
      // The phone layout, which is the one that carries the brand mark and the
      // floating dock this read-out exists to measure.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${base}/v/b/`, { waitUntil: 'domcontentloaded' });
      await waitForLaunch(page);

      // The icon's start_url is the variant document; the router owns '/'.
      expect(new URL(page.url()).pathname).toBe('/home');

      const overlay = page.locator('[data-testid="viewport-diagnostics"]');
      await expect(overlay, 'the read-out is off until asked for').toHaveCount(0);

      const mark = page.locator('[data-testid="brand-mark"]');
      await expect(mark).toBeVisible();
      for (let tap = 0; tap < 5; tap += 1) await mark.click();
      await expect(overlay).toBeVisible({ timeout: 5000 });
      await expect(overlay).toContainText('B · System-managed viewport');
      await expect(overlay).toContainText('band under dock');
      await expect(overlay).toContainText('insets');
      await expect(overlay).toContainText('100lvh');
    } finally {
      await page.context().close();
    }
  });
});
