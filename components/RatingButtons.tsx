import { View } from 'react-native';
import { AppText } from './AppText';
import { HapticPressable } from './haptics/HapticPressable';
import type { HapticEvent } from '../services/haptics-core';
import type { Rating } from '../services/engines/types';
import { colors, fills, radii } from '../theme/tokens';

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

/** The rating's own semantic event, so the weight follows the answer. */
export const RATING_HAPTICS: Record<Rating, HapticEvent> = {
  1: 'reviewAgain',
  2: 'reviewHard',
  3: 'reviewGood',
  4: 'reviewEasy',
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
            haptic={RATING_HAPTICS[value]}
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
            <AppText variant="bodySm" weight="semibold">
              {RATING_LABELS[value]}
            </AppText>
          </HapticPressable>
        );
      })}
    </View>
  );
}
