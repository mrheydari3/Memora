/**
 * The bridge between a pre-5.1.0 record and the one stored record.
 *
 * A store written by 5.0.10 holds flat records (`due`, `state`, `exposures`…).
 * A store written by 5.1.0 holds `EngineRecord` (`dueAt`, the flat schedule
 * fields, `model`, `legacy`). Both are readable: this module is the only place that decides which
 * shape it is looking at, and `fromV4Record` does the translation. It is deleted
 * with the v4 reader in WP-06.
 */

import type { AppState } from '../engines/types';
import { fromV4Record, type StoredV4Record } from '../memory/model/legacyStore';
import type { EngineRecord } from '../memory/model/types';

/** A record this build wrote: it names its own word and carries its stamp. */
export function isEngineRecordShape(value: unknown): value is EngineRecord {
  return (
    !!value &&
    typeof value === 'object' &&
    'wordId' in value &&
    'model' in value &&
    ('state' in value || 'reps' in value)
  );
}

export function asEngineRecord(wordId: string, value: unknown): EngineRecord {
  if (isEngineRecordShape(value)) return value;
  return fromV4Record(wordId, value as StoredV4Record);
}

/**
 * A hydrated state with every record in the stored shape.
 *
 * The memory map and the undo snapshots inside an open session are both record
 * stores, so both are converted. Nothing else is touched, and a state that
 * already holds records is returned as it is.
 */
export function normalizeState(state: AppState): AppState {
  let changed = false;
  const memory: Record<string, EngineRecord> = {};
  for (const [wordId, value] of Object.entries(state.memory as Record<string, unknown>)) {
    const record = asEngineRecord(wordId, value);
    if (record !== value) changed = true;
    memory[wordId] = record;
  }

  let session = state.session;
  if (session && Array.isArray(session.undo)) {
    const undo = session.undo.map((entry) => {
      const before = asEngineRecord(entry.wordId, entry.before as unknown);
      const after = asEngineRecord(entry.wordId, entry.after as unknown);
      if (before === (entry.before as unknown) && after === (entry.after as unknown)) return entry;
      changed = true;
      return { ...entry, before, after };
    });
    if (undo.some((entry, index) => entry !== session!.undo[index])) session = { ...session, undo };
  }

  return changed ? { ...state, memory, session } : state;
}
