/**
 * The store's eviction policy, read from the offline ranking.
 *
 * Moved here with WP-11 from `content/offlineSelection.ts`: the store still owns
 * the cap; this only says which card leaves first, and it reads the one order.
 */

import { leastRecentlyUsed, type EvictionPolicy, type StoredSummary } from './repository';


/** The two fields a policy needs; a snapshot so a re-rank cannot change mid-write. */
export type RankingSnapshot = { keep: ReadonlySet<string>; rank: ReadonlyMap<string, number> };

/**
 * The predictive policy: the store still owns the cap, this only says which card
 * should leave first.
 *
 * A card the ranking does not keep leaves before one it does; among the kept
 * cards the last-ranked leaves first; a tie falls back to the least recently used
 * order, so the result is deterministic even when the ranking has no opinion.
 * When there is no snapshot, when it names nothing, or when the reader throws,
 * the LRU policy answers instead: a failed ranking never blocks a write.
 */
export function createPredictivePolicy(
  read: () => RankingSnapshot | null,
  fallback: EvictionPolicy = leastRecentlyUsed
): EvictionPolicy {
  return {
    name: 'predictive',
    select(entries: readonly StoredSummary[], count: number): string[] {
      if (count <= 0) return [];
      let snapshot: RankingSnapshot | null = null;
      try {
        snapshot = read();
      } catch {
        snapshot = null;
      }
      if (!snapshot || snapshot.keep.size === 0) return fallback.select(entries, count);
      const { keep, rank } = snapshot;
      const order = (entry: StoredSummary): number => rank.get(entry.id) ?? Number.MAX_SAFE_INTEGER;
      return [...entries]
        .sort((a, b) => {
          const keptA = keep.has(a.id) ? 1 : 0;
          const keptB = keep.has(b.id) ? 1 : 0;
          if (keptA !== keptB) return keptA - keptB;
          const rankA = order(a);
          const rankB = order(b);
          if (rankA !== rankB) return rankB - rankA;
          return (
            a.lastUsedAt - b.lastUsedAt ||
            a.level.localeCompare(b.level) ||
            a.id.localeCompare(b.id)
          );
        })
        .slice(0, count)
        .map((entry) => entry.id);
    },
  };
}
