/**
 * ActionPill — the one primary action on a screen (plan §5.8: 52 high, full
 * width, label plus an optional icon).
 *
 * It is a pressable, not a second Button: the plan gives the screen's single
 * primary action its own name so a phase can find every one of them. Geometry is
 * a `minHeight`, so a wrapped label at 200 % text grows the control instead of
 * clipping it.
 */
import { ActivityIndicator, Animated, View } from 'react-native';
import { AppText } from './AppText';
import { Icon } from './Icon';
import { HapticPressable } from './haptics/HapticPressable';
import { heights, iconSize, radii, roles, space } from '../theme/tokens';
import { usePressFeedback } from '../motion';

type IconName = React.ComponentProps<typeof Icon>['name'];

export type ActionPillProps = {
  label: string;
  onPress?: () => void;
  icon?: IconName;
  disabled?: boolean;
  /** In-flight: the spinner replaces the icon, the label stays readable. */
  busy?: boolean;
  testID?: string;
};

export function ActionPill({
  label,
  onPress,
  icon,
  disabled = false,
  busy = false,
  testID = 'action-pill',
}: ActionPillProps) {
  const press = usePressFeedback({ scale: 0.98 });
  const inactive = disabled || busy;

  return (
    <Animated.View style={[press.style, { width: '100%', maxWidth: '100%' }]}>
      <HapticPressable
        testID={testID}
        intent="action.activate"
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={inactive}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: inactive, busy }}
        aria-disabled={inactive}
        style={{
          minHeight: heights.button,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.xs,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
          borderRadius: radii.control,
          backgroundColor: disabled ? roles.control : roles.accent,
          maxWidth: '100%',
        }}
      >
        {busy ? (
          <ActivityIndicator color={roles.onAccent} />
        ) : icon ? (
          <Icon name={icon} size={iconSize.lg} color={roles.onAccent} />
        ) : null}
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <AppText variant="body" weight="semibold" tone="onAccent" style={{ textAlign: 'center' }}>
            {label}
          </AppText>
        </View>
      </HapticPressable>
    </Animated.View>
  );
}
