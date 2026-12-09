/**
 * The storage budget — how much room this device may use, and what leaves first.
 *
 * Phase 7 gives the device one authority for that question. Before it there were
 * two: `prefetch.ts` declared a 32 MiB floor and read the estimate itself, and
 * the store capped cards at 100 with no idea how much room was left. This module
 * is the only place a quota number, a threshold or an eviction order is written.
 *
 * The rules, in the order they are applied:
 *
 *   1. **Estimate, then measure.** `navigator.storage.estimate()` answers on most
 *      browsers. When it is missing, throws, or answers nonsense — no quota, a
 *      zero quota, or a usage bigger than the quota — the declared ceiling
 *      `FALLBACK_QUOTA_BYTES` answers instead, so the app is never blind and
 *      never divides by a number that means nothing.
 *   2. **Pressure is a threshold, not a trend.** Room is short when free bytes
 *      are below `PRESSURE_FREE_BYTES`. Exactly at the threshold is fine; one
 *      byte under is pressure. No sliding window, no clock, no timer.
 *   3. **The eviction order is fixed and ends before the shell.** Runtime cache,
 *      then content generations no current manifest names, then cards by the
 *      store's own policy, then the oldest generation a manifest still names.
 *      The shell is never in the list: a shell that cannot paint is worse than a
 *      card that must be fetched again.
 *   4. **The manifest and learning state are never candidates.** They do not
 *      appear in this module at all, so a sweep cannot name them.
 *
 * This file is pure: no `navigator`, no `caches`, no clock. The manager in
 * `./budgetManager.ts` measures the device and calls in here for the decision,
 * and the tests call the same functions with numbers they choose.
 */

/** The message the worker posts after it stores a content resource. */
export const CONTENT_WRITTEN_MESSAGE = 'MEMORA_CONTENT_WRITTEN';

/** Cache names the service worker owns. Read here, never written here. */
export const SHELL_CACHE_PREFIX = 'memora-v4-shell';
export const RUNTIME_CACHE_PREFIX = 'memora-v4-runtime';
export const MANIFEST_CACHE_NAME = 'memora-v4-manifest';
export const CONTENT_CACHE_PREFIX = 'memora-v4-content-';

/**
 * The declared ceiling, used when the platform cannot answer or answers nonsense.
 *
 * 512 MiB: comfortably above what the app can hold (a 100-card store is well
 * under 1 MB, one shell cache under 6 MB, one content generation under 200 KB),
 * and low enough that a sweep still happens on a device that only has a little
 * room. The number is declared once, here, because a scattered fallback is how
 * two pieces of code end up disagreeing about the same device.
 */
export const FALLBACK_QUOTA_BYTES = 512 * 1024 * 1024;

/**
 * Below this much free room the device is under pressure.
 *
 * 32 MiB is the floor Phase 5 already used to refuse a prefetch, kept on purpose:
 * the manager and the prefetcher must agree on what "short of room" means, so
 * they read one constant. The prefetcher refuses to *add* when it is below the
 * line; the manager takes things *away* when it is below the same line.
 */
export const PRESSURE_FREE_BYTES = 32 * 1024 * 1024;

/** How long a measured room is reused before `estimate()` is asked again. */
export const SAMPLE_TTL_MS = 15_000;

export type RoomSource = 'estimate' | 'fallback';

export type StorageRoom = {
  /** Bytes this origin may use. Never 0: the fallback answers instead. */
  quota: number;
  /** Bytes in use. Never negative, never above `quota`. */
  usage: number;
  /** `quota - usage`, clamped at 0. */
  free: number;
  /** Which number answered: the platform, or the declared ceiling. */
  source: RoomSource;
};

function finite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * Turn whatever `estimate()` answered into a room the rest of the app can trust.
 *
 * Nonsense is not an error: it is a device that will not say, and the declared
 * ceiling says for it. A quota of 0, a missing quota, a negative or infinite
 * number, or a usage above the quota all take the fallback — and the fallback
 * keeps the usage the platform reported when it reported a usable one, so the
 * free number stays honest.
 */
export function storageRoom(estimate: unknown): StorageRoom {
  const value = (estimate ?? null) as { quota?: unknown; usage?: unknown } | null;
  const quota = finite(value?.quota);
  const usage = finite(value?.usage);
  const reportedUsage = usage !== null && usage >= 0 ? usage : 0;

  if (quota === null || quota <= 0 || reportedUsage >= quota) {
    const room = Math.max(0, FALLBACK_QUOTA_BYTES - reportedUsage);
    return { quota: FALLBACK_QUOTA_BYTES, usage: Math.min(reportedUsage, FALLBACK_QUOTA_BYTES), free: room, source: 'fallback' };
  }
  return { quota, usage: reportedUsage, free: quota - reportedUsage, source: 'estimate' };
}

/** True when free room is below the threshold. Exactly at it is not pressure. */
export function underPressure(room: StorageRoom, threshold: number = PRESSURE_FREE_BYTES): boolean {
  return room.free < threshold;
}

/** A content generation cache, as the manager measured it. */
export type Generation = {
  /** Cache name, `memora-v4-content-<pack12>`. */
  cache: string;
  /** Bytes stored in it, summed from the stored responses. */
  bytes: number;
  /** True when the manifest the app answers with names it. */
  referenced: boolean;
  /** When the cache was first seen, so "oldest" is a stable order. */
  firstSeen: number;
};

export type CardStore = {
  /** Cards held now. */
  held: number;
  /** Their bytes on disk, as the store measured them. */
  bytes: number;
  /** Cards that may leave: held, minus the ones this session teaches from. */
  evictable: number;
};

export type SweepInput = {
  room: StorageRoom;
  /** Bytes in the one runtime cache, or 0 when there is none. */
  runtimeBytes: number;
  generations: readonly Generation[];
  cards: CardStore;
  /** Free room to reach before stopping. Defaults to the threshold. */
  targetFree?: number;
};

/**
 * One action of a sweep, in the order it happens.
 *
 * `bytes` is what the manager expects to reclaim, measured before the action, so
 * the plan can be shown and tested without touching a cache.
 */
export type SweepStep =
  | { kind: 'runtime'; bytes: number }
  | { kind: 'stale-generation'; cache: string; bytes: number }
  | { kind: 'cards'; count: number; bytes: number }
  | { kind: 'current-generation'; cache: string; bytes: number };

/**
 * The plan: the steps that bring free room back to the target, in a fixed order.
 *
 * The order never changes and the shell is never a step. When the disk is so
 * full that even the last step cannot reach the target, the plan simply ends —
 * `planExhausted` says so, and the shell is still there.
 */
export function planSweep(input: SweepInput): SweepStep[] {
  const target = input.targetFree ?? PRESSURE_FREE_BYTES;
  if (!underPressure(input.room, target) || target <= 0) return [];

  let short = target - input.room.free;
  const steps: SweepStep[] = [];
  const take = (bytes: number): number => {
    const took = Math.max(0, Math.min(bytes, short));
    short -= took;
    return took;
  };

  // 1. The runtime cache. It holds copies of resources the app can fetch again,
  //    and it is the cheapest thing to lose: no read path depends on it.
  if (input.runtimeBytes > 0) {
    steps.push({ kind: 'runtime', bytes: take(input.runtimeBytes) });
    if (short <= 0) return steps;
  }

  // 2. Content generations no current manifest names. Nothing can read them: a
  //    read only looks in the cache its own manifest named. Oldest first, so the
  //    order is the same on every device and in every test.
  const stale = input.generations
    .filter((generation) => !generation.referenced)
    .sort((a, b) => a.firstSeen - b.firstSeen || a.cache.localeCompare(b.cache));
  for (const generation of stale) {
    steps.push({ kind: 'stale-generation', cache: generation.cache, bytes: take(generation.bytes) });
    if (short <= 0) return steps;
  }

  // 3. Cards, by the store's policy (least recently used, then level, then id),
  //    never a card this session teaches from, never more than are evictable.
  if (input.cards.evictable > 0 && input.cards.bytes > 0) {
    const average = input.cards.bytes / Math.max(1, input.cards.held);
    const wanted = Math.min(input.cards.evictable, Math.ceil(short / Math.max(1, average)));
    steps.push({ kind: 'cards', count: wanted, bytes: take(Math.round(wanted * average)) });
    if (short <= 0) return steps;
  }

  // 4. The oldest generation a manifest still names. An open tab keeps the one
  //    it read; the one before it is only there for a tab that never reloaded.
  const referenced = input.generations
    .filter((generation) => generation.referenced)
    .sort((a, b) => a.firstSeen - b.firstSeen || a.cache.localeCompare(b.cache));
  for (const generation of referenced) {
    steps.push({ kind: 'current-generation', cache: generation.cache, bytes: take(generation.bytes) });
    if (short <= 0) return steps;
  }

  // The shell is not here. Nothing after this point is a candidate: the app keeps
  // its shell and reports that it is out of room.
  return steps;
}

/**
 * The plan for the manual control: free space now, whatever the room is.
 *
 * Same order as a pressure sweep, same exclusions, but it does not stop at a
 * target and it never reaches step 4: a person asking for room is not asking to
 * lose the content generation their open tab is reading. Only what can be
 * rebuilt from the CDN is in this list.
 */
export function planFreeSpace(input: {
  runtimeBytes: number;
  generations: readonly Generation[];
  cards: CardStore;
}): SweepStep[] {
  const steps: SweepStep[] = [];
  if (input.runtimeBytes > 0) steps.push({ kind: 'runtime', bytes: input.runtimeBytes });

  const stale = input.generations
    .filter((generation) => !generation.referenced)
    .sort((a, b) => a.firstSeen - b.firstSeen || a.cache.localeCompare(b.cache));
  for (const generation of stale) {
    steps.push({ kind: 'stale-generation', cache: generation.cache, bytes: generation.bytes });
  }

  if (input.cards.evictable > 0 && input.cards.bytes > 0) {
    const average = input.cards.bytes / Math.max(1, input.cards.held);
    steps.push({
      kind: 'cards',
      count: input.cards.evictable,
      bytes: Math.round(input.cards.evictable * average),
    });
  }
  return steps;
}

/** The counters the offline settings screen will show. Read-only. */
export type BudgetCounters = {
  sweeps: number;
  cardsEvicted: number;
  generationsDropped: number;
  bytesReclaimed: number;
};

export type BudgetReport = BudgetCounters & {
  /** Last measured room, or null before the first measurement. */
  room: StorageRoom | null;
  /** `navigator.storage.persist()` answer, or null when it has not been asked. */
  persisted: boolean | null;
  /** The last plan, for the settings screen and the tests. */
  lastPlan: SweepStep[];
};

export const EMPTY_COUNTERS: BudgetCounters = Object.freeze({
  sweeps: 0,
  cardsEvicted: 0,
  generationsDropped: 0,
  bytesReclaimed: 0,
});

export function freezeReport(report: BudgetReport): BudgetReport {
  return Object.freeze({ ...report, lastPlan: Object.freeze(report.lastPlan.slice()) as SweepStep[] });
}
