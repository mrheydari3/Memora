/**
 * The session's link to the on-device store — the store's first real caller.
 *
 * On a session it does two things, once per session and once per local day:
 *
 *   1. **seeds** the store with the cards the ranking says the learner needs
 *      next (`rankOfflineCards`), copied from the bundle in the Phase 2 card
 *      shape, so a full 100-card set is on the device before the network is
 *      asked for anything;
 *   2. **reads back** the cards this session shows, and hands them to the screen.
 *
 * The screen renders from those cards when it has them and from the bundle
 * otherwise. Both are the same content — `cardFor` and the build write the same
 * shape, and `selection.test.ts` compares them entry for entry — so nothing
 * visible changes, only the path.
 *
 * Nothing here blocks: the run waits one turn of the event loop, so the first
 * session step paints before the ranking starts; a ranking that throws, a store
 * that cannot open and a write that fails all leave an empty map, and the screen
 * keeps the bundle. The network is not asked for anything here; Phase 5 owns
 * prefetching.
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { grammarFor, findEntry } from './vocabulary';
import { cardFor } from './card';
import type { DeliveredCard } from './delivery';
import { DEFAULT_OFFLINE_TARGET, offlinePriority } from '../memory/policy/offline';
import { createPredictivePolicy, type RankingSnapshot } from './offlinePolicy';
import { contentRepository, setContentPolicy } from './repository';
import { useLearningStore } from '../../store/useLearningStore';
import { useToday } from '../../hooks/useToday';

const DAY_MS = 86_400_000;
const EMPTY: ReadonlyMap<string, DeliveredCard> = new Map();

export type OfflineCards = {
  /** The card this device holds for an id, or null when it holds none. */
  card: (id: string) => DeliveredCard | null;
  /** True once the store answered, even with nothing in it. */
  ready: boolean;
  /** How many ids the last ranking asked for. Zero before the first run. */
  target: number;
};

export function useOfflineCards(options: { target?: number } = {}): OfflineCards {
  const target = options.target ?? DEFAULT_OFFLINE_TARGET;
  const loaded = useLearningStore((store) => store.loaded);
  const sessionId = useLearningStore((store) => store.state.session?.id ?? null);
  // One ranking per local day: the clock ticks for the screens that show a
  // count, but due dates do not need a write every minute.
  const day = Math.floor(useToday() / DAY_MS);
  const [cards, setCards] = useState<ReadonlyMap<string, DeliveredCard>>(EMPTY);
  const [ready, setReady] = useState(false);
  const ranking = useRef<RankingSnapshot | null>(null);

  useEffect(() => {
    if (!loaded) return;
    let alive = true;

    const run = async () => {
      // Read the store's own state at run time: the effect must not re-run on
      // every answer, but the ranking must see the newest due dates.
      const state = useLearningStore.getState().state;
      const wanted = [
        ...new Set((state.session?.steps ?? []).map((step) => step.wordId)),
      ];

      // Yield once: the current step is already on screen, so a rank and a write
      // never land in the same frame as the card the learner is reading.
      await new Promise((resolve) => setTimeout(resolve, 0));

      let selection = null;
      try {
        selection = offlinePriority({ state, now: Date.now(), target });
      } catch {
        // A failed ranking leaves the store as it is; the screen keeps the
        // bundle either way.
        selection = null;
      }

      if (selection) {
        ranking.current = { keep: selection.keep, rank: selection.rank };
        // The store reads this at write time, so a delivered card that the
        // ranking does not want leaves before a card it does.
        setContentPolicy(createPredictivePolicy(() => ranking.current));
        const payload: DeliveredCard[] = [];
        for (const id of selection.ids) {
          const entry = findEntry(id);
          if (entry) payload.push(cardFor(entry, grammarFor(id)));
        }
        if (payload.length > 0) {
          try {
            await contentRepository.put(payload);
          } catch {
            // A failed write keeps whatever the store already held.
          }
        }
      }

      if (wanted.length === 0) {
        if (alive) setReady(true);
        return;
      }
      let stored: Map<string, DeliveredCard> = new Map();
      try {
        stored = await contentRepository.getMany(wanted);
      } catch {
        stored = new Map();
      }
      if (alive) {
        setCards(stored);
        setReady(true);
      }
    };

    void run().catch(() => {
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, [loaded, sessionId, day, target]);

  const card = useCallback((id: string) => cards.get(id) ?? null, [cards]);
  return useMemo(() => ({ card, ready, target }), [card, ready, target]);
}
