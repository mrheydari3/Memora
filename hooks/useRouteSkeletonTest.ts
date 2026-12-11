/**
 * A development-only seam for the route skeletons.
 *
 * The root layout mounts a route only after the stores have hydrated, so a
 * route's `!loaded` branch is a guard that never runs in a normal load: the
 * launch skeleton is what the learner sees. `tests/e2e/phase1b-skeletons.spec.ts`
 * still has to prove the rule the branch exists for — that the skeleton draws
 * the loaded box, with no shift when the content arrives — so this hook lets a
 * test hold a route in its skeleton state and measure it.
 *
 * Production is untouched: the check is compiled out of the expression by
 * `process.env.NODE_ENV`, exactly like `memora:test:hydrate-delay` in
 * `store/useLearningStore.ts`.
 */
import { useState } from 'react';

export const ROUTE_SKELETON_KEY = 'memora:test:route-skeleton';

function readFlag(): boolean {
  if (process.env.NODE_ENV === 'production') return false;
  if (typeof window === 'undefined') return false;
  return window.sessionStorage?.getItem(ROUTE_SKELETON_KEY) === '1';
}

/** `true` only in a development build with the test key set. */
export function useRouteSkeletonTest(): boolean {
  const [forced] = useState(readFlag);
  return forced;
}
