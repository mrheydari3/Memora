/**
 * The storage budget manager — the one caller of the policy and the one place a
 * sweep runs.
 *
 * `budget.ts` decides; this file measures the device, performs the decision and
 * reports what it did. It is not a scheduler and it has no timer: it runs when
 * content was actually written — after a successful prefetch, and when the
 * service worker says it stored a content resource. Those are the two events
 * that can push the device towards its ceiling, so those are the two the manager
 * listens to.
 *
 * Four rules the code below keeps:
 *
 *   - **one measurement, shared.** `estimate()` is coalesced with a 15 s reuse
 *     window and a single in-flight promise, so a burst of writes costs one call.
 *   - **one sweep at a time.** A write that arrives while a sweep runs waits for
 *     that sweep instead of starting a second one; both then read the same room.
 *   - **nothing throws into a screen.** A refused estimate, a missing `caches`,
 *     a blocked store and a failed delete are all values.
 *   - **the manifest and the shell are not in the plan.** The manager cannot name
 *     them: only prefixes it was given as evictable are ever deleted.
 */

import {
  CONTENT_WRITTEN_MESSAGE,
  CONTENT_CACHE_PREFIX,
  PRESSURE_FREE_BYTES,
  RUNTIME_CACHE_PREFIX,
  SAMPLE_TTL_MS,
  type BudgetCounters,
  type BudgetReport,
  type Generation,
  type StorageRoom,
  type SweepStep,
  EMPTY_COUNTERS,
  freezeReport,
  planFreeSpace,
  planSweep,
  storageRoom,
  underPressure,
} from './budget';
import type { ContentRepository } from './repository';

export { CONTENT_WRITTEN_MESSAGE };

export type SweepReport = {
  steps: SweepStep[];
  /** Bytes the sweep actually freed, summed from what it deleted. */
  bytes: number;
  /** Cards that actually left the store, not the number the plan asked for. */
  cardsEvicted: number;
  /** Content caches that actually left, not the number the plan asked for. */
  generationsDropped: number;
  /** Room after the sweep, as the platform last answered it. */
  room: StorageRoom | null;
};

type RepositorySeam = Pick<ContentRepository, 'stats' | 'evict'>;

export type BudgetDeps = {
  /** The platform estimate; a throwing or missing one is a fallback, not an error. */
  estimate?: () => Promise<unknown>;
  /** `navigator.storage.persist`; undefined when the platform has none. */
  persist?: () => Promise<boolean>;
  /** Cache names on this origin. */
  cacheNames?: () => Promise<string[]>;
  /** Bytes a cache holds, summed from the stored responses. */
  cacheBytes?: (name: string) => Promise<number>;
  deleteCache?: (name: string) => Promise<boolean>;
  /** The pack id the manifest the app answers with names, or null. */
  currentPack?: () => Promise<string | null>;
  repository?: RepositorySeam;
  /** Card ids the open session teaches from; never evicted. */
  protect?: () => readonly string[];
  now?: () => number;
  threshold?: number;
  ttlMs?: number;
};

function isMemoraContent(cache: string): boolean {
  return cache.startsWith(CONTENT_CACHE_PREFIX) && cache.length > CONTENT_CACHE_PREFIX.length;
}

export function createBudgetManager(deps: BudgetDeps) {
  const threshold = deps.threshold ?? PRESSURE_FREE_BYTES;
  const ttlMs = deps.ttlMs ?? SAMPLE_TTL_MS;
  const now = deps.now ?? (() => Date.now());

  const counters: BudgetCounters = { ...EMPTY_COUNTERS };
  let room: StorageRoom | null = null;
  let sampledAt = -Infinity;
  let sampling: Promise<StorageRoom> | null = null;
  /** Answer of `persist()`, asked once per page life. */
  let persisted: boolean | null = null;
  let persistAsked = false;
  let lastPlan: SweepStep[] = [];
  let sweeping: Promise<SweepReport | null> | null = null;

  /** One `estimate()` at a time, reused for `ttlMs`. Never rejects. */
  function sample(): Promise<StorageRoom> {
    if (room && now() - sampledAt < ttlMs) return Promise.resolve(room);
    if (sampling) return sampling;
    const run = (async () => {
      let answer: unknown;
      try {
        answer = deps.estimate ? await deps.estimate() : undefined;
      } catch {
        answer = undefined;
      }
      room = storageRoom(answer);
      sampledAt = now();
      return room;
    })().finally(() => {
      sampling = null;
    });
    sampling = run;
    return run;
  }

  async function persistOnce(): Promise<void> {
    if (persistAsked) return;
    persistAsked = true;
    if (!deps.persist) return;
    try {
      persisted = (await deps.persist()) === true;
    } catch {
      persisted = false;
    }
  }

  async function measureGenerations(): Promise<Generation[]> {
    if (!deps.cacheNames || !deps.cacheBytes || !deps.currentPack) return [];
    let names: string[];
    let pack: string | null;
    try {
      names = await deps.cacheNames();
      pack = await deps.currentPack();
    } catch {
      return [];
    }
    const current = pack ? `${CONTENT_CACHE_PREFIX}${pack.slice(0, 12)}` : null;
    const generations: Generation[] = [];
    for (const cache of names.filter(isMemoraContent)) {
      let bytes = 0;
      try {
        bytes = await deps.cacheBytes(cache);
      } catch {
        bytes = 0;
      }
      generations.push({ cache, bytes, referenced: current !== null && cache === current, firstSeen: 0 });
    }
    // A fixed order for the plan: the one the manifest names last, the others by
    // name. Nothing here reads a clock, so the order is the same everywhere.
    generations.sort((a, b) => Number(a.referenced) - Number(b.referenced) || a.cache.localeCompare(b.cache));
    generations.forEach((generation, index) => {
      generation.firstSeen = index;
    });
    return generations;
  }

  async function runSweep(): Promise<SweepReport | null> {
    const measured = await sample();
    if (!underPressure(measured, threshold)) return null;

    let runtimeBytes = 0;
    const runtimeCaches: { cache: string; bytes: number }[] = [];
    if (deps.cacheNames && deps.cacheBytes) {
      try {
        for (const cache of await deps.cacheNames()) {
          if (!cache.startsWith(RUNTIME_CACHE_PREFIX)) continue;
          const bytes = await deps.cacheBytes(cache);
          runtimeCaches.push({ cache, bytes });
          runtimeBytes += bytes;
        }
      } catch {
        runtimeCaches.length = 0;
        runtimeBytes = 0;
      }
    }

    const generations = await measureGenerations();
    let cards = { held: 0, bytes: 0, evictable: 0 };
    if (deps.repository) {
      try {
        const held = await deps.repository.stats();
        const protectedCount = new Set(deps.protect?.() ?? []).size;
        cards = { held: held.cards, bytes: held.bytes, evictable: Math.max(0, held.cards - protectedCount) };
      } catch {
        cards = { held: 0, bytes: 0, evictable: 0 };
      }
    }

    const plan = planSweep({ room: measured, runtimeBytes, generations, cards, targetFree: threshold });
    lastPlan = plan;
    if (plan.length === 0) return null;

    let freed = 0;
    let cardsEvicted = 0;
    let generationsDropped = 0;

    // Bytes were measured for the plan; a delete reuses them instead of walking
    // the cache a second time, so one sweep measures each cache exactly once.
    const dropCache = async (cache: string, bytes: number): Promise<number> => {
      if (!deps.deleteCache) return 0;
      try {
        return (await deps.deleteCache(cache)) ? bytes : 0;
      } catch {
        return 0;
      }
    };

    for (const step of plan) {
      if (step.kind === 'runtime') {
        for (const entry of runtimeCaches) freed += await dropCache(entry.cache, entry.bytes);
        continue;
      }
      if (step.kind === 'stale-generation' || step.kind === 'current-generation') {
        const bytes = await dropCache(step.cache, step.bytes);
        freed += bytes;
        if (bytes > 0) generationsDropped += 1;
        continue;
      }
      // Cards: the policy chooses, the store protects the open lesson, and the
      // context's own writes are untouched — the store has no access to them.
      if (!deps.repository) continue;
      try {
        const result = await deps.repository.evict({ count: step.count, protect: deps.protect?.() ?? [] });
        if (!result.ok) continue;
        freed += result.bytes;
        cardsEvicted += result.evicted.length;
      } catch {
        // A store that cannot answer is not a reason to try the shell.
      }
    }

    counters.sweeps += 1;
    counters.cardsEvicted += cardsEvicted;
    counters.generationsDropped += generationsDropped;
    counters.bytesReclaimed += freed;

    // Measure again so the report says what the platform now says, not what the
    // plan hoped for. The sample is refreshed; the TTL is not reused here.
    sampledAt = -Infinity;
    const after = await sample();
    return { steps: plan, bytes: freed, cardsEvicted, generationsDropped, room: after };
  }

  /**
   * The manual control: free space now, in the Phase 7 order, and stop before the
   * current generation. It runs whether or not the device is under pressure,
   * because a person asked. Nothing it deletes is the shell, the manifest or a
   * card the open session teaches from.
   */
  async function freeSpace(): Promise<SweepReport | null> {
    if (sweeping) return sweeping;
    const run = (async () => {
      const measured = await sample();
      let runtimeBytes = 0;
      const runtimeCaches: { cache: string; bytes: number }[] = [];
      if (deps.cacheNames && deps.cacheBytes) {
        try {
          for (const cache of await deps.cacheNames()) {
            if (!cache.startsWith(RUNTIME_CACHE_PREFIX)) continue;
            const bytes = await deps.cacheBytes(cache);
            runtimeCaches.push({ cache, bytes });
            runtimeBytes += bytes;
          }
        } catch {
          runtimeCaches.length = 0;
          runtimeBytes = 0;
        }
      }
      const generations = await measureGenerations();
      let cards = { held: 0, bytes: 0, evictable: 0 };
      if (deps.repository) {
        try {
          const held = await deps.repository.stats();
          const protectedCount = new Set(deps.protect?.() ?? []).size;
          cards = { held: held.cards, bytes: held.bytes, evictable: Math.max(0, held.cards - protectedCount) };
        } catch {
          cards = { held: 0, bytes: 0, evictable: 0 };
        }
      }

      const plan = planFreeSpace({ runtimeBytes, generations, cards });
      lastPlan = plan;
      if (plan.length === 0) return null;

      let freed = 0;
      let cardsEvicted = 0;
      let generationsDropped = 0;
      const dropCache = async (cache: string, bytes: number): Promise<number> => {
        if (!deps.deleteCache) return 0;
        try {
          return (await deps.deleteCache(cache)) ? bytes : 0;
        } catch {
          return 0;
        }
      };
      for (const step of plan) {
        if (step.kind === 'runtime') {
          for (const entry of runtimeCaches) freed += await dropCache(entry.cache, entry.bytes);
          continue;
        }
        if (step.kind === 'stale-generation') {
          const bytes = await dropCache(step.cache, step.bytes);
          freed += bytes;
          if (bytes > 0) generationsDropped += 1;
          continue;
        }
        if (step.kind !== 'cards' || !deps.repository) continue;
        try {
          const result = await deps.repository.evict({ count: step.count, protect: deps.protect?.() ?? [] });
          if (!result.ok) continue;
          freed += result.bytes;
          cardsEvicted += result.evicted.length;
        } catch {
          // A store that cannot answer changes nothing.
        }
      }

      counters.sweeps += 1;
      counters.cardsEvicted += cardsEvicted;
      counters.generationsDropped += generationsDropped;
      counters.bytesReclaimed += freed;

      sampledAt = -Infinity;
      const after = await sample();
      return { steps: plan, bytes: freed, cardsEvicted, generationsDropped, room: after };
    })()
      .catch(() => null)
      .finally(() => {
        sweeping = null;
      });
    sweeping = run;
    return run;
  }

  /** Measure now and answer the report, without deciding anything. */
  async function refresh(): Promise<BudgetReport> {
    await sample();
    return freezeReport({ ...counters, room, persisted, lastPlan });
  }

  function check(): Promise<SweepReport | null> {
    if (sweeping) return sweeping;
    const run = runSweep()
      .catch(() => null)
      .finally(() => {
        sweeping = null;
      });
    sweeping = run;
    return run;
  }

  return {
    /** The room as the device reported it, with the declared ceiling as fallback. */
    sample,
    /** Free bytes, for the prefetcher's own floor. */
    async freeBytes(): Promise<number> {
      return (await sample()).free;
    },
    /** First successful content read: ask to persist, then check the budget. */
    async afterContentRead(): Promise<void> {
      await persistOnce();
      await check();
    },
    /**
     * Ask the platform once and answer what it said. The Settings screen calls
     * this when it opens: it is the screen that reports the answer, and asking
     * there is a foreground action, not boot and not a timer.
     */
    async persistNow(): Promise<boolean | null> {
      await persistOnce();
      return persisted;
    },
    /** Content was written: check the budget. No timer, no retry. */
    async afterContentWrite(): Promise<void> {
      await check();
    },
    check,
    freeSpace,
    refresh,
    counters(): BudgetCounters {
      return Object.freeze({ ...counters });
    },
    report(): BudgetReport {
      return freezeReport({ ...counters, room, persisted, lastPlan });
    },
    /** Test seam: drop the measured room and the persist answer. */
    reset(): void {
      room = null;
      sampledAt = -Infinity;
      sampling = null;
      sweeping = null;
      persisted = null;
      persistAsked = false;
      lastPlan = [];
      counters.sweeps = 0;
      counters.cardsEvicted = 0;
      counters.generationsDropped = 0;
      counters.bytesReclaimed = 0;
    },
  };
}

export type BudgetManager = ReturnType<typeof createBudgetManager>;
