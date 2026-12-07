/**
 * Haptic drivers — the platform edge, and nothing else.
 *
 * This file used to hold a second permission path: a module-level
 * `HAPTICS_REPAIR_MODE` lock that suppressed every dispatch on every platform,
 * while `services/haptics-web.ts` separately decided whether the iOS switch layer
 * might exist. Two owners of one question, able to disagree, and every screen that
 * described the state had to read both.
 *
 * The lock is gone. The single authority is `services/interaction/policy.ts`, and
 * this module now only knows how to talk to hardware:
 *
 *   iOS native     → expo-haptics, the Taptic Engine
 *   Android native → expo-haptics' semantic engine where it exists
 *   web            → the Vibration API (never on iOS Safari, which has none)
 *   iOS web        → nothing here; the switch overlay owns that cue
 *
 * `playHaptic` is what the interaction engine's haptic channel calls. The legacy
 * `HapticsEngine` object stays as a deprecated shim until the last consumer is
 * migrated, and the report records when it reaches zero callers.
 *
 * Dispatch is fire-and-forget: a rejected hardware promise can never delay a
 * review, a rating, a game answer or a navigation.
 */
import { Platform } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import {
  createHapticsEngine,
  isHapticsAllowed,
  type AndroidHaptic,
  type HapticEvent,
  type HapticsDriver,
} from './haptics-core';

export type { HapticEvent } from './haptics-core';

/**
 * The same stored preference the interaction policy reads.
 *
 * Kept as the driver's own guard rather than as a second policy: if any code path
 * calls the deprecated shim directly, a learner who turned feedback off must not
 * feel it. The authority on *whether an interaction may feedback* is the policy;
 * this is the last line of the same fence, not a different one.
 */
function hapticsAllowed(): boolean {
  try {
    return isHapticsAllowed(useSettingsStore.getState().settings);
  } catch {
    // A store that is not mounted yet must not silence a first interaction.
    return true;
  }
}

/** The Web Vibration API, guarded: no navigator, no vibrate, no problem. */
function vibrate(pattern: number | number[]): void {
  if (typeof navigator === 'undefined') return;
  const target = navigator as Navigator & { vibrate?: (input: number | number[]) => boolean };
  if (typeof target.vibrate !== 'function') return;
  target.vibrate(pattern);
}

const webDriver: HapticsDriver = { vibrate };

/**
 * The native driver is built once, lazily at module load on native only. On web
 * `expo-haptics` is never required; the Vibration API driver is used instead.
 */
function createNativeDriver(): HapticsDriver {
  // Required rather than imported: this module is also loaded by the web
  // bundle, where the native package has no role.
  const Haptics = require('expo-haptics') as typeof import('expo-haptics');

  const impactStyles = {
    light: Haptics.ImpactFeedbackStyle.Light,
    medium: Haptics.ImpactFeedbackStyle.Medium,
    heavy: Haptics.ImpactFeedbackStyle.Heavy,
    soft: Haptics.ImpactFeedbackStyle.Soft,
    rigid: Haptics.ImpactFeedbackStyle.Rigid,
  } as const;
  const notificationTypes = {
    success: Haptics.NotificationFeedbackType.Success,
    warning: Haptics.NotificationFeedbackType.Warning,
    error: Haptics.NotificationFeedbackType.Error,
  } as const;

  const android =
    Platform.OS === 'android'
      ? (type: AndroidHaptic) => Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics[type])
      : undefined;

  return {
    selection: () => Haptics.selectionAsync(),
    impact: (style) => Haptics.impactAsync(impactStyles[style]),
    notification: (type) => Haptics.notificationAsync(notificationTypes[type]),
    android,
  };
}

const core = createHapticsEngine({
  driver: Platform.OS === 'web' ? webDriver : createNativeDriver(),
  isEnabled: hapticsAllowed,
});

/**
 * Play one semantic preset. This is the interaction engine's only way to hardware.
 * Returns false when the preference withheld it.
 */
export function playHaptic(event: HapticEvent): boolean {
  return core.play(event);
}

/**
 * @deprecated The interaction engine's haptic channel replaced this.
 *
 * Kept only so an un-migrated call site keeps working during the migration. It is
 * removed once the report shows zero consumers; nothing in the app should import
 * it, because a direct call bypasses the intent vocabulary, the lifecycle and the
 * diagnostics the lab reads.
 */
export const HapticsEngine = {
  selection: () => core.play('selection'),
  light: () => core.play('light'),
  medium: () => core.play('medium'),
  heavy: () => core.play('heavy'),

  success: () => core.play('success'),
  error: () => core.play('error'),
  warning: () => core.play('warning'),

  toggleOn: () => core.play('toggleOn'),
  toggleOff: () => core.play('toggleOff'),

  cardFlip: () => core.play('cardFlip'),
  cardTransition: () => core.play('cardTransition'),

  reviewAgain: () => core.play('reviewAgain'),
  reviewHard: () => core.play('reviewHard'),
  reviewGood: () => core.play('reviewGood'),
  reviewEasy: () => core.play('reviewEasy'),

  combo: () => core.play('combo'),
  gameOver: () => core.play('gameOver'),
  achievement: () => core.play('achievement'),

  modalOpen: () => core.play('modalOpen'),
  modalClose: () => core.play('modalClose'),
  navigation: () => core.play('navigation'),
  dragStart: () => core.play('dragStart'),
  dragEnd: () => core.play('dragEnd'),
  actionComplete: () => core.play('actionComplete'),

  /** Test hook. The production app must not need it. */
  reset: () => core.reset(),
};

export type HapticsEngineApi = typeof HapticsEngine;
