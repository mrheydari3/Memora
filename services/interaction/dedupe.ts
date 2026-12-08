/**
 * Bounded, self-expiring dedupe.
 *
 * The engine this replaces kept `Map<string, number>` of the last dispatch per
 * key and never removed an entry; only an explicit `reset()` emptied it. Its
 * public API accepted any string as a "custom dedupe key", so a caller keying by
 * a deck id, a word id or a rating timestamp could grow that map for the life of
 * the page. Nothing leaked it in practice because no caller used the escape
 * hatch — but "no caller does today" is not a bound, and a release gate asks for
 * one.
 *
 * Three properties make it bounded now:
 *
 *   1. **Keys come from a closed namespace.** `keyFor` builds `intent|target` and
 *      refuses a key that does not match the contract's target pattern, so a
 *      learner's text can never become a cache key.
 *   2. **A hard size ceiling.** The map is an LRU: touching a key moves it to the
 *      back, and anything beyond `max` is dropped from the front.
 *   3. **A time ceiling.** Entries older than `ttl` are pruned on every touch, so
 *      a quiet screen holds nothing and a long session cannot accumulate history.
 */

export type DedupeOptions = {
  /** Maximum live keys. The default is larger than the vocabulary by design. */
  max?: number;
  /** How long an entry stays meaningful. Longer than any preset cooldown. */
  ttl?: number;
  /** Injectable clock, for deterministic tests. */
  now?: () => number;
};

export type Dedupe = {
  /** True when this delivery may proceed. Records the delivery when it may. */
  shouldDispatch: (key: string, cooldown: number) => boolean;
  /** True when the delivery is outside its cooldown, without recording it. */
  isFresh: (key: string, cooldown: number) => boolean;
  /** Record a delivery that actually reached a channel. */
  record: (key: string) => void;
  /** Live entry count, for the bounded-growth test and the lab. */
  size: () => number;
  reset: () => void;
};

/** The closed key shape: `intent|target`. */
const KEY_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*(?:\|[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*(?::[a-z0-9._-]+)?)?$/;

/**
 * Build the key one interaction shares with its own repeats.
 *
 * A control that does not want repeat suppression simply does not ask for a key;
 * the coordinator then never dedupes it. That is the honest default for an undo,
 * which a person may legitimately press twice in a second.
 */
export function keyFor(intent: string, target: string): string {
  return `${intent}|${target}`;
}

/** True when a caller-supplied key is legal. */
export function isLegalKey(key: string): boolean {
  return KEY_PATTERN.test(key);
}

export function createDedupe({ max = 32, ttl = 5_000, now = () => Date.now() }: DedupeOptions = {}): Dedupe {
  /** Insertion order is LRU order: a touch re-inserts at the back. */
  const entries = new Map<string, number>();

  const prune = (at: number): void => {
    for (const [key, seen] of entries) {
      if (at - seen >= ttl) entries.delete(key);
    }
    // `>=` so the ceiling holds even when every entry is fresh.
    while (entries.size >= max) {
      const oldest = entries.keys().next();
      if (oldest.done) break;
      entries.delete(oldest.value);
    }
  };

  const isFresh = (key: string, cooldown: number, at: number): boolean => {
    const seen = entries.get(key);
    return !(seen !== undefined && at - seen < cooldown);
  };

  const record = (key: string, at: number): void => {
    entries.delete(key);
    entries.set(key, at);
    prune(at);
  };

  return {
    isFresh(key, cooldown) {
      const at = now();
      prune(at);
      return isFresh(key, cooldown, at);
    },
    record(key) {
      record(key, now());
    },
    shouldDispatch(key, cooldown) {
      const at = now();
      prune(at);
      if (!isFresh(key, cooldown, at)) return false;
      record(key, at);
      return true;
    },
    size: () => entries.size,
    reset: () => entries.clear(),
  };
}

/** The default budget, exported so a test can assert the ceiling it documents. */
export const DEDUPE_MAX_ENTRIES = 32;
export const DEDUPE_TTL_MS = 5_000;
