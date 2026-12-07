/**
 * Capability detection — what hardware path this build actually has.
 *
 * The previous architecture discovered this inside two different files, which is
 * why a repair lock and a switch layer could disagree about whether feedback was
 * possible. Detection lives here once, is pure, and is injected into the policy.
 *
 * `ios-web-switch` is deliberately named after the technique, not after a promise:
 * iOS exposes no haptics API on the web, and the only path WebKit turns into a
 * Taptic Engine tick is toggling a native switch. Calling this "ios-haptics"
 * would be the kind of claim this engine exists to stop making.
 */

/** The subset of `navigator` detection needs. Injectable for tests. */
export type WebProbe = {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  vibrate?: unknown;
};

export type HapticCapability =
  | 'ios-web-switch'
  | 'android-web-vibration'
  | 'native-ios'
  | 'native-android'
  | 'unsupported';

export type CapabilityInput = {
  /** `Platform.OS`: web, ios or android. */
  platform: string;
  probe?: WebProbe;
};

/**
 * iOS or iPadOS on the web.
 *
 * iPadOS 13 and later report a desktop Safari user agent, so the user agent alone
 * is not enough; a Mac reports no touch points, which separates the two.
 */
export function isIosWeb(probe: WebProbe = {}): boolean {
  const ua = probe.userAgent ?? '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return probe.platform === 'MacIntel' && (probe.maxTouchPoints ?? 0) > 1;
}

/** True when the browser exposes the Vibration API as a function. */
export function hasVibration(probe: WebProbe = {}): boolean {
  return typeof probe.vibrate === 'function';
}

/**
 * The single capability decision.
 *
 * Web is split by browser because the paths are genuinely different: an iPhone
 * can only reach the Taptic Engine through the native switch, while Chromium on
 * Android (and Firefox, and desktop Chromium) reaches a vibration motor through
 * `navigator.vibrate`. A browser with neither is `unsupported`, which is an
 * honest answer and not a failure.
 */
export function detectCapability({ platform, probe = {} }: CapabilityInput): HapticCapability {
  if (platform === 'ios') return 'native-ios';
  if (platform === 'android') return 'native-android';
  if (platform !== 'web') return 'unsupported';

  if (isIosWeb(probe)) return 'ios-web-switch';
  if (hasVibration(probe)) return 'android-web-vibration';
  return 'unsupported';
}

/** Reads the live navigator; safe where there is none (native, Node, SSR). */
export function currentProbe(): WebProbe {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as Navigator & { platform?: string; maxTouchPoints?: number };
  return {
    userAgent: nav.userAgent,
    platform: nav.platform,
    maxTouchPoints: nav.maxTouchPoints,
    vibrate: (nav as Navigator & { vibrate?: unknown }).vibrate,
  };
}

/**
 * Which layer reaches hardware. `switch` is the iOS web overlay, `engine` is the
 * semantic driver (expo-haptics or the Vibration API), `none` is silence.
 */
export type HapticOwner = 'switch' | 'engine' | 'none';

export function ownerFor(capability: HapticCapability): HapticOwner {
  if (capability === 'ios-web-switch') return 'switch';
  if (capability === 'unsupported') return 'none';
  return 'engine';
}

/**
 * The sentence a person reads in the lab. Written once here so the lab, the docs
 * and the report cannot drift apart.
 */
export function describeCapability(capability: HapticCapability): string {
  switch (capability) {
    case 'ios-web-switch':
      return 'iOS web: a native switch under the control is the only path to a system tick.';
    case 'android-web-vibration':
      return 'Android web: the Vibration API drives the motor, through the semantic presets.';
    case 'native-ios':
      return 'Native iOS: expo-haptics reaches the Taptic Engine.';
    case 'native-android':
      return 'Native Android: the semantic Android haptics engine is preferred.';
    case 'unsupported':
      return 'Unsupported: this browser exposes no haptics path, so feedback stays silent.';
  }
}
