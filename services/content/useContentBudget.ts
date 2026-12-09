/**
 * The budget's two event sources, mounted once with the idle Home screen.
 *
 * The manager does not run on boot and has no timer. It runs when content is
 * written, and content is written in two places: the prefetcher in this tab, and
 * the service worker's content generation. The prefetcher calls the manager
 * itself, because it is the code that wrote; this hook subscribes to the worker's
 * message so the other writer reaches the same one caller.
 *
 * It also keeps the protected list current. The session's cards are the ones a
 * pressure sweep may never take, and the list changes as a lesson starts and ends,
 * so it is synced on every session change instead of read once.
 */

'use client';

import { useEffect } from 'react';

import { CONTENT_WRITTEN_MESSAGE } from './budget';
import { useLearningStore } from '../../store/useLearningStore';

export function useContentBudget(): void {
  const session = useLearningStore((store) => store.state.session ?? null);

  // Every card the open lesson can show, protected before the next sweep.
  useEffect(() => {
    const ids = session ? session.steps.map((step) => step.wordId) : [];
    void import('./contentBudget').then((module) => module.setProtectedCards(ids));
  }, [session]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: unknown } | null;
      if (!data || data.type !== CONTENT_WRITTEN_MESSAGE) return;
      // The worker stored a content resource: the same check the prefetcher
      // makes, through the same manager, after the same kind of write. The
      // manager is loaded here, not with the entry chunk.
      void import('./contentBudget').then((module) => module.contentBudget.afterContentWrite());
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);
}
