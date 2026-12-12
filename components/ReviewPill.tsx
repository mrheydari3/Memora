/**
 * ReviewPill — the due count and the Review action in one control (plan §5.8).
 *
 * Built and tested in Phase 1b, deliberately **not placed**: Today and
 * `/review` wait for the owner's decision on the four-tab layout (plan §2.1).
 *
 * Contract: 44 high minimum, the count is part of the accessible name ("Review
 * 4 due words"), and a count of zero renders nothing rather than an empty pill.
 * The fill is the accent role; the label and count are the on-accent role.
 */
import { Animated } from 'react-native';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { HapticPressable } from './haptics/HapticPressable';
import { heights, iconSize, radii, roles, space } from '../theme/tokens';
import { usePressFeedback } from '../motion';

export type ReviewPillProps = {
  /** Words ready now. Zero hides the control. */
  count: number;
  onPress?: () => void;
  /** The action word; the count follows it. */
  label?: string;
  testID?: string;
};

export function ReviewPill({ count, onPress, label = 'Review', testID = 'review-pill' }: ReviewPillProps) {
  const press = usePressFeedback({ scale: 0.98 });

  if (count <= 0) return null;

  const words = count === 1 ? 'due word' : 'due words';

  return (
    <Animated.View style={[press.style, { maxWidth: '100%' }]}>
      <HapticPressable
        testID={testID}
        intent="action.activate"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        accessibilityRole="button"
        accessibilityLabel={`${label} ${count} ${words}`}
        style={{
          minHeight: heights.hit,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.xs,
          paddingHorizontal: space.lg,
          borderRadius: radii.control,
          backgroundColor: roles.accent,
          maxWidth: '100%',
        }}
      >
        <Icon name="play" size={iconSize.sm} color={roles.onAccent} />
        {/* One text run: axe checks that the visible words are a substring of the
            accessible name, and two sibling runs concatenate without a space. */}
        <AppText variant="bodySm" weight="semibold" tone="onAccent">
          {`${label} ${count}`}
        </AppText>
      </HapticPressable>
    </Animated.View>
  );
}
