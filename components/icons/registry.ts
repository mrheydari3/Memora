/**
 * The icon registry — the one list of every glyph the app can draw.
 *
 * Data only, no React and no drawing: the names live here, the official artwork
 * lives in `phosphor.ts` (generated from `@phosphor-icons/core@2.1.1`), and
 * `components/Icon.tsx` re-exports the two together. Nothing in the app may name
 * a glyph that is not in `ICON_NAMES`: the prop is typed from this list, so a
 * typo is a compile error rather than an empty box at runtime.
 *
 * ## The vocabulary is Phosphor's
 *
 * A name is the meaning, not the shape: `warning` is the warning mark everywhere
 * it appears, and two screens cannot invent two drawings for it. Every name is
 * the official kebab-case name of the Phosphor icon whose artwork is vendored, so
 * a designer can look the name up on phosphoricons.com and see the exact paths
 * this app renders. The old Material-flavoured names (`error-outline`,
 * `local-fire-department`, `expand-more`) are gone: they outlived the font they
 * were copied from and said nothing about what the glyph meant.
 *
 * ## Weights
 *
 * Duotone is the app's default. Compact utilities — the chevrons, the close and
 * add marks, the small arrows, the overflow dots and the search lens — read
 * better at 16px as Regular, so they carry it by default here rather than
 * repeating `weight="regular"` at forty call sites. A call site may still pass
 * `weight` to override: Fill is reserved for an explicit selected, saved or
 * completed state.
 *
 * The dock's five destinations are part of the same list — `DESTINATIONS` is the
 * dock's order, not a second set — so the tab bar, the rail, headers, rows and
 * empty states all draw from one pack.
 */

/** The five destinations, in the dock's order. */
export const DESTINATIONS = ['home', 'learn', 'review', 'practice', 'profile'] as const;

export type DestinationIconName = (typeof DESTINATIONS)[number];

/**
 * Every glyph in the pack, grouped by the job it does.
 *
 * Only artwork the app actually draws is vendored: a name here without a screen
 * that asks for it would be dead weight in the bundle, so the list grows with
 * the product rather than with the catalogue.
 */
export const ICON_NAMES = [
  // Navigation — the five the dock and the rail share, plus the shelves.
  'house',
  'book-open',
  'cards',
  'target',
  'user-circle',
  'book-open-text',
  // Learning and study.
  'brain',
  'sparkle',
  'chart-line-up',
  'chart-bar',
  'calendar-check',
  'lightning',
  'seal-check',
  'bookmark-simple',
  'translate',
  'headphones',
  'speaker-high',
  'keyboard',
  'arrows-left-right',
  'timer',
  'stack',
  // Feedback and outcome.
  'check',
  'check-circle',
  'x-circle',
  'arrow-counter-clockwise',
  'star',
  'flame',
  'trophy',
  'crosshair',
  'clock',
  'play',
  'play-circle',
  // Controls — compact utilities first, so the Regular default reads as one group.
  'magnifying-glass',
  'plus',
  'x',
  'arrow-left',
  'arrow-right',
  'caret-right',
  'caret-down',
  'dots-three-vertical',
  'arrow-u-up-left',
  'arrow-clockwise',
  'arrows-clockwise',
  'clock-counter-clockwise',
  'download-simple',
  'upload-simple',
  'share-network',
  'arrow-square-out',
  'clipboard-text',
  // Settings, device and state.
  'vibrate',
  'hand-tap',
  'speaker-slash',
  'wifi-slash',
  'cloud-slash',
  'database',
  'lock-simple',
  'person-arms-spread',
  'gauge',
  'info',
  'warning',
  'warning-circle',
  'eye',
  'map-trifold',
  'squares-four',
  'quotes',
  'trash',
  'wrench',
  'gear-six',
  'user-sound',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** The three weights the pack carries, in the order the app prefers them. */
export const ICON_WEIGHTS = ['duotone', 'regular', 'fill'] as const;

export type IconWeight = (typeof ICON_WEIGHTS)[number];

/**
 * Compact utilities, drawn Regular by default.
 *
 * These are the glyphs that sit at 13–18px inside a control and are read as
 * punctuation rather than as content: a chevron, a dismiss mark, a stepper, a
 * small arrow, the overflow dots, the search lens. A duotone second tone inside
 * a 13px confirmer is noise, so the pack keeps them one tone at rest.
 */
export const UTILITY_ICONS = [
  'magnifying-glass',
  'plus',
  'x',
  'arrow-left',
  'arrow-right',
  'caret-right',
  'caret-down',
  'dots-three-vertical',
  'arrow-u-up-left',
  'arrow-clockwise',
  'arrows-clockwise',
  'clock-counter-clockwise',
] as const satisfies readonly IconName[];

export type UtilityIconName = (typeof UTILITY_ICONS)[number];

const UTILITY_SET: ReadonlySet<string> = new Set(UTILITY_ICONS);

/** The weight a glyph draws at when its call site states none. */
export function defaultWeight(name: IconName): IconWeight {
  return UTILITY_SET.has(name) ? 'regular' : 'duotone';
}

/**
 * Each destination's glyph.
 *
 * The five route ids are navigation identity, not icon names: `/learn` has been
 * `learn` since the first build, and renaming the route to `book-open` would
 * change URLs, motion targets and analytics to say what a picture is. The table
 * is the one place the two vocabularies meet.
 */
export const DESTINATION_ICONS: Record<DestinationIconName, IconName> = {
  home: 'house',
  learn: 'book-open',
  review: 'cards',
  practice: 'target',
  profile: 'user-circle',
};

/** The dock's names are a subset of the pack's, not a parallel list. */
const DESTINATION_SET: ReadonlySet<string> = new Set(DESTINATIONS);

/** True for the five route ids the dock and the rail may draw. */
export function isDestinationName(name: string): name is DestinationIconName {
  return DESTINATION_SET.has(name);
}
