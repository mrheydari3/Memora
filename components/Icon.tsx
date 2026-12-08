/**
 * Icon — the app's one icon import.
 *
 * Every glyph the app draws comes from `components/icons/pack.tsx` (official
 * Phosphor artwork, Duotone by default) and every name from
 * `components/icons/registry.ts`; this module is the door in front of them.
 * Screens, header actions, rows, empty states, rating tiles and the dock all
 * import from here, so there is no icon font, no second library and no
 * hand-rolled `<Svg>` in a component: one pack, one source.
 *
 * The alias `Icon` that carried the app through its first year is gone.
 * It named a font that is no longer installed and a set of glyphs that are no
 * longer drawn; keeping it would have let old call sites keep compiling against
 * a family that never existed here.
 */
import { Icon } from './icons/pack';

export { Icon };
export type { IconProps } from './icons/pack';
export type { DestinationIconName, IconName, IconWeight } from './icons/registry';
export {
  DESTINATIONS,
  DESTINATION_ICONS,
  ICON_NAMES,
  ICON_WEIGHTS,
  UTILITY_ICONS,
  defaultWeight,
  isDestinationName,
} from './icons/registry';
