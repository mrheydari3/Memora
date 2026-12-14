/**
 * The v3 deck's algorithm fields.
 *
 * These are the values a deck record carried before the 5.1.0 break — learning
 * steps and a retention target stored on the deck. Nothing schedules from them
 * any more: FSRS-7's policy is in `services/memory/model/policy.ts`. They stay
 * here only so a v3 deck can still be built and read exactly as it was, and they
 * go with the rest of the v3 world.
 */

export const V3_DECK_DEFAULTS = {
  requestRetention: 0.9,
  maximumInterval: 36500,
  enableFuzz: true,
  enableShortTerm: true,
  fsrsLearningSteps: ['1m', '10m'],
  fsrsRelearningSteps: ['10m'],
};
