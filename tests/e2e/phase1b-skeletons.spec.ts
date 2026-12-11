import { expect, test, type Page } from '@playwright/test';
import { seedV4 } from './v4';

/**
 * Phase 1b — the eight route skeletons (plan §1.4 C7, Phase 1 acceptance row
 * "Loading").
 *
 * The rule: while a route is loading it draws the box that is about to arrive,
 * not a sentence, and the page does not move when the content lands. The first
 * loaded box and its skeleton must agree within 4 px, at the same top offset.
 *
 * The root layout only mounts a route after the stores hydrate, so the
 * `!loaded` branch is a guard, not a state a normal load shows. The test
 * therefore holds it open with the development-only seam
 * (`hooks/useRouteSkeletonTest.ts`, the same pattern as `memora:test:hydrate-delay`),
 * measures the box, and compares it with an ordinary load of the same route.
 */

type Route = { name: string; path: string; label: string };

const ROUTES: Route[] = [
  { name: 'level', path: '/level/A1', label: 'Reading level' },
  { name: 'unit', path: '/unit/u-a1-1', label: 'Reading unit' },
  { name: 'lesson', path: '/lesson/l-a1-01', label: 'Reading lesson' },
  { name: 'review', path: '/review', label: 'Reading your review queue' },
  { name: 'saved', path: '/saved', label: 'Reading your saved words' },
  { name: 'achievements', path: '/achievements', label: 'Reading your milestones' },
  { name: 'profile', path: '/profile', label: 'Reading your profile' },
  { name: 'practice', path: '/practice', label: 'Reading your practice history' },
];

async function box(page: Page) {
  return page.evaluate(() => {
    const hero = document.querySelector('[data-testid="route-hero"]');
    if (!hero) return null;
    const rect = hero.getBoundingClientRect();
    return { top: Math.round(rect.top), height: Math.round(rect.height) };
  });
}

async function openRoute(page: Page, route: Route, skeleton: boolean) {
  await seedV4(page);
  if (skeleton) {
    await page.addInitScript(() =>
      sessionStorage.setItem('memora:test:route-skeleton', '1')
    );
  } else {
    // The first pass left the seam armed for this origin; disarm it.
    await page.addInitScript(() =>
      sessionStorage.removeItem('memora:test:route-skeleton')
    );
  }
  await page.goto(route.path);
  await page.getByTestId('route-hero').first().waitFor({ state: 'visible', timeout: 30_000 });
  // The launch hand-off settles the body; measure after it, never during it.
  await page.waitForFunction(() => document.documentElement.dataset.memoraReady === 'true', null, {
    timeout: 30_000,
  });
  await page.waitForTimeout(400);
}

test.describe('route skeletons', () => {
  for (const width of [390, 320]) {
    for (const route of ROUTES) {
      test(`phase 1b skeleton box: ${route.name} at ${width} draws the loaded box, and the page does not move`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 568 });

        // 1. The skeleton: one busy group, the old sentence as its label, blocks
        //    instead of a paragraph.
        await openRoute(page, route, true);
        const group = page.getByTestId('skeleton-group').first();
        await expect(group).toHaveAttribute('aria-busy', 'true');
        await expect(group).toHaveAccessibleName(route.label);
        await expect(page.getByTestId('skeleton-block').first()).toBeVisible();
        const loading = await box(page);
        expect(loading, `${route.name}: no box while loading`).not.toBeNull();

        // 2. The loaded route, same viewport and fixture.
        await openRoute(page, route, false);
        await expect(page.getByTestId('skeleton-group')).toHaveCount(0);
        const loaded = await box(page);
        expect(loaded, `${route.name}: no box after load`).not.toBeNull();

        console.log(
          `${route.name} ${width}: skeleton ${loading!.height}px at ${loading!.top} → loaded ${loaded!.height}px at ${loaded!.top}`
        );
        expect(
          Math.abs(loaded!.height - loading!.height),
          `${route.name} at ${width}: skeleton ${loading!.height}px, loaded ${loaded!.height}px`
        ).toBeLessThanOrEqual(4);
        expect(
          Math.abs(loaded!.top - loading!.top),
          `${route.name} at ${width}: the box moved from ${loading!.top} to ${loaded!.top}`
        ).toBeLessThanOrEqual(1);

        // 3. The empty box stays inside the column.
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(overflow, `${route.name} at ${width}: horizontal overflow`).toBeLessThanOrEqual(1);
      });
    }
  }
});
