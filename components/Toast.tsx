/**
 * Toast — a short receipt that sits above the dock and leaves on its own
 * (plan §5.8: 48 high, at most two lines, one optional action).
 *
 * Rules (plan §5.7.4): it holds 4 s, enters and leaves in the plan's short
 * duration, never blocks a tap outside its own box, and with reduced motion it
 * appears and disappears at once.
 *
 * The offset is the dock's height plus `space.sm` above the safe area, so the
 * toast is never drawn over a control, and never under the home indicator.
 */
import { useEffect, useRef } from 'react';
import { Animated, Platform, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from './AppText';
import { HapticPressable } from './haptics/HapticPressable';
import { heights, motionScale, radii, roles, shadow, space, tabBar } from '../theme/tokens';
import { timingTo, useReducedMotion, USE_NATIVE_DRIVER } from '../motion';

/** The plan's hold, not a motion duration: 4 s on screen. */
const HOLD_MS = 4_000;

export type ToastProps = {
  message: string;
  /** Called when the toast has left, so the caller can clear its state. */
  onDismiss: () => void;
  /** One action, for example Undo. */
  action?: { label: string; onPress: () => void };
  testID?: string;
};

export function Toast({ message, onDismiss, action, testID = 'toast' }: ToastProps) {
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(reduced ? 1 : 0)).current;

  useEffect(() => {
    let cancelled = false;

    void timingTo(opacity, 1, {
      duration: motionScale.duration.fast,
      reduced,
      nativeDriver: USE_NATIVE_DRIVER,
    });

    const timer = setTimeout(() => {
      void timingTo(opacity, 0, {
        duration: motionScale.duration.exit,
        reduced,
        nativeDriver: USE_NATIVE_DRIVER,
      }).then(() => {
        if (!cancelled) onDismiss();
      });
    }, HOLD_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [onDismiss, opacity, reduced]);

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: space.lg,
        right: space.lg,
        bottom: insets.bottom + tabBar.height + space.sm,
        alignItems: 'center',
        zIndex: 20,
      }}
    >
      <Animated.View
        testID={testID}
        pointerEvents="auto"
        accessibilityRole={action ? undefined : 'alert'}
        aria-live={action ? undefined : 'polite'}
        style={{
          opacity,
          maxWidth: '100%',
          minHeight: heights.fieldTall,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingHorizontal: space.lg,
          paddingVertical: space.sm,
          borderRadius: radii.control,
          backgroundColor: roles.surfaceRaised,
          ...(Platform.OS === 'web' ? ({ boxShadow: shadow.floating } as unknown as object) : null),
        }}
      >
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <AppText variant="bodySm" numberOfLines={2}>
            {message}
          </AppText>
        </View>
        {action ? (
          <HapticPressable
            intent="none"
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            style={{
              minWidth: heights.hit,
              minHeight: heights.hit,
              alignItems: 'flex-end',
              justifyContent: 'center',
            }}
          >
            <AppText variant="bodySm" weight="semibold" tone="accent">
              {action.label}
            </AppText>
          </HapticPressable>
        ) : null}
      </Animated.View>
    </View>
  );
}
