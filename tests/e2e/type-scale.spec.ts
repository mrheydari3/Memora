import { test, expect, type Page } from '@playwright/test';
import { openV4, seedV4 } from './v4';

/**
 * 5.0 phase 1 · the type steps grow with the browser's text size.
 *
 * At a 100 % root, the four steps below paint at their design px value. With the
 * root at 200 %, each tagged element must compute to at least 1.8× that value —
 * the acceptance in `docs/ui-redesign-5.0.md`, Phase 1 ("type grows"). 1.8
 * leaves room for line-height rounding, and a px-locked element would stay at
 * 1.0.
 *
 * The elements are found by their computed size, not by a class name, so a
 * later refactor cannot make the test pass by renaming a class.
 */
const STEPS = { display: 34, title: 26, body: 15, caption: 12 } as const;
const ROUTES = ['/home', '/review', '/word/en-a1-0001', '/lesson/l-a1-09'];

async function tagElements(page: Page): Promise<Record<string, number>> {
  return page.evaluate((steps) => {
    const found: Record<string, number> = {};
    for (const element of Array.from(document.querySelectorAll('body *'))) {
      const text = (element.textContent ?? '').trim();
      if (!text) continue;
      const size = Number.parseFloat(getComputedStyle(element).fontSize);
      for (const [name, value] of Object.entries(steps)) {
        if (found[name] !== undefined) continue;
        if (Math.abs(size - value) < 0.01) {
          element.setAttribute('data-scale-probe', name);
          found[name] = size;
        }
      }
    }
    return found;
  }, STEPS);
}

async function measureProbes(page: Page): Promise<Record<string, number>> {
  return page.evaluate(() => {
    const out: Record<string, number> = {};
    for (const element of Array.from(document.querySelectorAll('[data-scale-probe]'))) {
      const name = element.getAttribute('data-scale-probe')!;
      out[name] = Number.parseFloat(getComputedStyle(element).fontSize);
    }
    return out;
  });
}

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('display, title, body and caption grow at least 1.8× at a 200 % root', async ({ page }) => {
  await seedV4(page, { introduced: 40, due: 4, overdue: 4, reviews: 28 });

  const base: Record<string, number> = {};
  const zoomed: Record<string, number> = {};

  // A probe is tagged, measured, zoomed and measured again on the same page:
  // leaving the route would drop the attribute with the old DOM.
  for (const route of ROUTES) {
    await openV4(page, route);
    const found = await tagElements(page);
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '32px';
    });
    await page.waitForTimeout(250);
    const measured = await measureProbes(page);
    for (const [name, value] of Object.entries(found)) {
      if (base[name] === undefined) base[name] = value;
      if (zoomed[name] === undefined && measured[name] !== undefined) zoomed[name] = measured[name];
    }
  }

  for (const name of Object.keys(STEPS)) {
    expect(base[name], `no ${name} element found at 100 %`).toBeGreaterThan(0);
    expect(zoomed[name], `no ${name} probe measured at 200 %`).toBeGreaterThan(0);
    const ratio = zoomed[name] / base[name];
    console.log(`${name}: ${base[name]}px → ${zoomed[name]}px (${ratio.toFixed(2)}×)`);
    expect(ratio, `${name}: ${zoomed[name]}px at 200 % from ${base[name]}px`).toBeGreaterThanOrEqual(
      1.8
    );
  }
});
