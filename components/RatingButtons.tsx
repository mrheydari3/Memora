import { View } from 'react-native';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { HapticPressable } from './haptics/HapticPressable';
import type { Rating } from '../services/engines/types';
import { alpha, colors, grammarColors, iconSize, radii } from '../theme/tokens';

/**
 * The four rating buttons — Again, Hard, Good, Easy.
 *
 * They were four anonymous `Pressable`s inside the session footer, which is why
 * they were the one row of controls in the app with no feedback at all: every
 * other primitive asked the engine, and these asked nothing. Pulling them out
 * gives the row one owner, lets the haptic intent differ per rating (firm for
 * Again, lightest for Good) and lets the Haptic Lab press the real control
 * instead of a replica.
 *
 * Appearance is unchanged: same 56px tile, same fill, same two text steps. The
 * press wash now comes from the pressed state the shared layer already reports.
 */

export const RATING_LABELS: Record<Rating, string> = {
  1: 'Again',
  2: 'Hard',
  3: 'Good',
  4: 'Easy',
};

/**
 * One glyph per rating, from the set the app already uses.
 *
 * They are a second signal, never the only one: the word and the interval are
 * both still on the tile, and the control's accessible name is built from them.
 * The glyph is decoration, hidden from assistive tech by `Icon`.
 */
export const RATING_ICONS: Record<Rating, React.ComponentProps<typeof Icon>['name']> = {
  1: 'arrow-counter-clockwise',
  2: 'lightning',
  3: 'check',
  4: 'star',
};

export type RatingPreview = { rating: Rating; label: string };

/**
 * One quiet tint per rating: Again red, Hard amber, Good green, Easy violet.
 *
 * Each is the palette's own hue at the wash step the app already uses for a
 * state fill (0.12), and one existing step stronger while held (0.14, the
 * "active" step of the accent washes). Nothing here invents a colour: three of
 * the four are the palette's named soft fills, and the violet is the grammar
 * violet at the same wash. Held at 12 % the row still reads as the Nocturne
 * surface — a tint in the ink, not four lit buttons — and the label, the icon
 * and the interval keep their existing tones on top of it.
 */
const RATING_WASH = 0.12;
const RATING_WASH_HELD = 0.14;

const RATING_TINTS: Record<Rating, string> = {
  1: colors.errorSoft,
  2: colors.warningSoft,
  3: colors.successSoft,
  4: alpha(grammarColors.noun, RATING_WASH),
};

const RATING_TINTS_HELD: Record<Rating, string> = {
  1: alpha(colors.error, RATING_WASH_HELD),
  2: alpha(colors.warning, RATING_WASH_HELD),
  3: alpha(colors.success, RATING_WASH_HELD),
  4: alpha(grammarColors.noun, RATING_WASH_HELD),
};

export function RatingButtons({
  previews = [],
  onRate,
  disabled = false,
  testID = 'rating-buttons',
}: {
  /** Next-interval previews, one per rating; a missing one leaves a blank line. */
  previews?: readonly RatingPreview[];
  onRate: (rating: Rating) => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <View testID={testID} style={{ flexDirection: 'row', gap: 8 }}>
      {([1, 2, 3, 4] as Rating[]).map((value) => {
        const preview = previews.find((entry) => entry.rating === value);
        return (
          <HapticPressable
            key={value}
            testID={`${testID}-${value}`}
            // One intent for the family; the target carries which of the four
            // was chosen, and the engine maps that to its calibrated weight
            // (`RATING_HAPTICS` in the interaction contract).
            intent="review.rate"
            target={`rating:${value}`}
            disabled={disabled}
            onPress={() => onRate(value)}
            accessibilityRole="button"
            accessibilityLabel={`${RATING_LABELS[value]}${preview ? `, ${preview.label}` : ''}`}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 56,
              borderRadius: radii.control,
              backgroundColor: pressed ? RATING_TINTS_HELD[value] : RATING_TINTS[value],
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              paddingHorizontal: 4,
            })}
          >
            <AppText variant="caption" tone="tertiary" numberOfLines={1}>
              {preview?.label ?? ''}
            </AppText>
            {/* At 320px four chips leave about 60px each: the icon and label
                have to wrap rather than run past the edge, which the three-width
                sweep reports as clipped text. */}
            <View
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}
            >
              <Icon
                name={RATING_ICONS[value]}
                size={iconSize.sm}
                color={colors.onSurfaceVariant}
              />
              <AppText variant="bodySm" weight="semibold" style={{ flexShrink: 1, textAlign: 'center' }}>
                {RATING_LABELS[value]}
              </AppText>
            </View>
          </HapticPressable>
        );
      })}
    </View>
  );
}
