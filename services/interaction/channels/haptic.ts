/**
 * The haptic channel — the only place a physical cue is asked for.
 *
 * It receives a resolved decision and an event, and does one of four things:
 *
 *   - `switch`  the iOS web overlay owns the cue. This channel calls no hardware
 *               at all; the browser's own native control ticks when the person
 *               presses it. The honest status is `system-managed`, never
 *               `dispatched`, because this code did not dispatch anything.
 *   - `engine`  the semantic engine plays the preset, exactly as it did before
 *               this refactor.
 *   - `none`    nothing is possible here; the status says why.
 *
 * A failure is reported, never thrown: feedback must never interrupt the action
 * it decorates.
 */
import type { HapticEvent } from '../../haptics-core';
import { hapticFor, type InteractionEvent } from '../contract';
import type { ChannelDecision, SuppressionReason } from '../policy';
import type { DispatchStatus } from '../diagnostics';

export type HapticDelivery = {
  status: DispatchStatus;
  reason: SuppressionReason | null;
  owner: string | null;
  /** The preset that was (or would have been) played; null for silence. */
  preset: HapticEvent | null;
};

export type HapticChannelOptions = {
  /** The semantic driver, injected. Returns false when the engine gated it. */
  play: (event: HapticEvent) => boolean;
};

export type HapticChannel = {
  deliver: (event: InteractionEvent, decision: ChannelDecision) => HapticDelivery;
};

export function createHapticChannel({ play }: HapticChannelOptions): HapticChannel {
  return {
    deliver(event, decision) {
      const preset = hapticFor(event.intent, event.target);

      if (decision.status !== 'allowed') {
        return {
          status: decision.status === 'unsupported' ? 'unsupported' : 'suppressed',
          reason: decision.reason,
          owner: decision.owner,
          preset,
        };
      }

      // The overlay is mounted by the press boundary, not driven from here. The
      // person's own press is what toggles the system control.
      if (decision.owner === 'switch') {
        return { status: 'system-managed', reason: null, owner: 'switch', preset };
      }

      if (preset === null) {
        return { status: 'suppressed', reason: 'intent-silent', owner: decision.owner, preset: null };
      }

      try {
        const accepted = play(preset);
        return {
          status: accepted ? 'dispatched' : 'suppressed',
          // A refused dispatch from the engine means its own preference gate said
          // no. The policy already allowed it, so this is a genuine disagreement
          // the lab should show as a suppression rather than as success.
          reason: accepted ? null : 'preference-off',
          owner: decision.owner,
          preset,
        };
      } catch {
        return { status: 'failed', reason: null, owner: decision.owner, preset };
      }
    },
  };
}

/** A channel that does nothing, for tests and for a platform with no hardware. */
export const silentHapticChannel: HapticChannel = {
  deliver: (_event, decision) => ({
    status: decision.status === 'allowed' ? 'system-managed' : 'suppressed',
    reason: decision.reason,
    owner: decision.owner,
    preset: null,
  }),
};
