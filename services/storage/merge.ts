/**
 * Merge two learning states after a revision conflict.
 *
 * A save that loses the token check must not discard what this tab holds. The
 * two states are merged field by field, by the identity each collection already
 * carries, so a word reviewed in one tab and a lesson finished in the other both
 * survive:
 *
 *   - memory: per word, the record with the later `lastReview` wins (a tie keeps
 *     the newer root's record, which is the one that was already persisted);
 *   - reviews, mistakes and practice rows: union by `id`, so a replay of the
 *     same event cannot double-count;
 *   - lessons: earliest start, latest completion, union of introduced words;
 *   - newByDay: the larger count per day, because two tabs cannot both be right
 *     and the larger one is the one a learner would recognise;
 *   - prefs, scenario and bookmarks: the newer root's, with this tab's extra
 *     bookmarks appended.
 *
 * Field by field is deliberate and deliberately limited: FSRS state is never
 * invented by averaging two records, and a session is never spliced. If both
 * tabs hold a different in-progress session, the newer root's is kept; this
 * tab's answers are already in the merged memory, reviews and mistakes, so no
 * answer is lost, only the unfinished card position.
 */

import type { AppState, LedgerEvent } from '../engines/types';
import type { EngineRecord } from '../memory/model/types';

type Review = NonNullable<AppState['reviews']>[number];
type Mistake = NonNullable<AppState['mistakes']>[number];
type Practice = AppState['practice'][number];
type StudyEntry = AppState['studyLog'][number];
type Lesson = AppState['lessons'][string];

function unionById<T extends { id: string }>(preferred: T[], other: T[]): T[] {
  const merged = new Map<string, T>();
  for (const item of preferred) merged.set(item.id, item);
  for (const item of other) {
    if (!merged.has(item.id)) merged.set(item.id, item);
  }
  return [...merged.values()];
}

function lastReviewAt(memory: EngineRecord): number {
  if (!memory.lastReviewAt) return 0;
  const parsed = Date.parse(memory.lastReviewAt);
  return Number.isFinite(parsed) ? parsed : 0;
}

function mergeMemory(preferred: AppState['memory'], other: AppState['memory']): AppState['memory'] {
  const merged: AppState['memory'] = { ...other };
  for (const [wordId, memory] of Object.entries(preferred)) {
    const existing = merged[wordId];
    if (!existing || lastReviewAt(memory) >= lastReviewAt(existing)) merged[wordId] = memory;
  }
  return merged;
}

function mergeLessons(
  preferred: AppState['lessons'],
  other: AppState['lessons']
): AppState['lessons'] {
  const merged: AppState['lessons'] = { ...preferred };
  for (const [lessonId, lesson] of Object.entries(other)) {
    const existing: Lesson | undefined = merged[lessonId];
    if (!existing) {
      merged[lessonId] = lesson;
      continue;
    }
    const startedAt = Date.parse(existing.startedAt);
    const otherStarted = Date.parse(lesson.startedAt);
    const completedAt =
      existing.completedAt && lesson.completedAt
        ? existing.completedAt >= lesson.completedAt
          ? existing.completedAt
          : lesson.completedAt
        : existing.completedAt ?? lesson.completedAt;
    merged[lessonId] = {
      lessonId,
      startedAt:
        Number.isFinite(otherStarted) && (!Number.isFinite(startedAt) || otherStarted < startedAt)
          ? lesson.startedAt
          : existing.startedAt,
      completedAt,
      introduced: [...new Set([...existing.introduced, ...lesson.introduced])],
    };
  }
  return merged;
}

function mergeNewByDay(
  preferred: NonNullable<AppState['newByDay']>,
  other: NonNullable<AppState['newByDay']>
): NonNullable<AppState['newByDay']> {
  const merged: NonNullable<AppState['newByDay']> = { ...other };
  for (const [day, count] of Object.entries(preferred)) {
    merged[day] = Math.max(merged[day] ?? 0, count);
  }
  return merged;
}

function headOf(state: AppState): number {
  let head = typeof state.ledgerHead === 'number' ? state.ledgerHead : 0;
  for (const row of state.ledger ?? []) if (row.seq > head) head = row.seq;
  return head;
}

/**
 * Union and order by instant. Sequence numbers are kept, not renumbered:
 * renumbering would rewrite rows, and an undo row points at the sequence it
 * voided. Two tabs that both answered offline can therefore produce duplicate
 * sequence numbers; the ledger audit reports them and Phase 7 owns heads.
 */
function mergeLedger(
  preferred: AppState['ledger'],
  other: AppState['ledger']
): LedgerEvent[] | undefined {
  if (preferred === undefined && other === undefined) return undefined;
  const merged = new Map<string, LedgerEvent>();
  // The newer root wins on an id both tabs hold.
  for (const row of [...(other ?? []), ...(preferred ?? [])]) merged.set(row.id, row);
  return [...merged.values()].sort(
    (a, b) => Date.parse(a.at) - Date.parse(b.at) || a.seq - b.seq
  );
}

export function mergeLearningStates(preferred: AppState, other: AppState): AppState {
  const ledger = mergeLedger(preferred.ledger, other.ledger);
  const ledgerHead = Math.max(headOf(preferred), headOf(other));
  // The three 5.0 collections are merged only for a store that still carries
  // them. A 5.1.0 store has none, and handing it back empty ones would write the
  // deleted collections into every merged save.
  const legacy: Partial<AppState> = {};
  if (preferred.reviews !== undefined || other.reviews !== undefined) {
    legacy.reviews = unionById<Review>(preferred.reviews ?? [], other.reviews ?? []);
  }
  if (preferred.mistakes !== undefined || other.mistakes !== undefined) {
    legacy.mistakes = unionById<Mistake>(preferred.mistakes ?? [], other.mistakes ?? []);
  }
  if (preferred.newByDay !== undefined || other.newByDay !== undefined) {
    legacy.newByDay = mergeNewByDay(preferred.newByDay ?? {}, other.newByDay ?? {});
  }
  return {
    ...preferred,
    memory: mergeMemory(preferred.memory, other.memory),
    ...(ledger === undefined ? {} : { ledger, ledgerHead }),
    ...legacy,
    practice: unionById<Practice>(preferred.practice, other.practice),
    bookmarks: [...new Set([...preferred.bookmarks, ...other.bookmarks])],
    lessons: mergeLessons(preferred.lessons, other.lessons),
    studyLog: mergeStudyLog(preferred.studyLog, other.studyLog),
    session: preferred.session ?? other.session,
    lastResult: preferred.lastResult ?? other.lastResult,
  };
}

/**
 * Study entries have no id. Two tabs cannot log the same session, so the
 * identity is the recorded instant, kind and duration: a replay of the same
 * session collides, two different sessions do not.
 */
function mergeStudyLog(preferred: StudyEntry[], other: StudyEntry[]): StudyEntry[] {
  const key = (entry: StudyEntry) => `${entry.at}|${entry.kind}|${entry.ms}|${entry.items}`;
  const seen = new Set<string>();
  const merged: StudyEntry[] = [];
  for (const entry of [...preferred, ...other]) {
    const id = key(entry);
    if (seen.has(id)) continue;
    seen.add(id);
    merged.push(entry);
  }
  return merged;
}
