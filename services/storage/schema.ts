/**
 * The stored-state schema (D-5.1).
 *
 * One module, hand-written guards, no dependency. It answers the question the
 * old envelope check did not: is this a valid `AppState` inside a valid v4 root,
 * field by field? Everything a reader actually touches is validated — version,
 * prefs, every memory record and review row, lessons, practice, study log, the
 * last result, the active session and its steps, the chunk descriptor, the
 * library manifest and settings.
 *
 * Two rules are absolute:
 *   - refuse, never sanitise: a root that fails is left where it is, untouched;
 *   - no prototype keys and no exotic prototypes, at any depth.
 *
 * Bounded collections keep a hostile file from turning validation into an OOM.
 */

import { STORE_VERSION } from './storeKeys';
import type { Settings } from '../../data/types';
import type {
  ActiveSession,
  Answer,
  AppState,
  LedgerEvent,
  LessonProgress,
  MistakeEvent,
  PracticeMode,
  PracticeResult,
  Prefs,
  ReviewEvent,
  SessionResult,
  Step,
  StudyEntry,
} from '../engines/types';
import { identityFromStamp } from '../memory/model/identity';
import type { EngineRecord } from '../memory/model/types';
import type { StorageV4, V4ProgressDescriptor } from './migrate';

/** A backup larger than this is not a real Memora export. */
export const MAX_BACKUP_BYTES = 12 * 1024 * 1024;

/** Caps for every collection a root can carry. */
export const SCHEMA_LIMITS = {
  memory: 20_000,
  reviews: 250_000,
  ledger: 250_000,
  mistakes: 100_000,
  bookmarks: 20_000,
  lessons: 10_000,
  practice: 100_000,
  studyLog: 250_000,
  newByDay: 20_000,
  streakSkips: 20_000,
  legacyReviews: 250_000,
  decks: 5_000,
  folders: 5_000,
  gameRecords: 10_000,
  sessionSteps: 5_000,
  sessionAnswers: 20_000,
  sessionUndo: 20_000,
  chunks: 5_000,
  string: 4_000,
  shortString: 200,
} as const;

const POLLUTING_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const LEVELS = new Set(['A1', 'A2', 'B1', 'B2', 'C1']);
const MEMORY_STATES = new Set(['New', 'Learning', 'Review', 'Relearning']);
const PRACTICE_MODES = new Set<PracticeMode>([
  'quick',
  'reverse',
  'spelling',
  'listening',
  'matching',
  'cloze',
  'speed',
  'difficult',
  'mixed',
]);
const SESSION_KINDS = new Set(['lesson', 'review', 'practice']);
const STEP_KINDS = new Set(['intro', 'choice', 'spell', 'cloze', 'match', 'rate']);
const LIBRARY_SORTS = new Set(['manual', 'due', 'name', 'recent']);
/** A BCP-47 tag such as en-US or fa-IR, the shape the TTS layer understands. */
function isLangTag(value: unknown): boolean {
  return typeof value === 'string' && /^[a-z]{2,3}(-[A-Z]{2})?$/.test(value);
}

function hasPollutingKey(value: Record<string, unknown>): boolean {
  for (const key of Object.keys(value)) {
    if (POLLUTING_KEYS.has(key)) return true;
  }
  return false;
}

/** Exposed so file parsers can refuse prototype keys before validation. */
export function hasPrototypeKey(value: Record<string, unknown>): boolean {
  return hasPollutingKey(value);
}

/** A plain object: not null, not an array, not exotic, no prototype keys. */
function isRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return !hasPollutingKey(value as Record<string, unknown>);
}

function isString(value: unknown, max: number = SCHEMA_LIMITS.string): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max;
}

function isBoundedString(value: unknown): value is string {
  return typeof value === 'string' && value.length <= SCHEMA_LIMITS.string;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInt(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number {
  return isNumber(value) && Number.isInteger(value) && value >= min && value <= max;
}

function isBool(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

function isIso(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && !Number.isNaN(Date.parse(value));
}

function isNullableIso(value: unknown): value is string | null {
  return value === null || isIso(value);
}

/**
 * A learning record's address is a word id, and nothing more.
 *
 * This guard answers "could this be an id this app wrote?", never "does the
 * pack hold this word?". Content can be missing — not fetched yet, evicted, or
 * dropped from a release — while the record stays valid, readable and
 * exportable. A presence check here would make a missing word look like corrupt
 * learning data and refuse the whole root, which is the coupling this shape
 * ends.
 *
 * Shape only: a non-empty string of at most `shortString` characters, with no
 * whitespace and no control characters. Prototype keys are refused by the
 * object guards, not here.
 */
const RECORD_ID = /^[^\s\u0000-\u001f\u007f-\u009f]{1,200}$/;

function isRecordId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= SCHEMA_LIMITS.shortString &&
    RECORD_ID.test(value)
  );
}

function isWordIdArray(
  value: unknown,
  max = SCHEMA_LIMITS.bookmarks,
  guard: (item: unknown) => boolean = isRecordId
): value is string[] {
  return Array.isArray(value) && value.length <= max && value.every(guard);
}

function isRating(value: unknown): boolean {
  return value === 1 || value === 2 || value === 3 || value === 4;
}

function isEngineStamp(value: unknown): boolean {
  return (
    isRecord(value) &&
    value.id === 'FSRS-7' &&
    isBoundedString(value.model) &&
    isBoundedString(value.library) &&
    isBoundedString(value.weights) &&
    isBoundedString(value.policy) &&
    isIso(value.migratedAt) &&
    value.from === 'FSRS-6'
  );
}

const SCHEDULED_STATES = new Set(['learning', 'review', 'relearning']);

function isIdentity(value: unknown): boolean {
  // The stored stamp is either the compact token or the full object.
  if (typeof value === 'string') return identityFromStamp(value) !== null;
  return (
    isRecord(value) &&
    isBoundedString(value.engine) &&
    isBoundedString(value.model) &&
    isBoundedString(value.library) &&
    isBoundedString(value.weights) &&
    isBoundedString(value.policy)
  );
}

/** The four counters a 5.0.10 store kept in the record. */
function isLegacyCounters(value: unknown): boolean {
  // Stored as four numbers in order: [exposures, correct, wrong, lastRating].
  if (Array.isArray(value)) {
    if (value.length !== 4) return false;
    return value.every((entry) => entry === null || isInt(entry));
  }
  if (!isRecord(value)) return false;
  return (
    (value.exposures === undefined || isInt(value.exposures)) &&
    (value.correct === undefined || isInt(value.correct)) &&
    (value.wrong === undefined || isInt(value.wrong)) &&
    (value.lastRating === undefined || value.lastRating === null || isRating(value.lastRating))
  );
}

function isSchedule(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isNumber(value.stability) &&
    (value.stabilityFast === undefined ||
      (isNumber(value.stabilityFast) && value.stabilityFast >= 0)) &&
    isNumber(value.difficulty) &&
    typeof value.state === 'string' &&
    SCHEDULED_STATES.has(value.state) &&
    isNumber(value.scheduledDays) &&
    isInt(value.learningStep)
  );
}

/** The one stored record, since 5.1.0. */
function isEngineRecordShape(value: unknown): boolean {
  if (!isRecord(value)) return false;
  // The word is the map key; a record does not repeat it.
  if (
    !isNullableIso(value.introducedAt) ||
    !isNullableIso(value.lastReviewAt) ||
    !isNullableIso(value.dueAt)
  ) {
    return false;
  }
  if (!isInt(value.reps) || !isInt(value.lapses)) return false;
  // A record may leave its stamp to the store header; hydration puts it back.
  if (value.model !== undefined && !isIdentity(value.model)) return false;
  // `dueAt` is the 5.1.0 name; a 5.0.10 record carries `due` instead and is read
  // by `isFlatMemory`.
  if (!('dueAt' in value)) return false;
  if (value.legacy !== undefined && !isLegacyCounters(value.legacy)) return false;
  if (value.state === null) {
    // A card without a schedule has never been rated and has no due date.
    if (value.dueAt !== null || value.lastReviewAt !== null) return false;
    return (
      value.stability === null &&
      value.stabilityFast === null &&
      value.difficulty === null &&
      value.scheduledDays === null &&
      value.learningStep === null
    );
  }
  // The schedule is flat: its six fields are the record's own.
  if (value.stability !== null && !isNumber(value.stability)) return false;
  if (value.stabilityFast !== null && !isNumber(value.stabilityFast)) return false;
  if (value.difficulty !== null && !isNumber(value.difficulty)) return false;
  if (value.scheduledDays !== null && !isNumber(value.scheduledDays)) return false;
  if (!isInt(value.learningStep)) return false;
  // The record's own state names, not the 5.0.10 'New'/'Review' labels.
  if (value.state !== 'learning' && value.state !== 'review' && value.state !== 'relearning') return false;
  return value.dueAt !== null && value.lastReviewAt !== null;
}

/** The flat record a pre-5.1.0 store wrote. Readable, converted on hydration. */
function isFlatMemory(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isIso(value.due) &&
    isNumber(value.stability) &&
    isNumber(value.difficulty) &&
    isNumber(value.elapsedDays) &&
    isNumber(value.scheduledDays) &&
    isInt(value.reps) &&
    isInt(value.lapses) &&
    typeof value.state === 'string' &&
    MEMORY_STATES.has(value.state) &&
    isNullableIso(value.lastReview) &&
    isInt(value.learningSteps) &&
    isInt(value.exposures) &&
    isInt(value.correct) &&
    isInt(value.wrong) &&
    isNullableIso(value.introducedAt) &&
    (value.lastRating === null || isRating(value.lastRating)) &&
    (value.stabilityFast === undefined ||
      (isNumber(value.stabilityFast) && value.stabilityFast >= 0)) &&
    (value.model === undefined || isIdentity(value.model))
  );
}

function isMemory(value: unknown): boolean {
  return isEngineRecordShape(value) || isFlatMemory(value);
}

function isReview(value: unknown): value is ReviewEvent {
  if (!isRecord(value)) return false;
  return (
    isString(value.id, SCHEMA_LIMITS.shortString) &&
    isRecordId(value.wordId) &&
    isIso(value.at) &&
    isRating(value.rating) &&
    isBool(value.correct) &&
    (value.source === 'lesson' || value.source === 'review') &&
    // Optional: rows written before the field existed have no pre-review state.
    (value.stateBefore === undefined ||
      value.stateBefore === 'New' ||
      value.stateBefore === 'Learning' ||
      value.stateBefore === 'Review' ||
      value.stateBefore === 'Relearning')
  );
}

/**
 * One ledger row. An answer row carries a rating only when it rescheduled the
 * word; an undo row carries neither a rating nor a verdict, and names the
 * sequence it voided.
 */
function isLedgerEvent(value: unknown): value is LedgerEvent {
  if (!isRecord(value)) return false;
  return (
    isInt(value.seq, 1) &&
    isString(value.id, SCHEMA_LIMITS.shortString) &&
    isString(value.key, SCHEMA_LIMITS.shortString) &&
    isRecordId(value.wordId) &&
    isIso(value.at) &&
    (value.kind === 'answer' || value.kind === 'undo') &&
    (value.source === 'lesson' || value.source === 'review' || value.source === 'practice') &&
    (value.rating === null || isRating(value.rating)) &&
    (value.correct === null || isBool(value.correct)) &&
    isString(value.exercise, SCHEMA_LIMITS.shortString) &&
    (value.backfilled === undefined || value.backfilled === true) &&
    (value.voids === undefined || isInt(value.voids, 1))
  );
}

function isMistake(value: unknown): value is MistakeEvent {
  if (!isRecord(value)) return false;
  return (
    isString(value.id, SCHEMA_LIMITS.shortString) &&
    isRecordId(value.wordId) &&
    isIso(value.at) &&
    isBoundedString(value.exercise) &&
    isBoundedString(value.chosen) &&
    isBoundedString(value.expected)
  );
}

function isPrefs(value: unknown): value is Prefs {
  if (!isRecord(value)) return false;
  return (
    typeof value.level === 'string' &&
    LEVELS.has(value.level) &&
    isInt(value.dailyNewGoal, 0, 10_000) &&
    isInt(value.dailyReviewLimit, 0, 100_000) &&
    (value.voice === 'en-US' || value.voice === 'en-GB') &&
    isNumber(value.speechRate) &&
    value.speechRate >= 0 &&
    value.speechRate <= 4 &&
    isBool(value.autoPronounce) &&
    isBool(value.sound) &&
    isBool(value.haptics) &&
    isBool(value.reducedMotion) &&
    isBool(value.offlineCache) &&
    isBool(value.onboardingComplete)
  );
}

function isMemoryMap(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (keys.length > SCHEMA_LIMITS.memory) return false;
  return keys.every((key) => isRecordId(key) && isMemory(value[key]));
}

function isAnswer(value: unknown): value is Answer {
  if (!isRecord(value)) return false;
  return (
    isRecordId(value.wordId) &&
    isInt(value.stepIndex) &&
    isBool(value.correct) &&
    isBoundedString(value.chosen) &&
    isBoundedString(value.expected) &&
    isIso(value.at) &&
    (value.key === undefined || isBoundedString(value.key))
  );
}

function isStep(value: unknown): value is Step {
  if (!isRecord(value) || typeof value.kind !== 'string' || !STEP_KINDS.has(value.kind)) {
    return false;
  }
  switch (value.kind) {
    case 'intro':
    case 'rate':
      // A step names its word; a memory record does not (the map key does).
      return isRecordId(value.wordId);
    case 'choice': {
      if (value.direction !== 'en-fa' && value.direction !== 'fa-en') return false;
      if (!isBoundedString(value.prompt)) return false;
      if (value.audio !== undefined && !isBool(value.audio)) return false;
      if (!Array.isArray(value.options) || value.options.length > 8) return false;
      return value.options.every(
        (option) =>
          isRecord(option) &&
          isBoundedString(option.id) &&
          isBoundedString(option.text) &&
          isBool(option.correct)
      );
    }
    case 'spell':
      return isBoundedString(value.prompt) && isBoundedString(value.hint);
    case 'cloze':
      return (
        isBoundedString(value.before) &&
        isBoundedString(value.after) &&
        isBoundedString(value.answer) &&
        isBoundedString(value.hint)
      );
    case 'match': {
      if (!Array.isArray(value.pairs) || value.pairs.length > 64) return false;
      return value.pairs.every(
        (pair) =>
          isRecord(pair) &&
          isBoundedString(pair.id) &&
          isBoundedString(pair.en) &&
          isBoundedString(pair.fa)
      );
    }
    default:
      return false;
  }
}

function isFeedback(value: unknown): boolean {
  if (value === null) return true;
  if (!isRecord(value)) return false;
  return isBool(value.correct) && isBoundedString(value.chosen) && isBoundedString(value.expected);
}

function isUndo(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    isRecordId(value.wordId) &&
    isMemory(value.before) &&
    isMemory(value.after) &&
    (value.key === undefined || isBoundedString(value.key)) &&
    (value.reviewId === undefined || isBoundedString(value.reviewId))
  );
}


function isSession(value: unknown): value is ActiveSession {
  if (!isRecord(value)) return false;
  if (!isString(value.id, SCHEMA_LIMITS.shortString)) return false;
  if (typeof value.kind !== 'string' || !SESSION_KINDS.has(value.kind)) return false;
  if (value.mode !== undefined && (typeof value.mode !== 'string' || !PRACTICE_MODES.has(value.mode as PracticeMode))) return false;
  if (value.lessonId !== undefined && !isString(value.lessonId, SCHEMA_LIMITS.shortString)) return false;
  if (value.scope !== undefined && value.scope !== 'ALL' && (typeof value.scope !== 'string' || !LEVELS.has(value.scope))) return false;
  if (!isBoundedString(value.label)) return false;
  if (!Array.isArray(value.steps) || value.steps.length > SCHEMA_LIMITS.sessionSteps) return false;
  if (!value.steps.every(isStep)) return false;
  if (!isInt(value.index) || !isInt(value.total)) return false;
  if (!Array.isArray(value.answers) || value.answers.length > SCHEMA_LIMITS.sessionAnswers) return false;
  if (!value.answers.every(isAnswer)) return false;
  if (!isIso(value.startedAt)) return false;
  if (value.activeMs !== undefined && !isInt(value.activeMs)) return false;
  if (value.activeSince !== undefined && !isNullableIso(value.activeSince)) return false;
  if (value.activeIntervals !== undefined) {
    if (!Array.isArray(value.activeIntervals) || value.activeIntervals.length > SCHEMA_LIMITS.sessionAnswers) return false;
    if (!value.activeIntervals.every((interval) => isRecord(interval) && isIso(interval.start) && isIso(interval.end))) return false;
  }
  if (!isBool(value.revealed) || !isBool(value.finished)) return false;
  if (!isFeedback(value.feedback)) return false;
  if (!isInt(value.done)) return false;
  if (!Array.isArray(value.undo) || value.undo.length > SCHEMA_LIMITS.sessionUndo) return false;
  if (!value.undo.every(isUndo)) return false;
  if (value.newlyIntroduced !== undefined && !isInt(value.newlyIntroduced)) return false;
  return true;
}

function isPractice(value: unknown): value is PracticeResult {
  if (!isRecord(value)) return false;
  return (
    isString(value.id, SCHEMA_LIMITS.shortString) &&
    typeof value.mode === 'string' &&
    PRACTICE_MODES.has(value.mode as PracticeMode) &&
    isIso(value.at) &&
    isInt(value.total) &&
    isInt(value.correct) &&
    isInt(value.durationMs)
  );
}

function isStudyEntry(value: unknown): value is StudyEntry {
  if (!isRecord(value)) return false;
  return (
    isIso(value.at) &&
    typeof value.kind === 'string' &&
    SESSION_KINDS.has(value.kind) &&
    isInt(value.ms) &&
    isInt(value.items)
  );
}

function isLessonProgress(value: unknown): value is LessonProgress {
  if (!isRecord(value)) return false;
  return (
    isString(value.lessonId, SCHEMA_LIMITS.shortString) &&
    isIso(value.startedAt) &&
    isNullableIso(value.completedAt) &&
    isWordIdArray(value.introduced)
  );
}

function isResult(value: unknown): value is SessionResult {
  if (!isRecord(value)) return false;
  if (typeof value.kind !== 'string' || !SESSION_KINDS.has(value.kind)) return false;
  if (!isBoundedString(value.label)) return false;
  if (value.lessonId !== undefined && !isString(value.lessonId, SCHEMA_LIMITS.shortString)) return false;
  if (value.mode !== undefined && (typeof value.mode !== 'string' || !PRACTICE_MODES.has(value.mode as PracticeMode))) return false;
  if (!isInt(value.total) || !isInt(value.correct) || !isInt(value.durationMs)) return false;
  if (!isInt(value.newWords)) return false;
  if (!isIso(value.finishedAt)) return false;
  if (!Array.isArray(value.words) || value.words.length > SCHEMA_LIMITS.sessionSteps) return false;
  return value.words.every(
    (word) => isRecord(word) && isBoundedString(word.wordId) && isBool(word.correct)
  );
}

function isStreakSkip(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.date === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
    (value.weekKey === undefined || isBoundedString(value.weekKey)) &&
    (value.createdAt === undefined || isNumericalEpoch(value.createdAt))
  );
}

function isNumericalEpoch(value: unknown): boolean {
  return isNumber(value) && value >= 0;
}

function isNewByDay(value: unknown): boolean {
  if (!isRecord(value)) return false;
  const keys = Object.keys(value);
  if (keys.length > (SCHEMA_LIMITS.newByDay ?? {})) return false;
  return keys.every(
    (key) => /^\d{4}-\d{2}-\d{2}$/.test(key) && isInt(value[key], 0, 100_000)
  );
}

function isCappedArray(value: unknown, max: number, guard: (item: unknown) => boolean): boolean {
  return Array.isArray(value) && value.length <= max && value.every(guard);
}

/** Debug aid: SCHEMA_DEBUG=1 names the failing step on stderr, never a change. */
function bad(step: string): null {
  if (typeof process !== 'undefined' && process.env.SCHEMA_DEBUG === '1') {
    console.error('schema rejected at', step);
  }
  return null;
}

/** The whole learning state, field by field. */
export function isAppState(value: unknown): value is AppState {
  const steps: [string, boolean][] = [
    ['state:root', isRecord(value)],
    ['state:version', isRecord(value) && value.version === 1],
    ['state:scenario', isRecord(value) && isBoundedString(value.scenario)],
    ['state:engine', isRecord(value) && (value.engine === undefined || isEngineStamp(value.engine))],
    ['state:prefs', isRecord(value) && isPrefs(value.prefs)],
    ['state:memory', isRecord(value) && isMemoryMap(value.memory)],
    ['state:reviews', isRecord(value) && isCappedArray((value.reviews ?? []), (SCHEMA_LIMITS.reviews ?? []), isReview)],
    // Absent on a store that predates the ledger; present means authoritative.
    ['state:ledger', isRecord(value) && (value.ledger === undefined ||
      isCappedArray(value.ledger, SCHEMA_LIMITS.ledger, isLedgerEvent))],
    ['state:ledgerHead', isRecord(value) && (value.ledgerHead === undefined || isInt(value.ledgerHead))],
    ['state:mistakes', isRecord(value) && isCappedArray((value.mistakes ?? []), (SCHEMA_LIMITS.mistakes ?? []), isMistake)],
    // A bookmark is an address, not a lookup: any well-formed id is valid.
    ['state:bookmarks', isRecord(value) && isWordIdArray(value.bookmarks, SCHEMA_LIMITS.bookmarks, isRecordId)],
    // A lesson key is an address too (Phase 2): a lesson whose content is not
    // loaded keeps its progress, and the screen that cannot resolve it shows
    // nothing rather than dropping the row.
    ['state:lessons', isRecord(value) && isRecord(value.lessons) &&
      Object.keys(value.lessons).length <= SCHEMA_LIMITS.lessons &&
      Object.keys(value.lessons).every((key) => isRecordId(key)) &&
      Object.values(value.lessons).every(isLessonProgress)],
    ['state:practice', isRecord(value) && isCappedArray(value.practice, SCHEMA_LIMITS.practice, isPractice)],
    ['state:session', isRecord(value) && (value.session === null || isSession(value.session))],
    ['state:streakSkips', isRecord(value) && (value.streakSkips === undefined ||
      isCappedArray(value.streakSkips, SCHEMA_LIMITS.streakSkips, isStreakSkip))],
    ['state:newByDay', isRecord(value) && isNewByDay((value.newByDay ?? {}))],
    ['state:simulatedOffline', isRecord(value) && isBool(value.simulatedOffline)],
    ['state:studyLog', isRecord(value) && isCappedArray(value.studyLog, SCHEMA_LIMITS.studyLog, isStudyEntry)],
    ['state:lastResult', isRecord(value) && (value.lastResult === null || isResult(value.lastResult))],
    ['state:createdAt', isRecord(value) && isIso(value.createdAt)],
  ];
  for (const [step, ok] of steps) {
    if (!ok) {
      bad(step);
      return false;
    }
  }
  return true;
}

/** A chunk descriptor must describe real, bounded chunk ranges. */
export function isProgressDescriptor(value: unknown): value is V4ProgressDescriptor {
  if (!isRecord(value)) return false;
  if (value.version === 2) {
    // Batch 9: explicit immutable keys instead of a per-save prefix.
    if (!isString(value.id, SCHEMA_LIMITS.shortString)) return false;
    const refs = (part: unknown) => {
      if (!isRecord(part)) return false;
      if (!Array.isArray(part.keys) || !Array.isArray(part.hashes)) return false;
      if (part.keys.length !== part.hashes.length) return false;
      if (part.keys.length > SCHEMA_LIMITS.chunks) return false;
      if (!part.keys.every((key) => isString(key, SCHEMA_LIMITS.shortString))) return false;
      if (!part.hashes.every((hash) => isString(hash, SCHEMA_LIMITS.shortString))) return false;
      return isInt(part.count, 0, 1_000_000);
    };
    return (
      refs(value.memory) &&
      refs((value.reviews ?? [])) &&
      // Absent until the store has answered something under Phase 3.
      (value.ledger === undefined || refs(value.ledger))
    );
  }
  if (value.version !== 1) return false;
  if (!isString(value.generation, SCHEMA_LIMITS.shortString)) return false;
  if (!isString(value.prefix, SCHEMA_LIMITS.shortString)) return false;
  const part = (part: unknown, prefix: string) => {
    if (!isRecord(part)) return false;
    return (
      part.prefix === prefix &&
      isInt(part.chunks, 0, SCHEMA_LIMITS.chunks) &&
      isInt(part.count, 0, 1_000_000)
    );
  };
  return (
    part(value.memory, `${value.prefix}m:`) && part((value.reviews ?? []), `${value.prefix}r:`)
  );
}

/** Settings as stored under their own key, validated field by field. */
export function readSettings(value: unknown): Settings | null {
  if (!isRecord(value)) return null;
  // Every field is optional at rest: settings written before a field existed
  // are valid, and the store layers them over the defaults. A field that is
  // present must have the type the code reads it as.
  const optional = (check: (input: unknown) => boolean) => (input: unknown) =>
    input === undefined || check(input);
  const checks: [string, (input: unknown) => boolean][] = [
    ['ttsEnabled', optional(isBool)],
    ['ttsReadWholeCard', optional(isBool)],
    ['ttsAutoPlay', optional(isBool)],
    ['ttsFrontVoiceLang', optional(isLangTag)],
    ['ttsBackVoiceLang', optional(isLangTag)],
    ['offlineCacheEnabled', optional(isBool)],
    ['pwaInstalled', optional(isBool)],
    ['soundEnabled', optional(isBool)],
    ['hapticsEnabled', optional(isBool)],
    [
      'librarySort',
      optional((input) => typeof input === 'string' && LIBRARY_SORTS.has(input)),
    ],
  ];
  for (const [key, check] of checks) {
    if (!check(value[key])) return null;
  }
  return value as unknown as Settings;
}

export function readAppState(value: unknown): AppState | null {
  return isAppState(value) ? value : null;
}

/**
 * The v4 root. Everything a reader touches is checked: the envelope, the
 * library manifest, the full learning state, the legacy rows, settings and the
 * chunk descriptor when one is present.
 */
export function readStorageV4(value: unknown): StorageV4 | null {
  if (!isRecord(value)) return bad('root');
  if (value.version !== STORE_VERSION) return bad('version');
  if (!isIso(value.migratedAt)) return bad('migratedAt');
  if (value.source !== 'v3' && value.source !== 'fresh') return bad('source');
  if (!isRecord(value.library)) return bad('library');
  const library = value.library;
  if (!isCappedArray(library.decks, SCHEMA_LIMITS.decks, (deck) => isRecord(deck) && isBoundedString(deck.id))) return bad('library:decks');
  if (!isCappedArray(library.folders, SCHEMA_LIMITS.folders, (folder) => isRecord(folder) && isBoundedString(folder.id))) return bad('library:folders');
  if (!isRecord(library.gameRecords) || Object.keys(library.gameRecords).length > SCHEMA_LIMITS.gameRecords) return bad('library:gameRecords');
  if (!Object.values(library.gameRecords).every(isRecord)) return bad('library:gameRecordValue');
  if (!isRecord(library.cards)) return bad('library:cards');
  if (!isString(library.cards.key, SCHEMA_LIMITS.shortString) || !isInt(library.cards.count) || !isCappedArray(library.cards.deckIds, SCHEMA_LIMITS.decks, isBoundedString)) return bad('library:cardsFields');
  if (!isAppState(value.learning)) return bad('learning');
  if (!isRecord(value.legacy)) return bad('legacy');
  if (
    !isCappedArray(
      value.legacy.reviewLog,
      SCHEMA_LIMITS.legacyReviews,
      // v3 log rows may name a card the learner created or later deleted, so the
      // row must be well formed rather than resolvable against the course.
      (row) => isRecord(row) && isRecordId(row.cardId)
    )
  ) {
    return bad('legacy:reviewLog');
  }
  if (!isCappedArray(value.legacy.streakSkips, SCHEMA_LIMITS.streakSkips, isStreakSkip)) return bad('legacy:streakSkips');
  if (value.settings !== null && readSettings(value.settings) === null) return bad('settings');
  if (!isBool(value.initialized)) return bad('initialized');
  if (value.progress !== undefined && !isProgressDescriptor(value.progress)) return bad('progress');
  if (value.revision !== undefined && !isInt(value.revision)) return bad('revision');
  if (value.writerId !== undefined && !isString(value.writerId, SCHEMA_LIMITS.shortString)) return bad('writerId');
  if (value.updatedAt !== undefined && !isIso(value.updatedAt)) return bad('updatedAt');
  if (value.backupPrunedAt !== undefined && !isIso(value.backupPrunedAt)) return bad('backupPrunedAt');
  return value as unknown as StorageV4;
}
