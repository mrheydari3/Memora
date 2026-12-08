/**
 * DestinationIcon — the dock's and the rail's five glyphs.
 *
 * The five route ids (`home`, `learn`, `review`, `practice`, `profile`) are
 * navigation identity; `DESTINATION_ICONS` in the registry is the one table that
 * turns them into Phosphor names (`house`, `book-open`, `cards`, `target`,
 * `user-circle`). This adapter adds the dock's tone and nothing else.
 *
 * Tone: the selected destination is the accent front layer over `accentLine`; an
 * inactive one is the muted front layer over `outlineVariant`. Same glyph, same
 * weight, same size — a colour change, never a size jump, so the bar does not
 * shift when you move between tabs.
 *
 * Artwork: Phosphor Icons, `@phosphor-icons/core@2.1.1`, MIT. The paths live in
 * `components/icons/phosphor.ts` with the licence beside them.
 *
 * The glyph itself is decoration: `aria-hidden` keeps it out of the accessible
 * name, and the pressable that contains it owns the name and the role.
 */
import { colors } from '../../theme/tokens';
import { Icon } from './pack';
import { DESTINATION_ICONS, type DestinationIconName } from './registry';

export function DestinationIcon({
  name,
  color,
  size = 24,
  selected = false,
}: {
  name: DestinationIconName;
  /** The caller's tint token; it reaches the front layer, which owns no colour. */
  color: string;
  size?: number;
  /** The bar's current destination: accent wash here, quiet wash elsewhere. */
  selected?: boolean;
}) {
  return (
    <Icon
      name={DESTINATION_ICONS[name]}
      size={size}
      color={color}
      accent={selected ? colors.accentLine : colors.outlineVariant}
    />
  );
}

export { DESTINATION_ICONS };
export type { DestinationIconName };
