/**
 * The permission policy — the one authority on whether feedback may happen.
 *
 * Before this module there were two independent suppression paths: a module-level
 * `HAPTICS_REPAIR_MODE` lock inside the haptic service, and a switch-layer
 * decision inside the web haptics module that read the preference and a rollout
 * constant. They could disagree — a repair lock with the layer still shipped meant
 * a dead engine and a live overlay — and every screen that wanted to describe the
 * state had to know about both.
 *
 * Here, one function answers for every channel at once. It returns a decision per
 * channel rather than a boolean, because "off", "not this platform" and "this
 * control is deliberately silent" are different facts and the lab has to be able
 * to tell them apart. A channel is never gated again inside a driver.
 *
 * Interaction Engine 1.1.0: there are two channels, not three. The visual motion
 * channel only ever drove the destination icons, and the animated icon mode is
 * gone, so the policy no longer decides anything about motion. Screen and tab
 * motion is owned by `motion/`, which reads the OS preference and the stored
 * Reduce motion setting directly. Haptics and colour are unchanged.
 */
import type { ColourRole, InteractionIntent, InteractionPhase } from './contract';
import { INTERACTION_PRESETS, isOutcomeIntent } from './contract';
import { ownerFor, type HapticCapability, type HapticOwner } from './capabilities';

export type InteractionChannel = 'haptic' | 'colour';

/** Allowed to act, withheld by policy, or genuinely impossible here. */
export type ChannelStatus = 'allowed' | 'suppressed' | 'unsupported';

/**
 * Why feedback did not happen. Every value is a fact the lab can print; none of
 * them is a guess. `duplicate` and `no-outcome` are produced by the coordinator,
 * the rest by this policy.
 */
export type SuppressionReason =
  | 'preference-off'
  | 'intent-silent'
  | 'control-disabled'
  | 'unsupported-platform'
  | 'duplicate'
  | 'no-outcome'
  | 'invalid-transition'
  /** The press is still down: acceptance has not happened yet, so no cue yet. */
  | 'press-incomplete';

export type ChannelDecision = {
  status: ChannelStatus;
  reason: SuppressionReason | null;
  /** Who is responsible for the physical cue, when there is one. */
  owner: HapticOwner | null;
};

export type ChannelDecisions = {
  haptic: ChannelDecision;
  colour: ChannelDecision;
};

/** Preferences as the policy sees them. Haptics is the only one it gates. */
export type FeedbackPreferences = {
  /** The stored haptic preference; absent means enabled (legacy builds). */
  hapticsEnabled: boolean;
};

export type PolicyInput = {
  intent: InteractionIntent;
  phase: InteractionPhase;
  /** The control's own disabled state, read at the moment of the interaction. */
  disabled: boolean;
  capability: HapticCapability;
  preferences: FeedbackPreferences;
  /** An outcome intent without a real outcome is refused before it is built. */
  outcome?: string | null;
};

/**
 * `owner` answers "which layer is responsible right now". `null` means the
 * channel is not tactile at all (colour); `none` means it is tactile but no layer
 * may act, which is the value that makes a withheld overlay explicit instead of
 * merely absent.
 */
const ALLOWED = (owner: HapticOwner | null = null): ChannelDecision => ({
  status: 'allowed',
  reason: null,
  owner,
});

const SUPPRESSED = (reason: SuppressionReason, owner: HapticOwner | null = null): ChannelDecision => ({
  status: 'suppressed',
  reason,
  owner,
});

const UNSUPPORTED = (reason: SuppressionReason): ChannelDecision => ({
  status: 'unsupported',
  reason,
  owner: 'none',
});

/**
 * Resolve every channel for one interaction.
 *
 * Order matters and is intentional:
 *   1. a disabled control cannot feedback, whatever the preferences say;
 *   2. silence is hereditary — `none` (and any intent whose preset has no haptic)
 *      suppresses tactile and visual feedback, because a control that says "act
 *      without feedback" must not get feedback from a lower layer;
 *   3. the haptic preference governs tactile only;
 *   4. capability decides the owner, and an unsupported browser is reported as
 *      unsupported rather than as a suppressed preference.
 *
 * Colour is never gated by a preference: it is information, not decoration. It is
 * only withheld for a disabled control or a silent intent, because a colour that
 * claims an outcome that did not happen would be a lie.
 */
export function resolveChannels(input: PolicyInput): ChannelDecisions {
  const { intent, disabled, capability, preferences } = input;
  const preset = INTERACTION_PRESETS[intent];
  const owner = ownerFor(capability);

  if (disabled) {
    return {
      haptic: SUPPRESSED('control-disabled', 'none'),
      colour: SUPPRESSED('control-disabled'),
    };
  }

  if (intent === 'none') {
    return {
      haptic: SUPPRESSED('intent-silent', 'none'),
      colour: SUPPRESSED('intent-silent'),
    };
  }

  // Tactile: preference, then capability.
  let haptic: ChannelDecision;
  if (preset.haptic === null) {
    haptic = SUPPRESSED('intent-silent', 'none');
  } else if (!preferences.hapticsEnabled) {
    haptic = SUPPRESSED('preference-off', 'none');
  } else if (capability === 'unsupported') {
    haptic = UNSUPPORTED('unsupported-platform');
  } else {
    haptic = ALLOWED(owner);
  }

  // Colour: information. Only a silent intent or a missing role withholds it.
  const colour: ChannelDecision =
    preset.colour === 'none' ? SUPPRESSED('intent-silent') : ALLOWED();

  return { haptic, colour };
}

/** The colour role an intent asks for, or `none`. */
export function colourRoleFor(intent: InteractionIntent): ColourRole {
  return INTERACTION_PRESETS[intent].colour;
}

/**
 * The preference snapshot the policy expects, from whatever the app has stored.
 *
 * Kept here rather than in a React hook so the whole matrix is unit-tested, and
 * so a stored profile written by an older build resolves to today's defaults
 * instead of to `undefined`.
 */
export function normalisePreferences(
  stored: { hapticsEnabled?: boolean } | null | undefined
): FeedbackPreferences {
  return {
    hapticsEnabled: stored?.hapticsEnabled !== false,
  };
}

/** True when the intent would produce a physical cue, before any preference. */
export function hasPhysicalCue(intent: InteractionIntent): boolean {
  return INTERACTION_PRESETS[intent].haptic !== null && !isOutcomeIntent(intent);
}
