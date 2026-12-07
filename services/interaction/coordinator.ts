/**
 * The coordinator — one accepted interaction, one canonical event, one cue.
 *
 * This is where the four policy questions the old split could not answer are
 * answered exactly once:
 *
 *   1. **Is this interaction real?** A press that is still down is `pressed` and
 *      reversible; acceptance is a separate, explicit step (`pressed` → `accepted`).
 *   2. **Has it already happened?** Dedupe is keyed on `intent|target` inside a
 *      bounded, self-expiring cache, and it withholds *every* channel together so
 *      a repeat cannot produce half a cue.
 *   3. **May it feedback?** One policy call answers for all three channels.
 *   4. **Did the feedback fail?** Failures are swallowed into a status. Nothing a
 *      channel does can throw into, delay or cancel the command the app performs.
 *
 * What it deliberately does not do: navigate, write storage, rate a card, compute
 * a schedule or read learning data. It has no import path to any of those, which
 * the contract test asserts structurally rather than by convention.
 */
import {
  INTERACTION_PRESETS,
  isLocalTarget,
  isOutcomeIntent,
  type InteractionEvent,
  type InteractionIntent,
  type InteractionModality,
  type InteractionOutcome,
  type InteractionPhase,
} from './contract';
import { createDedupe, keyFor, isLegalKey, type Dedupe } from './dedupe';
import {
  interactionDiagnostics,
  type ChannelReport,
  type Diagnostics,
  type DispatchStatus,
} from './diagnostics';
import {
  resolveChannels,
  type ChannelDecisions,
  type FeedbackPreferences,
  type SuppressionReason,
} from './policy';
import type { HapticCapability } from './capabilities';
import { createHapticChannel, type HapticChannel } from './channels/haptic';
import { createMotionChannel, type MotionChannel } from './channels/motion';
import { createColourChannel, type ColourChannel } from './channels/colour';

export type InteractionEnvironment = {
  capability: HapticCapability;
  preferences: FeedbackPreferences;
};

export type CoordinatorOptions = {
  /** Read at interaction time, so a preference flip applies to the next press. */
  environment: () => InteractionEnvironment;
  haptic?: HapticChannel;
  motion?: MotionChannel;
  colour?: ColourChannel;
  diagnostics?: Diagnostics;
  dedupe?: Dedupe;
  now?: () => number;
};

export type DeliveryInput = {
  intent: InteractionIntent;
  target: string;
  modality: InteractionModality;
  /** Defaults to `accepted`: a completed press of a real control. */
  phase?: Extract<InteractionPhase, 'pressed' | 'accepted'>;
  parentId?: string | null;
  /** The control's own state at this instant; never read from a stale render. */
  disabled?: boolean;
  /** Set false for an action a person may legitimately repeat at once. */
  dedupe?: boolean;
  /** Only outcome intents may carry one, and it must be real. */
  outcome?: InteractionOutcome | null;
};

export type DeliveryResult = {
  event: InteractionEvent;
  decisions: ChannelDecisions;
  channels: { haptic: ChannelReport; motion: ChannelReport; colour: ChannelReport };
  duplicate: boolean;
  /** Set when the event was refused before any channel ran. */
  rejected: 'no-outcome' | 'invalid-transition' | 'invalid-target' | null;
};

export type Coordinator = {
  deliver: (input: DeliveryInput) => DeliveryResult;
  /** Report a real result. Only an outcome intent with a real value proceeds. */
  outcome: (input: {
    intent: Extract<InteractionIntent, `outcome.${string}`>;
    target: string;
    outcome: InteractionOutcome;
    parentId?: string | null;
    modality?: InteractionModality;
  }) => DeliveryResult;
  /** Mark a delivered event as allowed to act; no second cue is emitted. */
  commit: (event: InteractionEvent) => void;
  cancel: (event: InteractionEvent) => void;
  fail: (event: InteractionEvent) => void;
  settle: (event: InteractionEvent) => void;
  /** Test/debug: the bounded dedupe size. */
  dedupeSize: () => number;
  reset: () => void;
};

/** A refused event still has a canonical shape; this is it. */
function refusedEvent(
  id: string,
  input: DeliveryInput,
  at: number,
  permission: 'granted' | 'denied'
): InteractionEvent {
  return {
    id,
    intent: input.intent,
    target: input.target,
    modality: input.modality,
    phase: 'rejected',
    parentId: input.parentId ?? null,
    at,
    outcome: input.outcome ?? null,
    permission,
  };
}

const SUPPRESSED_REPORT: ChannelReport = { status: 'suppressed', reason: null, owner: null };

function refusedResult(event: InteractionEvent, rejected: DeliveryResult['rejected']): DeliveryResult {
  return {
    event,
    decisions: {
      haptic: { status: 'suppressed', reason: null, owner: null },
      motion: { status: 'suppressed', reason: null, owner: null },
      colour: { status: 'suppressed', reason: null, owner: null },
    },
    channels: { haptic: SUPPRESSED_REPORT, motion: SUPPRESSED_REPORT, colour: SUPPRESSED_REPORT },
    duplicate: false,
    rejected,
  };
}

export function createCoordinator({
  environment,
  haptic,
  motion = createMotionChannel(),
  colour = createColourChannel(),
  diagnostics = interactionDiagnostics,
  dedupe = createDedupe(),
  now = () => Date.now(),
}: CoordinatorOptions): Coordinator {
  let sequence = 0;
  const hapticChannel = haptic ?? createHapticChannel({ play: () => false });
  const open = new Map<string, InteractionEvent>();

  const nextId = (): string => `i${(sequence += 1)}`;

  const deliver: Coordinator['deliver'] = (input) => {
    const at = now();
    const env = environment();
    const id = nextId();
    const permission = env.preferences.hapticsEnabled ? 'granted' : 'denied';
    const phase: InteractionPhase = input.phase ?? 'accepted';

    // An outcome may never be asserted by a press: that is the rule that stops a
    // success animation from claiming a correct answer before one exists.
    if (isOutcomeIntent(input.intent) && (input.outcome ?? null) === null) {
      const result = refusedResult(refusedEvent(id, { ...input, phase }, at, permission), 'no-outcome');
      // Refused before any channel ran, so there is nothing to dispatch and
      // nothing to hide: the lab shows the rejection with its reason.
      diagnostics.open({ id, intent: input.intent, target: input.target, modality: input.modality, phase: 'rejected', outcome: null, at, duplicate: false, decisions: result.decisions });
      return result;
    }

    // A target outside the closed namespace would let content into an event.
    if (!isLocalTarget(input.target)) {
      return refusedResult(refusedEvent(id, { ...input, phase }, at, permission), 'invalid-target');
    }

    const event: InteractionEvent = {
      id,
      intent: input.intent,
      target: input.target,
      modality: input.modality,
      phase,
      parentId: input.parentId ?? null,
      at,
      outcome: input.outcome ?? null,
      permission,
    };

    const decisions = resolveChannels({
      intent: input.intent,
      phase,
      disabled: input.disabled ?? false,
      capability: env.capability,
      preferences: env.preferences,
      outcome: input.outcome ?? null,
    });

    const preset = INTERACTION_PRESETS[input.intent];

    // Dedupe withholds the whole cue, not one channel of it. A still-down press
    // is exempt: it emits no cue, so recording it would silence the acceptance
    // that follows a few milliseconds later — the exact opposite of one cue per
    // accepted interaction.
    let duplicate = false;
    if ((input.dedupe ?? true) && preset.cooldown > 0 && phase !== 'pressed') {
      const key = keyFor(input.intent, input.target);
      if (!isLegalKey(key) || !dedupe.shouldDispatch(key, preset.cooldown)) duplicate = true;
    }

    // A press that is still down has not earned a physical cue yet. That is a
    // state of the lifecycle, not a suppression by policy, so it is reported
    // with its own reason instead of being dressed up as "off".
    const hapticReason: SuppressionReason | null = duplicate
      ? 'duplicate'
      : phase === 'pressed' && decisions.haptic.status === 'allowed'
        ? 'press-incomplete'
        : decisions.haptic.reason;

    // A press that is still down has earned nothing yet — not a tick, not a
    // motion and not a colour. Every channel waits for acceptance, otherwise one
    // tap plays the destination animation twice: the icon restarts mid-flight on
    // release, which reads as a stutter rather than as feedback.
    const pressIncomplete = phase === 'pressed';
    const motionReason: SuppressionReason | null = duplicate
      ? 'duplicate'
      : pressIncomplete && decisions.motion.status === 'allowed'
        ? 'press-incomplete'
        : decisions.motion.reason;
    const colourReason: SuppressionReason | null = duplicate
      ? 'duplicate'
      : pressIncomplete && decisions.colour.status === 'allowed'
        ? 'press-incomplete'
        : decisions.colour.reason;

    const channels: DeliveryResult['channels'] = {
      haptic: { status: 'suppressed', reason: hapticReason, owner: decisions.haptic.owner },
      motion: { status: 'suppressed', reason: motionReason, owner: decisions.motion.owner },
      colour: { status: 'suppressed', reason: colourReason, owner: decisions.colour.owner },
    };

    if (!duplicate && !pressIncomplete) {
      const delivery = hapticChannel.deliver(event, decisions.haptic);
      channels.haptic = { status: delivery.status, reason: delivery.reason, owner: delivery.owner };

      const motionDelivery = motion.deliver(event, decisions.motion);
      channels.motion = { status: motionDelivery.status, reason: motionDelivery.reason, owner: null };

      const colourDelivery = colour.deliver(event, decisions.colour);
      channels.colour = { status: colourDelivery.status, reason: colourDelivery.reason, owner: null };
    }

    diagnostics.open({
      id,
      intent: input.intent,
      target: input.target,
      modality: input.modality,
      phase,
      outcome: input.outcome ?? null,
      at,
      duplicate,
      decisions,
    });
    diagnostics.report(id, channels);

    const incremented = {
      accepted: duplicate ? 0 : 1,
      duplicates: duplicate ? 1 : 0,
      hapticsDispatched: channels.haptic.status === 'dispatched' ? 1 : 0,
      hapticsSystemManaged: channels.haptic.status === 'system-managed' ? 1 : 0,
      motionsStarted: channels.motion.status === 'dispatched' ? 1 : 0,
      coloursApplied: channels.colour.status === 'dispatched' ? 1 : 0,
      failures: channels.haptic.status === 'failed' || channels.motion.status === 'failed' ? 1 : 0,
    };
    // Counters are deltas; the diagnostics store accumulates the totals.
    diagnostics.count(incremented);

    if (!duplicate) open.set(id, event);

    return { event, decisions, channels, duplicate, rejected: null };
  };

  const transition = (event: InteractionEvent, phase: InteractionPhase): void => {
    const at = now();
    const live = open.get(event.id);
    if (live) live.phase = phase;
    diagnostics.close(event.id, phase, at);
    if (phase === 'settled' || phase === 'cancelled' || phase === 'failed') open.delete(event.id);
  };

  return {
    deliver,

    outcome(input) {
      return deliver({
        intent: input.intent,
        target: input.target,
        modality: input.modality ?? 'outcome',
        phase: 'accepted',
        parentId: input.parentId ?? null,
        outcome: input.outcome,
        // An outcome is a state change, not a repeated gesture: two identical
        // results in a row (two correct answers) are both real and both useful.
        dedupe: false,
      });
    },

    commit: (event) => transition(event, 'committed'),
    cancel: (event) => transition(event, 'cancelled'),
    fail: (event) => transition(event, 'failed'),
    settle: (event) => transition(event, 'settled'),

    dedupeSize: () => dedupe.size(),
    reset: () => {
      dedupe.reset();
      open.clear();
    },
  };
}

/** The status a lab row shows for a channel that never ran. */
export function statusLabel(status: DispatchStatus): string {
  return status;
}
