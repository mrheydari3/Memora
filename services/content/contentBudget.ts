/**
 * The app's one budget manager instance — device wiring for `createBudgetManager`.
 *
 * Everything platform-shaped lives here: the estimate, the persist request, the
 * cache names, the store, and the ids the open session teaches from. The policy
 * stays in `./budget.ts` and the manager stays in `./budgetManager.ts`, so both
 * can be tested with numbers a test chooses.
 *
 * `protect` is read at sweep time, not when this module loads: a lesson that
 * starts after the manager exists is still the one that cannot lose a card.
 */

import {
  CONTENT_CACHE_PREFIX,
  MANIFEST_CACHE_NAME,
  PRESSURE_FREE_BYTES,
  RUNTIME_CACHE_PREFIX,
  SAMPLE_TTL_MS,
} from './budget';
import { createBudgetManager, type BudgetManager } from './budgetManager';
import { contentRepository } from './repository';

function platformEstimate(): (() => Promise<unknown>) | undefined {
  try {
    const storage = globalThis.navigator?.storage;
    if (!storage || typeof storage.estimate !== 'function') return undefined;
    return () => storage.estimate();
  } catch {
    return undefined;
  }
}

function platformPersist(): (() => Promise<boolean>) | undefined {
  try {
    const storage = globalThis.navigator?.storage;
    if (!storage || typeof storage.persist !== 'function') return undefined;
    return () => storage.persist();
  } catch {
    return undefined;
  }
}

function platformCaches(): CacheStorage | null {
  try {
    return typeof caches === 'undefined' ? null : caches;
  } catch {
    return null;
  }
}

/** A stored response's size, from its header when it has one. */
async function responseBytes(response: Response): Promise<number> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > 0) return declared;
  try {
    return (await response.clone().blob()).size;
  } catch {
    return 0;
  }
}

/** The pack the stored manifest names. The worker answers manifests network-first. */
export async function storedPack(storage: CacheStorage | null = platformCaches()): Promise<string | null> {
  if (!storage) return null;
  try {
    if (!(await storage.has(MANIFEST_CACHE_NAME))) return null;
    const cache = await storage.open(MANIFEST_CACHE_NAME);
    for (const request of await cache.keys()) {
      if (!request.url.endsWith('/content/v2/manifest.json')) continue;
      const response = await cache.match(request);
      if (!response) continue;
      const body = (await response.clone().json()) as { pack?: unknown };
      return typeof body.pack === 'string' ? body.pack : null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * The ids the open session teaches from, kept in one place the hook writes to and
 * the sweep reads. All of the session's cards, not only the current step: a
 * learner who taps back must still find the card, and a lesson is bounded.
 */
let protectedIds: readonly string[] = [];

export function setProtectedCards(ids: readonly string[]): void {
  protectedIds = ids;
}

function protectedCards(): readonly string[] {
  return protectedIds;
}

export const contentBudget: BudgetManager = createBudgetManager({
  estimate: platformEstimate(),
  persist: platformPersist(),
  cacheNames: () => platformCaches()?.keys() ?? Promise.resolve([]),
  cacheBytes: async (name) => {
    const storage = platformCaches();
    if (!storage) return 0;
    const cache = await storage.open(name);
    let total = 0;
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (response) total += await responseBytes(response);
    }
    return total;
  },
  deleteCache: async (name) => {
    const storage = platformCaches();
    return storage ? storage.delete(name) : false;
  },
  currentPack: () => storedPack(),
  repository: contentRepository,
  protect: protectedCards,
  threshold: PRESSURE_FREE_BYTES,
  ttlMs: SAMPLE_TTL_MS,
});

export { CONTENT_CACHE_PREFIX, RUNTIME_CACHE_PREFIX };
