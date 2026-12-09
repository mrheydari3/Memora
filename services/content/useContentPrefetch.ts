/**
 * When to prefetch: on an idle first screen, off the critical path, once.
 *
 * The rules Hadi set for Phase 5 are all timing, so they live here and the work
 * lives in `./prefetch.ts`:
 *
 *   - **idle, not first paint.** The run is scheduled with `requestIdleCallback`
 *     when the platform has it (two seconds of slack at most) and with a plain
 *     timer otherwise. The screen has painted, and nothing the learner tapped is
 *     waiting on it.
 *   - **not during a session.** No session may be active when the run is
 *     scheduled or when it starts; a session that begins in the gap cancels it.
 *   - **only when the network allows.** Offline, `saveData`, or a connection the
 *     browser labels `slow-2g` / `2g` means no prefetch at all.
 *   - **never outlive the tab.** The scheduled callback is cancelled on unmount,
 *     and the run checks `alive` between resources, so a tab that closes stops
 *     asking for more.
 *   - **once per page.** A failed run is not retried here: the next cold start is
 *     a fresh attempt. The loader still makes its own one retry per body.
 *
 * Nothing here blocks or reports: the result is a value nobody renders.
 */

'use client';

import { useEffect, useRef } from 'react';

import { prefetchOfflineCards } from './prefetch';
import { contentDelivery } from './delivery';
import { contentRepository } from './repository';
import { useLearningStore } from '../../store/useLearningStore';

/** Longest an idle callback may wait for the browser to go quiet. */
export const PREFETCH_IDLE_MS = 2_000;
/** Fallback delay when `requestIdleCallback` is missing (Safari, native). */
const PREFETCH_TIMER_MS = 1_500;

type Connection = { saveData?: boolean; effectiveType?: string };

function networkAllows(): boolean {
  if (typeof navigator === 'undefined') return false;
  if (navigator.onLine === false) return false;
  const connection = (navigator as Navigator & { connection?: Connection }).connection;
  if (!connection) return true;
  if (connection.saveData === true) return false;
  return connection.effectiveType !== 'slow-2g' && connection.effectiveType !== '2g';
}

export function useContentPrefetch(options: { delayMs?: number } = {}): void {
  const delayMs = options.delayMs ?? PREFETCH_IDLE_MS;
  const loaded = useLearningStore((store) => store.loaded);
  const sessionId = useLearningStore((store) => store.state.session?.id ?? null);
  const started = useRef(false);

  useEffect(() => {
    // A session owns the store while it runs; prefetch waits for a quiet screen.
    if (!loaded || sessionId || started.current) return;
    if (!networkAllows()) return;

    let alive = true;
    started.current = true;

    const run = async () => {
      if (!alive) return;
      const state = useLearningStore.getState().state;
      if (state.session) return;
      // The budget manager is loaded when it is first needed, not with the entry
      // chunk: an idle prefetch is the first thing that needs it.
      const { contentBudget } = await import('./contentBudget');
      const result = await prefetchOfflineCards(state, {
        delivery: contentDelivery,
        repository: contentRepository,
        // The budget manager's measurement, not a second estimate call.
        freeBytes: () => contentBudget.freeBytes(),
        shouldContinue: () => alive,
      });
      // A run that wrote content is the first successful content read: ask to
      // persist once, then let the manager check the room it wrote into.
      if (result.status === 'ready') await contentBudget.afterContentRead();
    };

    let cancel: () => void;
    const idle = globalThis.requestIdleCallback as
      | ((callback: () => void, opts?: { timeout: number }) => number)
      | undefined;
    if (typeof idle === 'function') {
      const handle = idle(() => void run().catch(() => {}), { timeout: delayMs });
      cancel = () => globalThis.cancelIdleCallback?.(handle);
    } else {
      const timer = setTimeout(() => void run().catch(() => {}), Math.min(delayMs, PREFETCH_TIMER_MS));
      cancel = () => clearTimeout(timer);
    }

    return () => {
      alive = false;
      cancel();
    };
  }, [loaded, sessionId, delayMs]);
}
