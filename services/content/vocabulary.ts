/**
 * The vocabulary source — the one module that knows the content and its ids.
 *
 * Every other module asks this one for an entry, its examples or its grammar
 * row. Nothing outside `data/englishVocab/` may import `data/englishVocab/*`
 * directly: `services/engines/curriculum.ts` builds the course structure from
 * `LEVEL_ENTRIES`, `services/engines/vocabCard.ts` reads grammar through
 * `grammarFor`, and every screen resolves ids through `findEntry`,
 * `entriesByIds` or `ALL_ENTRIES`.
 *
 * The contract that later phases depend on: a *learning record* is addressed by
 * a word id alone. Content may be absent for an id — not loaded yet, evicted,
 * or dropped from a release — and this module then returns the entry as
 * `null` and the record exactly as it was stored. It never throws and never
 * drops a record. `services/storage/schema.ts` validates the same rule: an id
 * is checked for shape, never for presence in the pack.
 */

import { ENGLISH_GRAMMAR } from '../../data/englishVocab/grammar';
import type { StoredGrammar } from '../../data/englishVocab/grammar';
import { SYNC_LEVEL_DATA, loadLevelData } from '../../data/englishVocab/levelData';
import type { LevelWords } from '../../data/englishVocab/levels/types';
import type { LevelCode, VocabWord } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import { contentDelivery, type ContentDelivery, type DeliveredCard } from './delivery';
import { contentRepository, type ContentRepository } from './repository';

type RawWord = {
  id: string;
  /** The card's own level. The id label is frozen; this field is the truth. */
  level: 'a1' | 'a2' | 'b1' | 'b2' | 'c1';
  front: string;
  back: string;
  example?: string;
  examples?: string[];
  variants?: string[];
};

/** The five levels, in course order. */
export const LEVEL_CODES: readonly LevelCode[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

const LEVEL_CODE: Record<RawWord['level'], LevelCode> = {
  a1: 'A1',
  a2: 'A2',
  b1: 'B1',
  b2: 'B2',
  c1: 'C1',
};

export type VocabularyLevel = {
  code: LevelCode;
  /** The level's entries, in curriculum order, as the card reads them. */
  words: VocabWord[];
};

function toWord(entry: RawWord): VocabWord {
  return {
    id: entry.id,
    level: LEVEL_CODE[entry.level],
    en: entry.front,
    fa: entry.back,
    ...(entry.example ? { example: entry.example } : {}),
    ...(entry.examples && entry.examples.length > 0 ? { examples: [...entry.examples] } : {}),
  };
}

/**
 * The pack, level by level, as `VocabWord` objects.
 *
 * A card is filed by its `level` field, not by the level label inside its id.
 * The label is frozen — `en-a2-0331` stays that even if the card is later found
 * to be A1 — so filtering on the field is what lets a level be corrected without
 * touching a single saved record.
 *
 * These objects are shared: the curriculum builds its lessons from this array
 * rather than copying it, so one device holds one copy of each entry.
 *
 * The array is filled by `buildVocabulary()` and never replaced, so a module
 * that imported it keeps the same list when the pack arrives. On Node and native
 * that happens at import time, as it always did; on the web build it happens in
 * `initVocabulary()`, after the level chunks are in memory and before a route
 * mounts.
 */
export const LEVEL_ENTRIES: VocabularyLevel[] = [];

/** Every entry in curriculum order: A1, A2, B1, B2, C1, ids ascending. */
export const ALL_ENTRIES: VocabWord[] = [];

const ENTRY_INDEX = new Map<string, VocabWord>();

let built = false;

/** True once the pack is in memory and every id resolves. */
export function vocabularyIsBuilt(): boolean {
  return built;
}

/**
 * Fill the pack from the data the platform module supplied.
 *
 * Idempotent: the second call is a no-op, so a retry after a failed boot cannot
 * double the arrays or leave a stale index behind.
 */
export function buildVocabulary(data: readonly LevelWords[]): void {
  if (built) return;
  LEVEL_ENTRIES.length = 0;
  ALL_ENTRIES.length = 0;
  ENTRY_INDEX.clear();
  for (const code of LEVEL_CODES) {
    const source = data.find((level) => level.code.toUpperCase() === code);
    if (!source) throw new Error(`Vocabulary pack is missing level ${code}`);
    const words = source.words.map((entry) => toWord(entry as RawWord));
    LEVEL_ENTRIES.push({ code, words });
    ALL_ENTRIES.push(...words);
    for (const word of words) ENTRY_INDEX.set(word.id, word);
  }
  built = true;
}

/**
 * The one asynchronous boot step for the vocabulary.
 *
 * On Node and native the pack was already built at import time; on the web build
 * this awaits the five level chunks and then fills the same arrays. It runs
 * before the routes mount (see `./initContent.ts`), so every synchronous reader
 * of `ALL_ENTRIES` — the curriculum, Search, the selection, the card — sees a
 * complete pack.
 */
export async function initVocabulary(): Promise<void> {
  if (built) return;
  buildVocabulary(SYNC_LEVEL_DATA ?? (await loadLevelData()));
}

// Node and native ship the pack in the same bundle, so nothing has to wait.
if (SYNC_LEVEL_DATA) buildVocabulary(SYNC_LEVEL_DATA);

/** One entry, or `undefined` when the pack does not hold that id. */
export function findEntry(id: string): VocabWord | undefined {
  return ENTRY_INDEX.get(id);
}

/** The entries for these ids, in the order asked, skipping the missing ones. */
export function entriesByIds(ids: readonly string[]): VocabWord[] {
  return ids.map((id) => ENTRY_INDEX.get(id)).filter((word): word is VocabWord => Boolean(word));
}

/** The stored grammar row for one id, or `undefined` when there is none. */
export function grammarFor(id: string): StoredGrammar | undefined {
  return ENGLISH_GRAMMAR[id];
}

export type EntryStatus = 'resolved' | 'unresolved';

export type EntryResolution = {
  wordId: string;
  /** The entry, or `null` when the pack does not hold this id. */
  entry: VocabWord | null;
  status: EntryStatus;
};

/** One row per id, in order: an id the pack does not hold is `unresolved`. */
export function resolveEntries(ids: readonly string[]): EntryResolution[] {
  return ids.map((wordId) => {
    const entry = ENTRY_INDEX.get(wordId) ?? null;
    return { wordId, entry, status: entry ? 'resolved' : 'unresolved' };
  });
}

/**
 * A card is the join of an entry and its learning record.
 *
 * The record is stored learning state and is returned whether or not its entry
 * is here: an unresolved entry sets `status: 'unresolved-entry'` and leaves
 * `record` exactly as it was loaded. Nothing is filtered out of the list, so a
 * caller that renders only resolved entries is choosing to, not losing data.
 */
export type CardResolution = {
  wordId: string;
  entry: VocabWord | null;
  record: EngineRecord | null;
  status: 'ready' | 'unresolved-entry';
};

export function resolveCards(
  wordIds: readonly string[],
  memory: Readonly<Record<string, EngineRecord>>
): CardResolution[] {
  return wordIds.map((wordId) => {
    const entry = ENTRY_INDEX.get(wordId) ?? null;
    return {
      wordId,
      entry,
      record: memory[wordId] ?? null,
      status: entry ? 'ready' : 'unresolved-entry',
    } as CardResolution;
  });
}

/**
 * A delivered card as the card renderer expects it.
 *
 * The payload keeps both sentences in order; `VocabWord` keeps the primary in
 * `example` and the rest in `examples`. The conversion is the same one the
 * bundle path makes, so a delivered entry and a bundled entry are equal for
 * every id the pack holds.
 */
export function deliveredEntry(card: DeliveredCard): VocabWord {
  const [primary, ...rest] = card.examples;
  return {
    id: card.id,
    level: card.level.toUpperCase() as LevelCode,
    en: card.en,
    fa: card.fa,
    ...(primary ? { example: primary } : {}),
    ...(rest.length > 0 ? { examples: rest } : {}),
  };
}

export type DeliveredCardResolution = CardResolution & {
  /**
   * Where the entry came from. `stored` is the on-device repository, `delivered`
   * the CDN, `bundle` the pack in the build, and `none` means nothing has it.
   */
  source: 'stored' | 'delivered' | 'bundle' | 'none';
};

/**
 * The Phase 1 seam, reading through the on-device store, then the CDN.
 *
 * The chain is: repository → loader → bundle. A card the repository holds is
 * served from it and marked used, so the eviction order follows what the learner
 * actually reads. A card it does not hold is asked of the loader; a resource
 * that verifies is written to the repository on the way out, which is how the
 * store fills. The bundle is last, so a broken store, no network and no IndexedDB
 * all give the same entries this app had before Phase 2, and the learning
 * records are returned either way.
 *
 * No screen calls this yet: the bundle is still complete in this phase.
 */
export async function resolveCardsWithDelivery(
  wordIds: readonly string[],
  memory: Readonly<Record<string, EngineRecord>>,
  delivery: ContentDelivery = contentDelivery,
  repository: ContentRepository = contentRepository
): Promise<DeliveredCardResolution[]> {
  const stored = await repository.getMany(wordIds);
  const missing = wordIds.filter((id) => !stored.has(id));
  const delivered = new Map<string, DeliveredCard>();
  if (missing.length > 0) {
    const result = await delivery.loadCards(missing);
    for (const [id, card] of result.cards) delivered.set(id, card);
    if (delivered.size > 0) await repository.put([...delivered.values()]);
  }
  if (stored.size > 0) await repository.touch([...stored.keys()]);
  return wordIds.map((wordId) => {
    const record = memory[wordId] ?? null;
    const card = stored.get(wordId) ?? delivered.get(wordId);
    const entry = card ? deliveredEntry(card) : (findEntry(wordId) ?? null);
    return {
      wordId,
      entry,
      record,
      status: entry ? 'ready' : 'unresolved-entry',
      source: stored.has(wordId) ? 'stored' : card ? 'delivered' : entry ? 'bundle' : 'none',
    } as DeliveredCardResolution;
  });
}
