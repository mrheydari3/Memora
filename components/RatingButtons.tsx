import { View } from 'react-native';
import { AppText } from './AppText';
import { MaterialIcons } from './Icon';
import { HapticPressable } from './haptics/HapticPressable';
import type { Rating } from '../services/engines/types';
import { colors, fills, iconSize, radii } from '../theme/tokens';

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
 * The glyph is decoration, hidden from assistive tech by `MaterialIcons`.
 */
export const RATING_ICONS: Record<Rating, React.ComponentProps<typeof MaterialIcons>['name']> = {
  1: 'replay',
  2: 'trending-flat',
  3: 'check',
  4: 'bolt',
};

export type RatingPreview = { rating: Rating; label: string };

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
              backgroundColor: pressed ? colors.accentActive : fills.tile,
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
              <MaterialIcons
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
