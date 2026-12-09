/**
 * HapticPressable — the interaction boundary.
 *
 * A press states one intent (`intent="review.rate"`). This component turns it into
 * exactly one canonical interaction event, hands it to the engine, and then runs
 * the app's `onPress`. It is the only place in the UI that asks for feedback, so
 * "who owns the tick for this gesture" has one answer per control.
 *
 * The defect this rewrite removes, at the source:
 *
 *   The old component mounted the iOS switch overlay whenever the layer was
 *   available and the control was not disabled — it never looked at the intent.
 *   `haptic={null}` was documented as "action without feedback", yet the overlay
 *   still mounted and the system still ticked: the already-selected dock tab, and
 *   every action pill that opted out, buzzed on iOS anyway.
 *
 * Now the overlay exists only when the *policy* answers that this intent's haptic
 * owner is the switch. A silent intent resolves to owner `none`, so there is
 * nothing to mount — not a condition that might be forgotten, but a state that
 * cannot be reached.
 *
 * The lifecycle this drives:
 *
 *   pressIn  → `pressed`  (reversible; no physical cue yet)
 *   press    → `accepted` (exactly one cue, then the command)
 *   unmount  → the ref is dropped; the coordinator's dedupe entry expires
 *
 * The command runs after the cue is *requested*, never after it completes: the
 * engine's dispatch is fire-and-forget, so a device that refuses haptics cannot
 * delay or cancel a navigation, a rating or a save.
 */
import { useCallback, useId, useMemo, useRef } from 'react';
import { Platform, Pressable } from 'react-native';
import type { PressableProps } from 'react-native';
import type { InteractionIntent } from '../../services/interaction/contract';
import { modalityFromPointer } from '../../services/interaction/contract';
import { deliverInteraction, shouldMountSwitch } from '../../services/interaction-runtime';
import { useSettingsStore } from '../../store/useSettingsStore';
import { useHapticLab } from './HapticLabContext';
import { NativeSwitchOverlay } from './NativeSwitchOverlay';
import {
  HAPTIC_SWITCH_ROLLOUT,
  currentWebHapticProbe,
  decideSwitchLayer,
  type SwitchLayerDecision,
} from '../../services/haptics-web';

export type InteractionPressableProps = Omit<PressableProps, 'onPress' | 'onLongPress' | 'children'> & {
  /** The one thing this control does. `none` is a real, silent choice. */
  intent?: InteractionIntent;
  /**
   * A local identifier from a closed namespace (`tab:home`, `rating:3`). Defaults
   * to a stable per-instance id, which makes dedupe mean "this control again"
   * without ever putting content into an event.
   */
  target?: string;
  onPress?: PressableProps['onPress'];
  /**
   * The control's own held second action, asked first on release.
   *
   * A hold that fired, or one a scroll abandoned, calls this and the press is
   * swallowed: the control never runs its tap behaviour as well. The gesture
   * itself belongs to the caller (`useLongPress`), because only the caller owns
   * the animated node its settle can be drawn on.
   */
  pressGuard?: () => boolean;
  /** Always content, never Pressable's render-prop form: the overlay is a child. */
  children?: React.ReactNode;
  /** Forwarded to the `Pressable`, so focus management keeps working. */
  ref?: React.Ref<React.ComponentRef<typeof Pressable>>;
};

/**
 * The environment-level layer decision, as the lab prints it.
 *
 * This answers "may this build mount the overlay at all". It is not the per-press
 * answer — that is `shouldMountSwitch(intent)`, which also consults the intent.
 */
export function useHapticSwitchLayer(): SwitchLayerDecision {
  const inLab = useHapticLab();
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

/** A pointer's own description of how it arrived, if the platform supplies one. */
function readPointer(event: unknown): { pointerType?: string; detail?: number } {
  const native = (event as { nativeEvent?: { pointerType?: string; detail?: number } } | null)?.nativeEvent;
  return { pointerType: native?.pointerType, detail: native?.detail };
}

export function HapticPressable({
  intent = 'none',
  target,
  onPress,
  onPressIn,
  pressGuard,
  disabled = false,
  children,
  ref,
  ...rest
}: InteractionPressableProps) {
  // Re-render on a preference flip so the overlay appears or disappears on the
  // next press rather than on the next reload. This is the only subscription on
  // the boundary: the layer decision below is per press, not per render.
  const hapticsEnabled = useSettingsStore((state) => state.settings.hapticsEnabled !== false);

  // Stable, instance-local, and legal in the contract's closed namespace. A
  // control that repeated itself is deduped; two different controls never are.
  const generated = useId().toLowerCase().replace(/[^a-z0-9]/g, '');
  const localTarget = target ?? `control:${generated || 'x'}`;

  const pressedId = useRef<string | null>(null);

  const handlePressIn = useCallback<NonNullable<PressableProps['onPressIn']>>(
    (event) => {
      // The control's own press feedback runs first, on the frame of the press,
      // exactly as it did when Pressable's handler was the only one. The engine's
      // bookkeeping follows it: feedback must never delay the visual response.
      onPressIn?.(event);
      if (disabled) return;
      const pointer = readPointer(event);
      const result = deliverInteraction({
        intent,
        target: localTarget,
        modality: modalityFromPointer({ ...pointer, platform: Platform.OS }),
        phase: 'pressed',
        dedupe: false,
      });
      pressedId.current = result.rejected ? null : result.event.id;
    },
    [disabled, intent, localTarget, onPressIn]
  );

  const handlePress = useCallback<NonNullable<PressableProps['onPress']>>(
    (event) => {
      if (disabled) return;
      // A hold that fired already did this control's job, and one abandoned by
      // a scroll must not act as a tap on the row the person was scrolling past.
      if (pressGuard?.()) return;
      const pointer = readPointer(event);
      deliverInteraction({
        intent,
        target: localTarget,
        modality: modalityFromPointer({ ...pointer, platform: Platform.OS }),
        phase: 'accepted',
        parentId: pressedId.current,
        disabled,
      });
      pressedId.current = null;
      onPress?.(event);
    },
    [disabled, intent, localTarget, onPress, pressGuard]
  );

  // The one thing the old component got wrong: the overlay is a consequence of
  // the intent's resolved owner, never of the layer's mere availability.
  //
  // Memoised because this runs on every render of every control: resolving the
  // capability and the policy is a pure function of these three values, and a
  // screen that re-renders forty rows must not re-resolve them forty times.
  const mountOverlay = useMemo(
    () =>
      Platform.OS === 'web' && hapticsEnabled && !disabled && shouldMountSwitch(intent, disabled),
    [hapticsEnabled, disabled, intent]
  );

  return (
    <Pressable
      {...rest}
      ref={ref}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPress={handlePress}
    >
      {children}
      {mountOverlay ? <NativeSwitchOverlay /> : null}
    </Pressable>
  );
}
