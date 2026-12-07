/**
 * The iOS web switch layer — now an adapter, not a second policy.
 *
 * What this module used to do: decide, on its own authority, whether the native
 * switch overlay could exist, by reading the stored preference and a rollout
 * constant. That made it the second of two suppression paths — the haptic service
 * had a repair lock, this file had a preference gate, and neither knew about the
 * other.
 *
 * What it does now: it asks the one policy. The answer is expressed in the same
 * five reasons the lab and the tests already speak, so the switch layer's
 * documented behaviour is unchanged while the decision has exactly one owner.
 *
 * The rollout constant survives because it is not a permission: it is a
 * development scope that narrows where the overlay may mount while a technique is
 * being validated. Production ships `'all'`, and the policy still has to allow the
 * interaction for the overlay to exist at all.
 *
 * About the technique itself: iOS Safari and an installed web app expose no
 * haptics API. The only path WebKit turns into a Taptic Engine tick is toggling a
 * native HTML switch. Everything here is best-effort and is described that way in
 * the docs — it is not an iOS web haptic API, and no test on a laptop can prove a
 * tick.
 */
import { detectCapability, isIosWeb, type WebProbe } from './interaction/capabilities';
import { resolveChannels } from './interaction/policy';

export type { WebProbe } from './interaction/capabilities';

export type { WebProbe as WebHapticProbe } from './interaction/capabilities';

/**
 * How far the switch layer is allowed to reach.
 *
 * `all` — every iOS web press. This is what ships: the owner confirmed the ticks
 * on his iPhone in Safari and from the installed icon.
 *
 * `lab` — only inside the lab, kept because the lab route and its tests still pin
 * that state; narrowing the rollout back to it is a one-word edit here.
 */
export const HAPTIC_SWITCH_ROLLOUT: 'lab' | 'all' = 'all';

/** Why the layer is (or is not) mounted. The lab prints this verbatim. */
export type SwitchLayerReason =
  | 'active'
  | 'native-platform'
  | 'not-ios-web'
  | 'preference-off'
  | 'awaiting-validation';

export type SwitchLayerDecision = { active: boolean; reason: SwitchLayerReason };

export type SwitchLayerInput = {
  platform: string;
  probe: WebProbe;
  /** The user's stored preference. `false` must silence the layer entirely. */
  hapticsEnabled: boolean;
  /** True only inside the lab route. */
  inLab: boolean;
  rollout?: 'lab' | 'all';
};

/**
 * Whether the native switch overlay may be mounted for this press.
 *
 * Order matters: a native platform never mounts it (it has the real Taptic Engine
 * through expo-haptics), a non-iOS browser never mounts it, and a user who turned
 * haptics off never gets it, whatever the rollout says.
 */
export function decideSwitchLayer({
  platform,
  probe,
  hapticsEnabled,
  inLab,
  rollout = HAPTIC_SWITCH_ROLLOUT,
}: SwitchLayerInput): SwitchLayerDecision {
  if (platform !== 'web') return { active: false, reason: 'native-platform' };

  const capability = detectCapability({ platform, probe });
  if (capability !== 'ios-web-switch') return { active: false, reason: 'not-ios-web' };

  // The single authority. Motion preferences are irrelevant to a tactile overlay,
  // so they are passed at their permissive values; the haptic preference is the
  // one this question is about.
  const decisions = resolveChannels({
    intent: 'action.activate',
    phase: 'accepted',
    disabled: false,
    capability,
    preferences: {
      hapticsEnabled,
      animatedIconsEnabled: true,
      motionPreference: 'system',
      osReducedMotion: false,
    },
  });

  if (decisions.haptic.status !== 'allowed') return { active: false, reason: 'preference-off' };
  if (rollout === 'lab' && !inLab) return { active: false, reason: 'awaiting-validation' };
  return { active: true, reason: 'active' };
}

/** Reads the live document; safe to call where there is no `navigator`. */
export function currentWebHapticProbe(): WebProbe {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { platform?: string; maxTouchPoints?: number; vibrate?: unknown };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    vibrate: nav.vibrate,
  };
}

export { isIosWeb };

/**
 * The label a person reads in the lab, so the decision is never a bare `true`.
 * Kept here rather than in the screen: the same words appear in the report.
 */
export function describeSwitchLayer(reason: SwitchLayerReason): string {
  switch (reason) {
    case 'active':
      return 'Switch layer active — taps toggle a native switch under the button.';
    case 'native-platform':
      return 'Native app — the Taptic Engine driver is used instead.';
    case 'not-ios-web':
      return 'Not iOS web — the Vibration API driver is used instead.';
    case 'preference-off':
      return 'Haptic feedback is off in settings — the switch layer is not mounted.';
    case 'awaiting-validation':
      return 'Awaiting physical validation — the switch layer is mounted only in this lab.';
  }
}
