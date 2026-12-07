/**
 * Unified Interaction Engine 1.0.0 — the canonical interaction contract.
 *
 * One accepted interaction produces exactly one `InteractionEvent`. The event is
 * coordination data and nothing else: it names an intent, the local control it
 * belongs to, how it was produced and where it is in its lifecycle. It carries
 * no vocabulary text, no card content, no rating and no learning history, so
 * nothing here can ever be mistaken for evidence or leak into storage.
 *
 * The vocabulary is closed on purpose. Every member below has a caller in this
 * repository (see `docs/interaction-engine/01-interaction-inventory.md`); adding
 * one is a deliberate architectural act that also adds a preset, a motion recipe
 * and a colour role, which the contract test enforces.
 *
 * This module is pure: no React, no platform, no storage. It can be imported by
 * the coordinator, by tests and by a plain Node script.
 */
import type { HapticEvent } from '../haptics-core';

/**
 * The closed intent vocabulary, derived from the real UI surface.
 *
 * Grouped by what the person is doing, because the groups are what the
 * coordinator reasons about: an outcome may never be emitted by a press, a
 * navigation intent never waits for an animation, and `none` is a real,
 * first-class value — "this control actions without feedback" — rather than a
 * missing value that some layer fills in with a guess.
 */
export type InteractionIntent =
  // Actions a person starts, and the end of one.
  | 'action.activate'
  | 'action.complete'
  // Destinations.
  | 'nav.goto'
  | 'nav.back'
  | 'nav.drag.start'
  | 'nav.drag.commit'
  | 'nav.drag.cancel'
  // Surfaces that open and close over the page.
  | 'overlay.open'
  | 'overlay.close'
  // Choices inside a control group.
  | 'filter.toggle'
  | 'chooser.open'
  | 'setting.toggle'
  | 'preference.change'
  // Learning interactions. These drive the scheduler; feedback never does.
  | 'review.rate'
  | 'review.undo'
  | 'answer.select'
  | 'session.start'
  | 'word.save'
  | 'word.remove'
  // Outcomes. Only a real outcome may produce one of these.
  | 'outcome.correct'
  | 'outcome.incorrect'
  | 'outcome.success'
  | 'outcome.warning'
  | 'outcome.error'
  | 'outcome.achievement'
  // Silence, stated deliberately.
  | 'none';

/** Every intent, in declaration order. The test pins the size. */
export const INTERACTION_INTENTS = [
  'action.activate',
  'action.complete',
  'nav.goto',
  'nav.back',
  'nav.drag.start',
  'nav.drag.commit',
  'nav.drag.cancel',
  'overlay.open',
  'overlay.close',
  'filter.toggle',
  'chooser.open',
  'setting.toggle',
  'preference.change',
  'review.rate',
  'review.undo',
  'answer.select',
  'session.start',
  'word.save',
  'word.remove',
  'outcome.correct',
  'outcome.incorrect',
  'outcome.success',
  'outcome.warning',
  'outcome.error',
  'outcome.achievement',
  'none',
] as const satisfies readonly InteractionIntent[];

/**
 * The explicit lifecycle.
 *
 * `pressed` is the reversible part of a press and is allowed to produce no
 * physical cue; `accepted` is the moment the interaction is real, and it gets
 * exactly one cue; `committed` is the point of no return for the action the app
 * performs; `outcome` is where real results arrive; `settled` is the stable end
 * state. The three terminal failures are separate values so a cancelled press, a
 * rejected event and a channel failure never have to be inferred from a boolean.
 */
export type InteractionPhase =
  | 'idle'
  | 'pressed'
  | 'accepted'
  | 'committed'
  | 'outcome'
  | 'settled'
  | 'cancelled'
  | 'rejected'
  | 'failed';

/** How the interaction reached the app. Assistive activation is its own value. */
export type InteractionModality =
  | 'touch'
  | 'mouse'
  | 'keyboard'
  | 'assistive'
  | 'gesture'
  | 'outcome';

/** The real result attached to an outcome, or `neutral` for none yet. */
export type InteractionOutcome =
  | 'neutral'
  | 'correct'
  | 'incorrect'
  | 'success'
  | 'warning'
  | 'error'
  | 'achievement';

/** The feedback permission that was in force when the event was created. */
export type InteractionPermission = 'granted' | 'denied';

/**
 * A canonical interaction event.
 *
 * `id` is monotonic per session (`i1`, `i2`, …) so a parent/child chain is
 * readable in the lab without parsing UUIDs. `target` is a local identifier from
 * a closed namespace — `tab:home`, `rating:3`, `sheet:deck-options` — never a
 * word, a card's text or anything a learner typed.
 */
export type InteractionEvent = {
  id: string;
  intent: InteractionIntent;
  target: string;
  modality: InteractionModality;
  phase: InteractionPhase;
  parentId: string | null;
  /** Monotonic milliseconds from the engine's clock. */
  at: number;
  outcome: InteractionOutcome | null;
  permission: InteractionPermission;
};

/**
 * The motion recipe an intent asks for. `press` is direct manipulation feedback,
 * `destination` is the one-shot nav icon, `outcome` is a result animation and
 * `overlay` is a surface arriving or leaving. The coordinator never plays these
 * itself; the motion channel does, and a missing channel is never an error.
 */
export type MotionRecipe = 'none' | 'press' | 'destination' | 'outcome' | 'overlay';

/** The semantic colour role. A role is a token name, never a hex value. */
export type ColourRole = 'none' | 'neutral' | 'accent' | 'success' | 'warning' | 'error';

/** The static description of one intent. There is one row per intent. */
export type InteractionDescriptor = {
  /** The semantic haptic preset, or null when this intent is deliberately silent. */
  haptic: HapticEvent | null;
  motion: MotionRecipe;
  colour: ColourRole;
  /**
   * True when the intent produces a result. Only an outcome intent may carry an
   * outcome, and an outcome intent may not be emitted by a press.
   */
  outcome: boolean;
  /** How long two identical deliveries compete, in milliseconds. */
  cooldown: number;
  /** Motion priority: 0 direct feedback, 1 outcomes, 2 navigation, 3 decorative. */
  priority: 0 | 1 | 2 | 3;
};

/**
 * The preset registry.
 *
 * Calibration is inherited from the haptic engine where a matching semantic
 * preset already existed, so the phone's feel does not change. The rows that are
 * new — outcomes — borrow the engine's calibrated confirmation and failure
 * weights instead of inventing new ones.
 *
 * `none` is explicit and silent. That is the value a control passes when it says
 * "act, but do not feedback", and it is the row that makes the iOS switch layer
 * impossible to mount by accident.
 */
export const INTERACTION_PRESETS: Record<InteractionIntent, InteractionDescriptor> = {
  'action.activate': { haptic: 'selection', motion: 'press', colour: 'accent', outcome: false, cooldown: 40, priority: 0 },
  'action.complete': { haptic: 'actionComplete', motion: 'outcome', colour: 'success', outcome: false, cooldown: 200, priority: 1 },

  'nav.goto': { haptic: 'navigation', motion: 'destination', colour: 'accent', outcome: false, cooldown: 80, priority: 2 },
  'nav.back': { haptic: 'navigation', motion: 'destination', colour: 'accent', outcome: false, cooldown: 80, priority: 2 },
  'nav.drag.start': { haptic: 'dragStart', motion: 'none', colour: 'none', outcome: false, cooldown: 100, priority: 2 },
  'nav.drag.commit': { haptic: 'dragEnd', motion: 'destination', colour: 'accent', outcome: false, cooldown: 100, priority: 2 },
  'nav.drag.cancel': { haptic: null, motion: 'none', colour: 'none', outcome: false, cooldown: 100, priority: 2 },

  'overlay.open': { haptic: 'modalOpen', motion: 'overlay', colour: 'neutral', outcome: false, cooldown: 180, priority: 2 },
  'overlay.close': { haptic: 'modalClose', motion: 'overlay', colour: 'neutral', outcome: false, cooldown: 140, priority: 2 },

  'filter.toggle': { haptic: 'toggleOn', motion: 'press', colour: 'accent', outcome: false, cooldown: 60, priority: 0 },
  'chooser.open': { haptic: 'modalOpen', motion: 'press', colour: 'accent', outcome: false, cooldown: 180, priority: 0 },
  'setting.toggle': { haptic: 'toggleOn', motion: 'press', colour: 'accent', outcome: false, cooldown: 60, priority: 0 },
  'preference.change': { haptic: 'selection', motion: 'press', colour: 'accent', outcome: false, cooldown: 60, priority: 1 },

  'review.rate': { haptic: 'reviewGood', motion: 'outcome', colour: 'neutral', outcome: false, cooldown: 90, priority: 1 },
  'review.undo': { haptic: 'selection', motion: 'outcome', colour: 'warning', outcome: false, cooldown: 120, priority: 1 },
  'answer.select': { haptic: 'selection', motion: 'press', colour: 'neutral', outcome: false, cooldown: 40, priority: 0 },
  'session.start': { haptic: 'actionComplete', motion: 'press', colour: 'accent', outcome: false, cooldown: 200, priority: 1 },
  'word.save': { haptic: 'selection', motion: 'outcome', colour: 'accent', outcome: false, cooldown: 120, priority: 1 },
  'word.remove': { haptic: 'selection', motion: 'outcome', colour: 'neutral', outcome: false, cooldown: 120, priority: 1 },

  'outcome.correct': { haptic: 'success', motion: 'outcome', colour: 'success', outcome: true, cooldown: 180, priority: 1 },
  'outcome.incorrect': { haptic: 'error', motion: 'outcome', colour: 'warning', outcome: true, cooldown: 220, priority: 1 },
  'outcome.success': { haptic: 'success', motion: 'outcome', colour: 'success', outcome: true, cooldown: 180, priority: 1 },
  'outcome.warning': { haptic: 'warning', motion: 'outcome', colour: 'warning', outcome: true, cooldown: 220, priority: 1 },
  'outcome.error': { haptic: 'error', motion: 'outcome', colour: 'error', outcome: true, cooldown: 220, priority: 1 },
  'outcome.achievement': { haptic: 'achievement', motion: 'outcome', colour: 'success', outcome: true, cooldown: 600, priority: 1 },

  none: { haptic: null, motion: 'none', colour: 'none', outcome: false, cooldown: 0, priority: 3 },
};

/**
 * Local targets are closed: lowercase words, dotted namespaces and an optional
 * `:segment`. This is what keeps a rating, a deck name or a learner's word out
 * of an event, and it is asserted by the contract test.
 */
const TARGET_PATTERN = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*(?::[a-z0-9._-]+)?$/;

/** True when a target is a legal local identifier. */
export function isLocalTarget(target: string): boolean {
  return TARGET_PATTERN.test(target);
}

/**
 * The four review ratings keep four distinguishable weights.
 *
 * They are one intent (`review.rate`) because they are one interaction, but the
 * calibration that makes Again firmer than Good is real and was validated on
 * Android's semantic engine, so it is carried by the target rather than thrown
 * away when the vocabulary was collapsed.
 */
export const RATING_HAPTICS: Record<string, HapticEvent> = {
  'rating:1': 'reviewAgain',
  'rating:2': 'reviewHard',
  'rating:3': 'reviewGood',
  'rating:4': 'reviewEasy',
};

/**
 * The haptic preset for one interaction.
 *
 * Almost always the intent's own preset. A rating is the single exception: its
 * weight follows which of the four tiles was pressed, which is data the target
 * already carries.
 */
export function hapticFor(intent: InteractionIntent, target: string): HapticEvent | null {
  if (intent === 'review.rate') return RATING_HAPTICS[target] ?? INTERACTION_PRESETS[intent].haptic;
  return INTERACTION_PRESETS[intent].haptic;
}

/** True when an intent is an outcome — the only intents allowed to carry one. */
export function isOutcomeIntent(intent: InteractionIntent): boolean {
  return INTERACTION_PRESETS[intent].outcome;
}

/** True when the intent is the explicit silence. */
export function isSilentIntent(intent: InteractionIntent): boolean {
  return intent === 'none' || INTERACTION_PRESETS[intent].haptic === null;
}

/**
 * How an interaction reached the control, from the pointer data a press carries.
 *
 * `detail === 0` on a click is the browser's own signal that no pointer produced
 * it: a keyboard activation, or a click synthesised by assistive technology. The
 * two are indistinguishable from inside the page, so both are reported honestly
 * as `keyboard` rather than guessing which assistive tool was in use.
 */
export function modalityFromPointer(input: {
  pointerType?: string | null;
  detail?: number | null;
  platform?: string | null;
}): InteractionModality {
  if (input.detail === 0) return 'keyboard';
  if (input.pointerType === 'touch' || input.pointerType === 'pen') return 'touch';
  if (input.pointerType === 'mouse') return 'mouse';
  // No pointer metadata (native, or an older engine): the platform is the best
  // available answer. A web build without pointer data is a mouse or a keyboard
  // far more often than a finger, and a native build is always a finger.
  return input.platform === 'web' ? 'mouse' : 'touch';
}
