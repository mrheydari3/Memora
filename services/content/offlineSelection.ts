/**
 * Which cards the device keeps when only 100 fit.
 *
 * This module decides an order. It does not schedule: Memory Engine 7 owns every
 * due date, and the ranking only *reads* `memory.due`, `memory.state` and
 * `memory.introducedAt`. It never writes, never calls the scheduler, and never
 * imports `ts-fsrs`. A test clones the state, ranks three times and asserts it
 * came back byte-identical.
 *
 * The order, first to last:
 *
 *   1. cards already introduced, by due date — the overdue and the due-soonest
 *      first, an unreadable due date before every real one (it needs repair).
 *      The distance to `now` is what is stored, so an overdue card is negative
 *      and sorts ahead of a card that only falls due this evening;
 *   2. the current lesson, in lesson order, then the rest of its unit;
 *   3. the rest of the current level, in curriculum order.
 *
 * Every other card has no opinion, so the store is free to drop it. Ties break by
 * level, then by id, and nothing reads a clock or a random source: the same state
 * and the same `now` give the same list, for ever.
 *
 * The list is built in one pass with a bounded top-N, so a full pack of 6,080
 * records costs the same as a short one and never allocates a second copy of the
 * curriculum.
 */

import { ALL_WORDS, getLesson, getLevel, levelIndex } from '../engines/curriculum';
import type { AppState, LevelCode } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';
import { leastRecentlyUsed, type EvictionPolicy, type StoredSummary } from './repository';

/** The store's own cap, and the size the ranking is asked for by default. */
export const DEFAULT_OFFLINE_TARGET = 100;

export type SelectionState = Pick<AppState, 'memory' | 'prefs' | 'lessons' | 'session'>;

export type SelectionInput = {
  state: SelectionState;
  /**
   * Epoch milliseconds. Passed in, never read from a clock inside this module.
   * Read only to express a due date as a distance from it, so the order it
   * produces is the same with any clock — which is why the tests pin the list
   * with two different clocks.
   */
  now: number;
  /** How many ids to keep. Defaults to `DEFAULT_OFFLINE_TARGET`. */
  target?: number;
};

export type OfflineSelection = {
  /** The ids the device should hold, most needed first. At most `target` of them. */
  ids: string[];
  /** The same ids as a set, for "is this card one we want". */
  keep: ReadonlySet<string>;
  /** id → position in `ids`, for ordering a victim list. */
  rank: ReadonlyMap<string, number>;
  /** The level the context resolved to, and the lesson it ranked first. */
  level: LevelCode;
  lessonId: string | null;
  unitId: string | null;
  /** How many candidates each tier offered, for the docs and the tests. */
  counts: { scheduled: number; lesson: number; unit: number; level: number };
};

type Candidate = { id: string; tier: number; sub: number; level: LevelCode; number: number };

/** An unreadable due date sorts before every real one: it needs a repair. */
const UNREADABLE_DUE = Number.MIN_SAFE_INTEGER;
const UNIT_OFFSET = 10_000;

function dueValue(record: EngineRecord): number {
  if (record.dueAt === null) return UNREADABLE_DUE;
  const due = Date.parse(record.dueAt);
  return Number.isFinite(due) ? due : UNREADABLE_DUE;
}

/** Introduced cards are the scheduler's business; everything else is context. */
function isIntroduced(record: EngineRecord | undefined): record is EngineRecord {
  if (!record) return false;
  return record.introducedAt !== null || record.schedule !== null;
}

function before(a: Candidate, b: Candidate): number {
  return (
    a.tier - b.tier ||
    a.sub - b.sub ||
    levelIndex(a.level) - levelIndex(b.level) ||
    a.number - b.number
  );
}

/** The lesson to favour: the one being studied, else the next one to study. */
function contextLesson(state: SelectionState, level: LevelCode) {
  const active = state.session?.lessonId;
  if (active) {
    const lesson = getLesson(active);
    if (lesson) return lesson;
  }
  const lessons = getLevel(level)?.lessons ?? [];
  return lessons.find((lesson) => !state.lessons[lesson.id]?.completedAt) ?? null;
}

export function rankOfflineCards(input: SelectionInput): OfflineSelection {
  const target = Math.max(0, Math.floor(input.target ?? DEFAULT_OFFLINE_TARGET));
  const wanted = input.state.prefs.level;
  const first = contextLesson(input.state, wanted);
  const level: LevelCode = first?.level ?? wanted;
  const lesson = first?.level === level ? first : contextLesson(input.state, level);
  const levelData = getLevel(level);

  const lessonOrder = new Map<string, number>();
  for (const [index, id] of (lesson?.wordIds ?? []).entries()) lessonOrder.set(id, index);
  const unit = lesson ? levelData?.units.find((entry) => entry.id === lesson.unitId) : undefined;
  const unitOrder = new Map<string, number>();
  for (const member of unit?.lessons ?? []) {
    for (const id of member.wordIds) if (!lessonOrder.has(id)) unitOrder.set(id, unitOrder.size);
  }
  const levelOrder = new Map<string, number>();
  for (const [index, word] of (levelData?.words ?? []).entries()) levelOrder.set(word.id, index);

  const top: Candidate[] = [];
  const counts = { scheduled: 0, lesson: 0, unit: 0, level: 0 };

  const offer = (candidate: Candidate): void => {
    if (target === 0) return;
    if (top.length === target && before(candidate, top[top.length - 1]) >= 0) return;
    let low = 0;
    let high = top.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (before(top[mid], candidate) <= 0) low = mid + 1;
      else high = mid;
    }
    top.splice(low, 0, candidate);
    if (top.length > target) top.pop();
  };

  // One pass over the whole pack, in curriculum order. Order is only used to
  // break ties, so a pass over 6,080 entries costs the same as over twelve.
  for (const word of ALL_WORDS) {
    const memory = input.state.memory[word.id];
    const candidate = { id: word.id, tier: 0, sub: 0, level: word.level, number: Number(word.id.slice(-4)) };
    if (isIntroduced(memory)) {
      counts.scheduled += 1;
      candidate.tier = 0;
      candidate.sub = dueValue(memory) - input.now;
    } else if (lessonOrder.has(word.id)) {
      counts.lesson += 1;
      candidate.tier = 1;
      candidate.sub = lessonOrder.get(word.id) ?? 0;
    } else if (unitOrder.has(word.id)) {
      counts.unit += 1;
      candidate.tier = 1;
      candidate.sub = UNIT_OFFSET + (unitOrder.get(word.id) ?? 0);
    } else if (levelOrder.has(word.id)) {
      counts.level += 1;
      candidate.tier = 2;
      candidate.sub = levelOrder.get(word.id) ?? 0;
    } else {
      // Another level, not due: no opinion. The store may drop it.
      continue;
    }
    offer(candidate);
  }

  const ids = top.map((candidate) => candidate.id);
  return {
    ids,
    keep: new Set(ids),
    rank: new Map(ids.map((id, index) => [id, index])),
    level,
    lessonId: lesson?.id ?? null,
    unitId: unit?.id ?? null,
    counts,
  };
}

/** The two fields a policy needs; a snapshot so a re-rank cannot change mid-write. */
export type RankingSnapshot = Pick<OfflineSelection, 'keep' | 'rank'>;

/**
 * The predictive policy: the store still owns the cap, this only says which card
 * should leave first.
 *
 * A card the ranking does not keep leaves before one it does; among the kept
 * cards the last-ranked leaves first; a tie falls back to the least recently used
 * order, so the result is deterministic even when the ranking has no opinion.
 * When there is no snapshot, when it names nothing, or when the reader throws,
 * the LRU policy answers instead: a failed ranking never blocks a write.
 */
export function createPredictivePolicy(
  read: () => RankingSnapshot | null,
  fallback: EvictionPolicy = leastRecentlyUsed
): EvictionPolicy {
  return {
    name: 'predictive',
    select(entries: readonly StoredSummary[], count: number): string[] {
      if (count <= 0) return [];
      let snapshot: RankingSnapshot | null = null;
      try {
        snapshot = read();
      } catch {
        snapshot = null;
      }
      if (!snapshot || snapshot.keep.size === 0) return fallback.select(entries, count);
      const { keep, rank } = snapshot;
      const order = (entry: StoredSummary): number => rank.get(entry.id) ?? Number.MAX_SAFE_INTEGER;
      return [...entries]
        .sort((a, b) => {
          const keptA = keep.has(a.id) ? 1 : 0;
          const keptB = keep.has(b.id) ? 1 : 0;
          if (keptA !== keptB) return keptA - keptB;
          const rankA = order(a);
          const rankB = order(b);
          if (rankA !== rankB) return rankB - rankA;
          return (
            a.lastUsedAt - b.lastUsedAt ||
            a.level.localeCompare(b.level) ||
            a.id.localeCompare(b.id)
          );
        })
        .slice(0, count)
        .map((entry) => entry.id);
    },
  };
}
