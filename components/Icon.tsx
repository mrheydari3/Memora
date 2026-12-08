/**
 * Icon — the app's one icon import.
 *
 * Every glyph the app draws comes from `components/icons/pack.tsx` and every
 * name from `components/icons/registry.ts`; this module is the door in front of
 * them. Screens, header actions, rows, empty states, rating tiles and the dock
 * all import from here (or from the pack), so there is no icon font, no second
 * library and no hand-rolled `<Svg>` in a component: one pack, one source.
 *
 * `MaterialIcons` is a legacy alias. The app spent its first year drawing glyphs
 * from the MaterialIcons font, and 23 files still spell the import that way; the
 * alias keeps those call sites on the pack without a rename sweep through code
 * other work is touching. It is the same component — new code should say `Icon`.
 */
import { Icon } from './icons/pack';

export { Icon };
export type { IconProps } from './icons/pack';
export type { DestinationIconName, IconName } from './icons/registry';
export { DESTINATIONS, ICON_NAMES, isDestinationName } from './icons/registry';

/** @deprecated Use `Icon`. Same component; the old name only avoids a rename sweep. */
export { Icon as MaterialIcons };
