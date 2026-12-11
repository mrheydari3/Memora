import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { colors, fills, heights, iconSize, radii } from '../theme/tokens';
import { springTo, usePressFeedback } from '../motion';
import { HapticPressable } from './haptics/HapticPressable';

type ChipProps = {
  label: string;
  /** A glyph before the label; with no label the pill holds just the icon. */
  icon?: React.ComponentProps<typeof Icon>['name'];
  /** A colour swatch before the label, e.g. the card-colour filter. */
  dot?: string;
  /**
   * Longer, self-explanatory name for assistive tech ("Folder German A2").
   * Must contain the visible label, or it contradicts the screen (WCAG 2.5.3).
   */
  accessibilityLabel?: string;
  active: boolean;
  onPress: () => void;
  /**
   * filter = a filled accent pill when selected (library categories);
   * select = a hairline pill with an accent rim when selected (deck picker).
   */
  variant?: 'filter' | 'select';
  /**
   * A trigger that opens a chooser rather than a toggle. It keeps the active
   * fill, but must not announce itself as a pressed toggle: the value belongs
   * to the menu it opens, not to the button.
   */
  menu?: boolean;
  /**
   * A one- or two-character label (a CEFR level, a single letter) keeps the
   * 44px target but not the 72px readable-pill width: a row of six such chips
   * has to fit one phone line. Labelled chips keep the wider floor.
   */
  compact?: boolean;
  /**
   * A phone trims the pill's side padding and drops the 72px floor for a
   * labelled chip, so a group of four can still hold one line at 320. The press
   * box keeps its 44px height.
   */
  dense?: boolean;
};

/**
 * Chip — the one pill-shaped choice in the app. Two appearances only: a filter
 * that fills with the accent when on, and a selector that tints with it.
 *
 * No outline on either: selection is the fill behind the label. The pill dips
 * under a finger, both on the native driver and skipped under reduce-motion.
 */
export function Chip({
  label,
  icon,
  dot,
  accessibilityLabel,
  active,
  onPress,
  variant = 'filter',
  menu = false,
  compact = false,
  dense = false,
}: ChipProps) {
  const press = usePressFeedback({ scale: 0.94 });
  const filled = variant === 'filter' && active;
  const rimmed = variant === 'select' && active;
  const fill = useRef(new Animated.Value(filled ? 1 : 0)).current;

  useEffect(() => {
    springTo(fill, filled ? 1 : 0);
  }, [filled, fill]);

  return (
    <Animated.View style={press.style}>
      <HapticPressable
        // A chooser announces an opening sheet; a filter announces its new
        // state. One intent per press, resolved by the shared layer. The sheet
        // itself stays silent, so this is the only cue the press produces.
        intent={menu ? 'chooser.open' : 'filter.toggle'}
        className="overflow-hidden rounded-full px-4"
        // A chip used to draw 36px; the pill keeps its shape but the press box
        // is 44px tall, which is what WCAG 2.5.8 and a thumb ask for.
        style={{
          backgroundColor: rimmed ? colors.accentActive : fills.tile,
          minHeight: heights.hit,
          // A phone narrows the pill without shortening the press box: the two
          // filter groups have to hold one row each at 320.
          ...(dense ? { paddingHorizontal: 6 } : null),
          // A short label such as "All" would otherwise collapse into a
          // circle beside the wider "Due" and the sort trigger. Keep every
          // labelled chip a readable pill in the same control family — except
          // on a phone, where the labelled chips drop that floor to 44 so a
          // group of four still holds one line.
          minWidth: dense ? heights.hit : compact || !label ? heights.hit : 72,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
        }}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityState={menu ? undefined : { selected: active }}
        /*
         * `aria-pressed`, not only `accessibilityState`: react-native-web does
         * not expose `selected` on a button, so a screen reader could not tell
         * which filter was on ("Bio" and "Chimi" read identically). A menu
         * trigger opts out; its current value is already in the label.
         */
        aria-pressed={menu ? undefined : active}
        accessibilityLabel={accessibilityLabel ?? label}
      >
        {variant === 'filter' && (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: colors.primary,
              opacity: fill,
              transform: [
                { scale: fill.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
              ],
            }}
          />
        )}
        {dot && (
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: radii.pill,
              marginRight: 6,
              backgroundColor: dot,
            }}
          />
        )}
        {icon && (
          <Icon
            name={icon}
            size={iconSize.sm}
            color={filled ? colors.onPrimary : active ? colors.primary : colors.onSurfaceVariant}
          />
        )}
        {label ? (
          <AppText
            variant="bodySm"
            weight={variant === 'select' ? 'medium' : 'semibold'}
            tone={filled ? 'onAccent' : active ? 'accent' : 'muted'}
            numberOfLines={1}
            style={icon ? { marginLeft: 6 } : undefined}
          >
            {label}
          </AppText>
        ) : null}
      </HapticPressable>
    </Animated.View>
  );
}
