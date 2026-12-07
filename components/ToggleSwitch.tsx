import { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { alpha, colors, fills, heights } from '../theme/tokens';
import { springTo } from '../motion';
import { HapticPressable } from './haptics/HapticPressable';
import type { InteractionIntent } from '../services/interaction/contract';

type ToggleSwitchProps = {
  value: boolean;
  onToggle?: (value: boolean) => void;
  accessibilityLabel?: string;
  /** Locks the control while keeping its state readable to assistive tech. */
  disabled?: boolean;
  /**
   * What this switch changes. A settings row is `setting.toggle`; the haptics
   * preference itself is `preference.change`, so the lab can tell a preference
   * edit from an ordinary setting.
   */
  intent?: InteractionIntent;
};

const KNOB = 20;
/** Track inset (px-0.5 each side) plus the knob: how far the knob may travel. */
const TRAVEL = heights.toggleWidth - KNOB - 4;

/**
 * ToggleSwitch — 46×26 pill. Off is a control fill with a dark rim and a grey
 * knob; on is the accent track with an ink knob.
 *
 * Accessibility: `role="switch"` requires `aria-checked`. react-native-web
 * renders `accessibilityState.checked` for some roles but not for a switch
 * (axe reported "Required ARIA attributes must be provided"), so the state is
 * now passed as an explicit `aria-checked` attribute as well — native still
 * reads `accessibilityState`. The 26px pill sits inside a 44px press box so the
 * target size holds on touch and on the web, where hitSlop is dropped.
 */
export function ToggleSwitch({
  value,
  onToggle,
  accessibilityLabel = 'Toggle',
  disabled = false,
  intent = 'setting.toggle',
}: ToggleSwitchProps) {
  const on = useRef(new Animated.Value(value ? 1 : 0)).current;

  useEffect(() => {
    springTo(on, value ? 1 : 0);
  }, [value, on]);

  return (
    <HapticPressable
      intent={intent}
      style={{
        width: heights.toggleWidth,
        height: heights.hit,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onPress={() => onToggle?.(!value)}
      disabled={disabled}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      aria-checked={value}
      aria-disabled={disabled}
      accessibilityLabel={accessibilityLabel}
    >
      <View
        style={{
          width: heights.toggleWidth,
          height: heights.toggle,
          borderRadius: heights.toggle / 2,
          backgroundColor: fills.control,
          // §10: the off track takes the same dark rim as the segmented rail.
          // The bright outline token read as a white ring on a 46×26 track; at
          // this rim the off track is ~1.5:1 on the pane, and the near-white
          // knob (9.9:1) plus its position carry identification and state.
          borderWidth: value ? 0 : 1,
          borderColor: alpha(colors.outlineSoft, 0.72),
          justifyContent: 'center',
          overflow: 'hidden',
        }}
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            borderRadius: heights.toggle / 2,
            backgroundColor: colors.primary,
            opacity: on,
          }}
        />
        <Animated.View
          style={{
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            marginLeft: 2,
            backgroundColor: colors.onSurfaceVariant,
            transform: [
              {
                translateX: on.interpolate({ inputRange: [0, 1], outputRange: [0, TRAVEL] }),
              },
              { scale: on.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) },
            ],
          }}
        >
          <Animated.View
            style={{
              flex: 1,
              borderRadius: KNOB / 2,
              backgroundColor: colors.onPrimary,
              opacity: on,
            }}
          />
        </Animated.View>
      </View>
    </HapticPressable>
  );
}
