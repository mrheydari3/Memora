/**
 * DestinationIcon — the dock's five glyphs, drawn by the one icon pack.
 *
 * Geometry and licence: `@animateicons/react@0.13.0`, `lucide` set, by Avijit Dey
 * (https://github.com/Avijit07x/animateicons, https://animateicons.in), MIT. The
 * paths used to live here; they now live with every other glyph in
 * `components/icons/pack.tsx`, character for character and with the attribution
 * beside them (`docs/interaction-engine/07-licences.md`), so the dock and the
 * rest of the app draw from one place instead of two.
 *
 * What this file still decides is the dock's *tone*, and only its tone: the
 * selected destination takes the accent wash behind the line work, an inactive
 * one a quiet outline wash. Same glyph, same size, same stroke — a colour
 * change, never a size jump, so the bar does not shift when you move between
 * tabs.
 *
 * The glyph itself is decoration: `aria-hidden` keeps it out of the accessible
 * name, and the pressable that contains it owns the name and the role.
 */
import { colors } from '../../theme/tokens';
import { Icon } from './pack';
import type { DestinationIconName } from './registry';

export function DestinationIcon({
  name,
  color,
  size = 24,
  selected = false,
}: {
  name: DestinationIconName;
  /** The caller's tint token; it reaches the strokes, which own no colour. */
  color: string;
  size?: number;
  /** The bar's current destination: accent wash here, quiet wash elsewhere. */
  selected?: boolean;
}) {
  return (
    <Icon
      name={name}
      size={size}
      color={color}
      accent={selected ? colors.accentLine : colors.outlineVariant}
    />
  );
}

export type { DestinationIconName };
