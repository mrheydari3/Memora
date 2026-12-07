/**
 * The interaction runtime — the only place the engine meets the app.
 *
 * The engine in `services/interaction/` is pure by construction: it cannot import
 * the settings store, the learning store, the repository, the router or React
 * Native, and a test asserts that. This module is the composition root that
 * supplies those things, in one direction only:
 *
 *   app → runtime → engine → channels → platform drivers
 *
 * Nothing flows back. A channel cannot navigate, cannot write storage and cannot
 * rate a card, because the engine has no reference to any of those and never gains
 * one here — the wiring below hands the engine a preference snapshot and a haptic
 * player, and nothing else.
 *
 * The coordinator and its channels are singletons so that the diagnostics the lab
 * reads describe the same session the app is running.
 *
 * 1.1.0 removed the visual motion channel, and with it the per-target controller
 * registry the animated destination icons used to fill. Nothing in this module
 * now draws anything: it delivers a haptic decision and a colour name.
 */
import { Platform } from 'react-native';
import { useSettingsStore } from '../store/useSettingsStore';
import { playHaptic } from './haptics';
import {
  createCoordinator,
  createDedupe,
  createHapticChannel,
  createColourChannel,
  detectCapability,
  currentProbe,
  interactionDiagnostics,
  normalisePreferences,
  resolveChannels,
  type DeliveryInput,
  type DeliveryResult,
  type FeedbackPreferences,
  type HapticCapability,
  type InteractionIntent,
} from './interaction';
import type { ChannelDecision } from './interaction';

/**
 * Capability, detected once.
 *
 * The probe cannot change during a session: a browser does not become iOS and a
 * thumb does not add a Taptic Engine. Detecting once also keeps the answer stable
 * while a device is being tested.
 */
let capability: HapticCapability | null = null;

export function interactionCapability(): HapticCapability {
  if (capability === null) {
    capability = detectCapability({
      platform: Platform.OS,
      probe: Platform.OS === 'web' ? currentProbe() : {},
    });
  }
  return capability;
}

/** Test hook: forget the detection (never used by the app). */
export function resetCapabilityForTests(): void {
  capability = null;
}

/**
 * The preference snapshot, read at interaction time.
 *
 * Reading at dispatch time rather than at render time is what makes a preference
 * flip apply to the very next press without a reload, and it is why the policy
 * never sees a stale value.
 */
export function interactionPreferences(): FeedbackPreferences {
  let stored: { hapticsEnabled?: boolean } = {};
  try {
    stored = useSettingsStore.getState().settings;
  } catch {
    // A store that is not mounted yet resolves to today's defaults, which is
    // what an install that predates the field also resolves to.
  }
  return normalisePreferences(stored);
}

/** The one coordinator the app dispatches through. */
export const interactionCoordinator = createCoordinator({
  environment: () => ({ capability: interactionCapability(), preferences: interactionPreferences() }),
  haptic: createHapticChannel({ play: playHaptic }),
  colour: createColourChannel(),
  diagnostics: interactionDiagnostics,
  dedupe: createDedupe(),
});

/** Deliver one interaction. Never throws: feedback must not break the action. */
export function deliverInteraction(
  input: Omit<DeliveryInput, 'modality'> & { modality?: DeliveryInput['modality'] }
): DeliveryResult {
  try {
    return interactionCoordinator.deliver({
      ...input,
      modality: input.modality ?? (Platform.OS === 'web' ? 'mouse' : 'touch'),
    });
  } catch {
    // A refused or failed engine must still leave the caller a canonical result.
    return interactionCoordinator.deliver({
      intent: 'none',
      target: 'runtime',
      modality: input.modality ?? 'touch',
    });
  }
}

/**
 * The haptic decision for one intent, without dispatching anything.
 *
 * The press boundary uses this to decide whether the iOS switch overlay may exist
 * for *this* control. It is the reason a control that declares `none` can never
 * mount a switch: the owner is `none`, not `switch`.
 */
export function hapticDecisionFor(intent: InteractionIntent, disabled = false): ChannelDecision {
  return resolveChannels({
    intent,
    phase: 'accepted',
    disabled,
    capability: interactionCapability(),
    preferences: interactionPreferences(),
  }).haptic;
}

/** True when the native switch overlay should be mounted for this press. */
export function shouldMountSwitch(intent: InteractionIntent, disabled = false): boolean {
  if (disabled) return false;
  return hapticDecisionFor(intent, disabled).owner === 'switch';
}

/** The diagnostics the lab renders. */
export const interactionRecord = interactionDiagnostics;
