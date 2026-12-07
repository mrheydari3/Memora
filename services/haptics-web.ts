/**
 * The iOS web haptic layer — detection, and one rollout knob.
 *
 * iOS Safari and an installed web app expose no haptics API at all: the Web
 * Vibration API is absent, and `expo-haptics` only exists in the native shell.
 * So `services/haptics.ts` has never had anything to fire there, which is why
 * every button in Memora has been silent on the phone while the code looked
 * correct.
 *
 * The interaction WebKit still turns into a Taptic Engine tick is a native HTML
 * switch — `<input type="checkbox" switch>`. Toggling it plays the system's own
 * switch feedback, and a trusted tap on a `<label>` bound to it does the same.
 * `components/haptics/NativeSwitchOverlay.tsx` puts such a switch under the
 * finger of a real button; this module decides whether that layer may exist.
 *
 * The layer is one more path to hardware, not a second haptic policy: it never
 * touches the user's preference, never bypasses it, and produces the same one
 * tick per intentional press that the semantic engine asks an Android phone for.
 *
 * Everything here is pure, so the decision matrix is unit-tested in Node.
 */

/** The subset of `navigator` the decision needs. Injectable for tests. */
export type WebHapticProbe = {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
};

/**
 * How far the switch layer is allowed to reach.
 *
 * `all` — every button on every iOS browser and installed web app. This is what
 * ships: the owner confirmed the ticks on his iPhone in Safari and from the
 * installed icon, on the real primitives, before this flip.
 *
 * `lab` — only inside the Haptic Lab. Kept as a value because the lab route and
 * its tests still pin that state; narrowing the rollout back to it is a one-word
 * edit here, and nothing else changes.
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
  probe: WebHapticProbe;
  /** The user's stored preference. `false` must silence the layer entirely. */
  hapticsEnabled: boolean;
  /** True only inside the Haptic Lab route. */
  inLab: boolean;
  rollout?: 'lab' | 'all';
};

/**
 * iOS or iPadOS, on the web.
 *
 * iPadOS 13 and later report a desktop Safari user agent, so the UA alone is not
 * enough there; a real Mac reports no touch points, which separates the two.
 */
export function isIosWeb(probe: WebHapticProbe): boolean {
  const ua = probe.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return probe.platform === 'MacIntel' && (probe.maxTouchPoints ?? 0) > 1;
}

/**
 * Whether the native switch overlay may be mounted for this press.
 *
 * Order matters: a native platform never mounts it (it has the real Taptic
 * Engine through `expo-haptics`), and a user who turned haptics off never gets
 * it, whatever the rollout says.
 */
export function decideSwitchLayer({
  platform,
  probe,
  hapticsEnabled,
  inLab,
  rollout = HAPTIC_SWITCH_ROLLOUT,
}: SwitchLayerInput): SwitchLayerDecision {
  if (platform !== 'web') return { active: false, reason: 'native-platform' };
  if (!isIosWeb(probe)) return { active: false, reason: 'not-ios-web' };
  if (!hapticsEnabled) return { active: false, reason: 'preference-off' };
  if (rollout === 'lab' && !inLab) return { active: false, reason: 'awaiting-validation' };
  return { active: true, reason: 'active' };
}

/** Reads the live document; safe to call where there is no `navigator`. */
export function currentWebHapticProbe(): WebHapticProbe {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { platform?: string; maxTouchPoints?: number };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
  };
}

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
