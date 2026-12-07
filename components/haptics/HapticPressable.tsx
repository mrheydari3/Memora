/**
 * HapticPressable — the one press primitive that owns the haptic.
 *
 * Before this file, eight components each called `HapticsEngine.selection()`
 * inside their own `onPress`. That scattered the policy across the UI and, more
 * importantly, described a feeeedback the web could not produce: on iOS the
 * engine's only web driver is the Vibration API, which Safari does not have. The
 * app was correct and silent.
 *
 * A press now states its intent once (`haptic="reviewGood"`), and this component
 * decides how that intent reaches hardware:
 *
 *   - web, iOS, layer mounted → the native switch overlay ticks; the semantic
 *     engine stays out of it, so the press feels one tick, not two;
 *   - web, anywhere else        → the semantic engine, exactly as before;
 *   - native iOS / Android      → the same semantic engine, unchanged.
 *
 * It renders a normal `Pressable` and adds nothing else when the layer is off:
 * same role, same name, same focus, same disabled state, same press handlers,
 * same geometry. The overlay is absolutely positioned, so nothing shifts.
 */
import { useCallback, useMemo } from 'react';
import { Platform, Pressable } from 'react-native';
import type { PressableProps } from 'react-native';
import { HapticsEngine } from '../../services/haptics';
import type { HapticEvent } from '../../services/haptics-core';
import {
  HAPTIC_SWITCH_ROLLOUT,
  currentWebHapticProbe,
  decideSwitchLayer,
  type SwitchLayerDecision,
} from '../../services/haptics-web';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useHapticLab } from './HapticLabContext';
import { NativeSwitchOverlay } from './NativeSwitchOverlay';

/** `null` means "action without feedback", not "default feedback". */
export type HapticIntent = HapticEvent | null;

export type HapticPressableProps = Omit<PressableProps, 'onPress' | 'children'> & {
  onPress?: PressableProps['onPress'];
  haptic?: HapticIntent;
  /** Always content, never Pressable's render-prop form: the overlay is a child. */
  children?: React.ReactNode;
  /** Forwarded to the `Pressable`, so focus management keeps working. */
  ref?: React.Ref<React.ComponentRef<typeof Pressable>>;
};

/** The live decision for this press. Exported so the lab can print it. */
export function useHapticSwitchLayer(): SwitchLayerDecision {
  const inLab = useHapticLab();
  // `hapticsEnabled` is read from the store at render time, so flipping the
  // switch in the lab mounts or unmounts the layer on the next press.
  const enabled = useSettingsStore((state) => state.settings.hapticsEnabled !== false);

  return useMemo(
    () =>
      decideSwitchLayer({
        platform: Platform.OS,
        probe: Platform.OS === 'web' ? currentWebHapticProbe() : {},
        hapticsEnabled: enabled,
        inLab,
        rollout: HAPTIC_SWITCH_ROLLOUT,
      }),
    [enabled, inLab]
  );
}

export function HapticPressable({
  haptic = null,
  onPress,
  disabled = false,
  children,
  ref,
  ...rest
}: HapticPressableProps) {
  const layer = useHapticSwitchLayer();

  const handlePress = useCallback<NonNullable<PressableProps['onPress']>>(
    (event) => {
      if (disabled) return;
      // Exactly one feedback path per press. When the switch overlay is mounted
      // the system has already ticked; asking the engine too would be the
      // double buzz this layer exists to avoid.
      if (haptic && !layer.active) HapticsEngine.play(haptic);
      onPress?.(event);
    },
    [disabled, haptic, layer.active, onPress]
  );

  return (
    <Pressable {...rest} ref={ref} disabled={disabled} onPress={handlePress}>
      {children}
      {layer.active && !disabled ? <NativeSwitchOverlay /> : null}
    </Pressable>
  );
}
