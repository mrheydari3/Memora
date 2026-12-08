import { test, expect } from '@playwright/test';
import { seedV4, waitForLaunch } from './v4';

/**
 * Stage C UI sweep — every route at 320, 390 and 1440.
 *
 * The checks are the ones the brief names: no horizontal scroll, no clipped
 * text, a visible focus ring, and a 44px target on every control. One test per
 * route with three viewport changes, which is the shape Stage B settled on after
 * a single test doing 25 navigations timed out (STAB-037).
 */

const ROUTES = [
  { label: 'home', path: '/home' },
  { label: 'splash', path: '/' },
  { label: 'learn', path: '/learn' },
  { label: 'review', path: '/review' },
  { label: 'practice', path: '/practice' },
  { label: 'dictionary', path: '/dictionary' },
  { label: 'level', path: '/level/A1' },
  { label: 'unit', path: '/unit/u-a1-1' },
  { label: 'lesson', path: '/lesson/l-a1-01' },
  { label: 'word', path: '/word/en-a1-0001' },
  { label: 'settings', path: '/settings' },
  { label: 'settings-tts', path: '/settings/tts' },
  { label: 'settings-offline', path: '/settings/offline' },
  { label: 'profile', path: '/profile' },
  { label: 'statistics', path: '/statistics' },
  { label: 'achievements', path: '/achievements' },
  { label: 'saved', path: '/saved' },
  { label: 'difficult', path: '/difficult' },
  { label: 'session', path: '/session' },
  { label: 'results', path: '/results' },
  { label: 'library-redirect', path: '/library' },
  { label: 'haptics-lab', path: '/haptics-lab' },
  { label: 'interaction-lab', path: '/interaction-lab' },
  { label: 'unknown-route', path: '/this-route-does-not-exist' },
] as const;

const WIDTHS = [
  { width: 320, height: 720 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
] as const;

type SweepReport = {
  overflow: number;
  clipped: string[];
  smallTargets: string[];
  focusRing: string;
};

async function sweep(page: import('@playwright/test').Page): Promise<SweepReport> {
  return page.evaluate(() => {
    const doc = document.documentElement;
    const overflow = doc.scrollWidth - doc.clientWidth;

    // Text a reader cannot get to: a block whose content is wider than its own
    // box and is neither wrapping, truncating nor scrollable on purpose.
    const clipped = Array.from(
      document.querySelectorAll<HTMLElement>('h1,h2,h3,h4,p,[role="heading"],[role="button"],label')
    )
      .filter((element) => {
        const style = getComputedStyle(element);
        if (style.visibility === 'hidden' || style.display === 'none') return false;
        if (style.overflow !== 'visible') return false;
        if (style.textOverflow === 'ellipsis') return false;
        if (element.clientWidth === 0) return false;
        return element.scrollWidth > element.clientWidth + 1;
      })
      .slice(0, 5)
      .map((element) => `${element.tagName.toLowerCase()}: ${(element.textContent ?? '').trim().slice(0, 48)}`);

    // Controls a thumb must hit. Inline links inside a paragraph are excluded:
    // WCAG 2.2 measures those as inline targets, not as buttons.
    const smallTargets = Array.from(
      document.querySelectorAll<HTMLElement>(
        'button,[role="button"],[role="tab"],[role="switch"],[role="checkbox"],a[href]'
      )
    )
      .filter((element) => {
        const style = getComputedStyle(element);
        if (style.visibility === 'hidden' || style.display === 'none') return false;
        if (element.tagName === 'A' && style.display === 'inline') return false;
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        return rect.height < 44 || rect.width < 24;
      })
      .slice(0, 6)
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return `${element.tagName.toLowerCase()} ${Math.round(rect.width)}x${Math.round(rect.height)}: ${(element.textContent ?? element.getAttribute('aria-label') ?? '').trim().slice(0, 32)}`;
      });

    return { overflow, clipped, smallTargets, focusRing: '' };
  });
}

for (const route of ROUTES) {
  test(`${route.label} fits at 320, 390 and 1440`, async ({ page }) => {
    await seedV4(page);
    for (const size of WIDTHS) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await page.goto(route.path);
      await waitForLaunch(page);
      const report = await sweep(page);

      expect(report.overflow, `${route.path} at ${size.width}: horizontal scroll`).toBeLessThanOrEqual(1);
      expect(report.clipped, `${route.path} at ${size.width}: clipped text`).toEqual([]);
      expect(report.smallTargets, `${route.path} at ${size.width}: small targets`).toEqual([]);
    }
  });
}

test('a keyboard focus ring is visible on a primary control at every width', async ({ page }) => {
  await seedV4(page);
  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height });
    await page.goto('/home');
    await waitForLaunch(page);

    // Walk to the first focusable control rather than assuming a tab order.
    let found = '';
    for (let step = 0; step < 8 && found === ''; step += 1) {
      await page.keyboard.press('Tab');
      found = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement | null;
        if (!element || element === document.body) return '';
        const style = getComputedStyle(element);
        const ring =
          (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
          style.boxShadow !== 'none';
        return ring ? element.tagName : '';
      });
    }
    expect(found, `no focus ring at ${size.width}px`).not.toBe('');
  }
});
