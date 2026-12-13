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
import { modelToken } from '../memory/model/identity';
import { fromV4Record, type StoredV4Record } from '../memory/model/legacyStore';
import type { EngineRecord } from '../memory/model/types';

/** A record this build wrote: it names its own word and carries its stamp. */
export function isEngineRecordShape(value: unknown): value is EngineRecord {
  return (
    !!value &&
    typeof value === 'object' &&
    'model' in value &&
    // `dueAt` and `introducedAt` are the 5.1.0 names. A 5.0.10 record has `due`,
    // `lastReview` and `learningSteps`, and may carry `introducedAt` and a
    // `model` too — so the due date is what tells the two shapes apart.
    'dueAt' in value &&
    'introducedAt' in value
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

/**
 * The stamp is per store, not per record.
 *
 * Every record in a store was written by the same model until the store is part
 * switched, so carrying the stamp on each of 5,746 records is bytes spent on the
 * same 57-character token. The store header (`state.engine`) holds it once, a
 * record that agrees with the header is stored without it, and a record that
 * differs — a legacy word left behind, a word switched early — keeps its own.
 * Hydration puts the header stamp back, so every reader still sees a stamp on
 * every record. An export writes the stamp back into each record, because a
 * record that leaves the store has to explain itself.
 */
export function storeStampOf(state: Pick<AppState, 'engine'>): string | null {
  const engine = state.engine;
  if (!engine) return null;
  return modelToken({
    engine: engine.id,
    model: engine.model,
    library: engine.library,
    weights: engine.weights,
    policy: engine.policy,
  });
}

/**
 * The pre-5.1.0 counters, in the smallest lossless form.
 *
 * They were `{ exposures, correct, wrong, lastRating }` — four key names, about
 * 52 bytes on each word. As four numbers in order they are about 26, and nothing
 * is lost: a missing counter decodes as absent, not as zero.
 */
export function encodeLegacyCounters(counters: NonNullable<EngineRecord['legacy']>): unknown[] {
  const { exposures, correct, wrong, lastRating } = counters;
  return [exposures ?? null, correct ?? null, wrong ?? null, lastRating ?? null];
}

export function decodeLegacyCounters(value: unknown): EngineRecord['legacy'] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value)) return value as EngineRecord['legacy'];
  const [exposures, correct, wrong, lastRating] = value as (number | null)[];
  const counters: Record<string, number> = {};
  if (typeof exposures === 'number') counters.exposures = exposures;
  if (typeof correct === 'number') counters.correct = correct;
  if (typeof wrong === 'number') counters.wrong = wrong;
  if (typeof lastRating === 'number') counters.lastRating = lastRating;
  return counters as EngineRecord['legacy'];
}

export function encodeStoredRecord(record: EngineRecord, storeStamp: string | null): Record<string, unknown> {
  const stamp = stampOfStamp(record.model);
  const withCounters: Record<string, unknown> = record.legacy
    ? { ...record, legacy: encodeLegacyCounters(record.legacy) }
    : { ...record };
  if (storeStamp === null || stamp !== storeStamp) return withCounters;
  const { model: _omitted, ...rest } = withCounters;
  return rest;
}

export function decodeStoredRecord(
  value: Record<string, unknown>,
  storeStamp: string | null
): Record<string, unknown> {
  const decoded: Record<string, unknown> = { ...value };
  const legacy = decodeLegacyCounters(value.legacy);
  if (legacy !== undefined) decoded.legacy = legacy;
  if (value.model !== undefined || storeStamp === null) return decoded;
  return { ...decoded, model: storeStamp };
}

function stampOfStamp(model: EngineRecord['model'] = ''): string {
  if (typeof model === 'string') return model;
  // A stamp the token cannot hold stays on the record; it never matches a header.
  return modelToken(model) ?? JSON.stringify(model);
}
