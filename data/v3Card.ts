/**
 * The v3 card shape, for the storage tests that read a pre-5.1.0 store.
 *
 * This is not a scheduler and it holds no policy: it is the empty state a v3
 * card was written with, kept beside the tests that need to read one back. It
 * dies with the v3 world.
 */

import type { FSRSCardState } from './types';

export function defaultV3CardState(): FSRSCardState {
  return {
    due: new Date().toISOString(),
    stability: 0,
    difficulty: 0,
    elapsed_days: 0,
    scheduled_days: 0,
    reps: 0,
    lapses: 0,
    state: 'New',
    last_review: null,
    learning_steps: 0,
  };
}
