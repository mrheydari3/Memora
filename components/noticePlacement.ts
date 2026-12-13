/**
 * Where the storage rows are drawn, for the shell and the page to agree on.
 *
 * On a phone a scrolling page draws the rows itself, as the first row of its
 * body, so they take their own room and never cover the page. The shell must
 * then not draw its floating copy. A page cannot reach the shell's props, so it
 * announces the placement here and the shell subscribes.
 *
 * A live session (a `Screen` with `scroll={false}`) draws the row itself, in the
 * one line its dock already reserves for a verdict (5.0.9). An in-flow row in the
 * stage pushed the answer list under the footer, and the floating row covered the
 * last answer; the dock's reserved slot is the one place with room and without
 * covering anything.
 */
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

let drawing = 0;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// Layout timing so the page row and the shell row swap in one commit: an effect
// would leave one frame with two copies, and one frame with none as they clear.
const usePlacementEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** A scrolling page says it draws the rows while it is mounted and focused. */
export function usePageDrawsNotice(active: boolean) {
  usePlacementEffect(() => {
    if (!active) return;
    drawing += 1;
    notify();
    return () => {
      drawing -= 1;
      notify();
    };
  }, [active]);
}

/** True while a page is drawing them, so the shell can stand down. */
export function useNoticeDrawnByPage(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => drawing > 0,
    () => false
  );
}
