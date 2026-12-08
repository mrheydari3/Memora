/**
 * The icon registry — the one list of every glyph the app can draw.
 *
 * Data only, no React and no drawing: the names live here, the artwork lives in
 * `pack.tsx`, and `components/Icon.tsx` re-exports the two together. Nothing in
 * the app may name a glyph that is not in `ICON_NAMES`: the prop is typed from
 * this list, so a typo is a compile error rather than an empty box at runtime.
 *
 * The dock's five destinations are part of the same list — `DESTINATIONS` is the
 * dock's order, not a second set — so the tab bar, the rail, headers, rows and
 * empty states all draw from one pack.
 */

/** The five destinations, in the dock's order. */
export const DESTINATIONS = ['home', 'learn', 'review', 'practice', 'profile'] as const;

export type DestinationIconName = (typeof DESTINATIONS)[number];

/**
 * Every glyph in the pack, in the order the file draws them.
 *
 * A name is the meaning, not the shape: `warning` is the warning mark everywhere
 * it appears, and two screens cannot invent two drawings for it.
 */
export const ICON_NAMES = [
  // Destinations — the five the dock and the rail share.
  'home',
  'learn',
  'review',
  'practice',
  'profile',
  // Marks a person reads in one glance.
  'check',
  'check-circle',
  'close',
  'clear',
  'add',
  'chevron-right',
  'more-vert',
  'arrow-back',
  'arrow-forward',
  'expand-more',
  'undo',
  'refresh',
  'update',
  'replay',
  'history',
  'schedule',
  // Finding and moving.
  'search',
  'search-off',
  'map',
  'open-in-browser',
  'ios-share',
  'download',
  'download-done',
  'upload',
  // State and meaning.
  'error-outline',
  'warning',
  'info-outline',
  'cloud-off',
  'wifi-off',
  'lock-outline',
  'visibility',
  // Learning and study.
  'star',
  'bookmark',
  'bookmark-border',
  'local-fire-department',
  'emoji-events',
  'auto-awesome',
  'insights',
  'query-stats',
  'play-arrow',
  'play-circle-outline',
  'task-alt',
  'assignment',
  'translate',
  'hearing',
  'volume-up',
  'volume-off',
  'record-voice-over',
  'touch-app',
  'accessibility',
  'vibration',
  'speed',
  'bolt',
  'swap-horiz',
  'keyboard',
  'grid-view',
  'format-quote',
  'trending-flat',
  'layers',
  'menu-book',
  'track-changes',
  // Device and scheduling.
  'settings',
  'memory',
  'storage',
  'auto-delete',
  'sync',
  'healing',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** The dock's names are a subset of the pack's, not a parallel list. */
const DESTINATION_SET: ReadonlySet<string> = new Set(DESTINATIONS);

/** True for the five glyphs the dock and the rail may draw. */
export function isDestinationName(name: string): name is DestinationIconName {
  return DESTINATION_SET.has(name);
}
