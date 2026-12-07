/**
 * The visual motion channel — per-target controllers, never a global subscription.
 *
 * An animated icon registers one controller under its own local target and
 * unregisters on unmount. A delivered event looks up only that target, so a press
 * on the Home tab cannot re-render the Review icon, and there is no document-wide
 * listener that every control subscribes to.
 *
 * A controller is optional in both directions: no controller for a target is a
 * normal state (a static fallback is rendering), and it is not a failure. The
 * registry is bounded by unmount rather than by a timer, which is why every
 * registration returns its own disposer.
 */
import type { InteractionEvent, InteractionOutcome, MotionRecipe } from '../contract';
import { INTERACTION_PRESETS } from '../contract';
import type { ChannelDecision, SuppressionReason } from '../policy';
import type { DispatchStatus } from '../diagnostics';

export type MotionPlay = {
  recipe: MotionRecipe;
  outcome: InteractionOutcome | null;
};

export type MotionController = {
  /** Start the one-shot animation for this event. Must be idempotent per frame. */
  play: (input: MotionPlay) => void;
  /** Jump to the stable end state, stopping anything in flight. */
  settle: () => void;
  /** Stop and return to the resting state (a cancelled press). */
  cancel: () => void;
};

export type MotionDelivery = {
  status: DispatchStatus;
  reason: SuppressionReason | null;
  /** How many controllers this event actually reached. */
  targets: number;
};

export type MotionChannel = {
  register: (target: string, controller: MotionController) => () => void;
  deliver: (event: InteractionEvent, decision: ChannelDecision) => MotionDelivery;
  /** Settle every registered controller; used when the route is cleaned up. */
  settleAll: () => void;
  size: () => number;
};

export function createMotionChannel(): MotionChannel {
  const controllers = new Map<string, Set<MotionController>>();

  return {
    register(target, controller) {
      const existing = controllers.get(target);
      if (existing) existing.add(controller);
      else controllers.set(target, new Set([controller]));

      return () => {
        const set = controllers.get(target);
        if (!set) return;
        set.delete(controller);
        // Drop the empty set so a screen that unmounts a hundred rows leaves no
        // keys behind. This is the bound: registration is the only growth path.
        if (set.size === 0) controllers.delete(target);
      };
    },

    deliver(event, decision) {
      const recipe = INTERACTION_PRESETS[event.intent].motion;

      if (decision.status !== 'allowed' || recipe === 'none') {
        return { status: 'suppressed', reason: decision.reason ?? 'intent-silent', targets: 0 };
      }

      const set = controllers.get(event.target);
      if (!set || set.size === 0) {
        // Nothing is listening. A static fallback is a valid answer, not an error.
        return { status: 'suppressed', reason: 'intent-silent', targets: 0 };
      }

      const payload: MotionPlay = { recipe, outcome: event.outcome };
      let reached = 0;
      for (const controller of set) {
        try {
          controller.play(payload);
          reached += 1;
        } catch {
          // One broken controller must not stop the others or the action.
        }
      }

      return reached > 0
        ? { status: 'dispatched', reason: null, targets: reached }
        : { status: 'failed', reason: null, targets: 0 };
    },

    settleAll() {
      for (const set of controllers.values()) {
        for (const controller of set) {
          try {
            controller.settle();
          } catch {
            // A controller that cannot settle is already at its resting state.
          }
        }
      }
    },

    size: () => controllers.size,
  };
}
