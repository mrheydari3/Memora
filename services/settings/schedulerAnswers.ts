import type { AppState } from '../engines/types';

/**
 * Answers recorded after the scheduler switch.
 *
 * The way back is the copy taken just before activation, so any answer given
 * since is not in it. Settings states that number before the learner confirms,
 * and the restore reports the same number after it, from this one definition.
 *
 * `null` means the question does not apply: the library is not on the new
 * scheduler, or it has no activation instant to compare against.
 */
export function answersAfterSwitch(state: AppState): number | null {
  const activatedAt = state.engine?.migratedAt;
  if (!activatedAt) return null;
  const since = Date.parse(activatedAt);
  if (!Number.isFinite(since)) return null;
  // Inclusive: an answer recorded at the activation instant is still one the
  // pre-activation snapshot does not hold.
  return (state.ledger ?? []).filter(
    (row) => row.kind === 'answer' && Date.parse(row.at) >= since
  ).length;
}
