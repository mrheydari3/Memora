import { View, useWindowDimensions } from 'react-native';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { HapticPressable } from './haptics/HapticPressable';
import { useTextScale } from '../hooks/useTextScale';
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
 * 5.0 adds the second layout the row always needed (B8). Four tiles across a
 * 280 px column give each one 56 px of inner width, which is narrower than a
 * single word at 200 % text; the interval then truncates and the row grows past
 * the slot the dock reserved for it. So at large text, or on a narrower column,
 * the row becomes 2 × 2: the same four controls, twice the width each, one line
 * per label and one line per interval. The accessible name carries the interval
 * in both layouts, so a screen reader never depends on the visible line.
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

/** Below this width four tiles cannot hold one word at a 100 % text size. */
export const RATING_ROW_MIN_WIDTH = 340;
export const RATING_GAP = 8;
/** 56 px: the height the dock has always reserved for the single action. */
export const RATING_TILE_HEIGHT = 56;
/** 84 px: two lines of 200 % text, so the tile grows for the words, not the box. */
export const RATING_TILE_HEIGHT_LARGE = 84;

/**
 * How the four tiles are arranged, and how much room the dock must reserve.
 *
 * The session asks this before the card is revealed, so the note above the row
 * keeps its position when "Show answer" turns into four ratings: the slot is
 * reserved for the grid that is coming, not for the button that is there.
 */
export function ratingLayout(width: number, largeText: boolean) {
  const stacked = largeText || width < RATING_ROW_MIN_WIDTH;
  return {
    stacked,
    tileHeight: stacked ? RATING_TILE_HEIGHT_LARGE : RATING_TILE_HEIGHT,
    reserved: stacked
      ? RATING_TILE_HEIGHT_LARGE * 2 + RATING_GAP
      : RATING_TILE_HEIGHT,
  };
}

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
  const { width } = useWindowDimensions();
  const { largeText } = useTextScale();
  const layout = ratingLayout(width, largeText);

  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        flexWrap: layout.stacked ? 'wrap' : 'nowrap',
        gap: RATING_GAP,
      }}
    >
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
              // Four across share the row; 2 × 2 lets each tile grow to half of
              // it, which is the whole point of the second layout.
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: layout.stacked ? '40%' : 0,
              minHeight: layout.tileHeight,
              borderRadius: radii.control,
              backgroundColor: pressed ? RATING_TINTS_HELD[value] : RATING_TINTS[value],
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              paddingHorizontal: 4,
              paddingVertical: 6,
            })}
          >
            <AppText variant="caption" tone="tertiary">
              {preview?.label ?? ''}
            </AppText>
            {/* No clamp on either line: a label that cannot fit is a layout the
                tile has to grow for, never a word with an ellipsis in it. */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                justifyContent: 'center',
                maxWidth: '100%',
              }}
            >
              <Icon
                name={RATING_ICONS[value]}
                size={iconSize.sm}
                color={colors.onSurfaceVariant}
              />
              <AppText
                testID={`${testID}-${value}-label`}
                variant="bodySm"
                weight="semibold"
                style={{ flexShrink: 1, textAlign: 'center' }}
              >
                {RATING_LABELS[value]}
              </AppText>
            </View>
          </HapticPressable>
        );
      })}
    </View>
  );
}
