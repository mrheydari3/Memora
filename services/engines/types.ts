/**
 * Domain types for the learning engines.
 *
 * Deliberately separate from `data/types.ts`: the engines model a fixed
 * curriculum with per-word memory state, not decks and cards. Keeping their own
 * types means no storage module is imported into the engines, so the engines
 * stay pure and testable.
 */

export type LevelCode = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';

export type VocabWord = {
  /** Stable id from the curriculum: `en-a1-0001`. Survives content corrections. */
  id: string;
  /** CEFR level the word was bundled under; the stable id already encodes it. */
  level: LevelCode;
  /** English headword. */
  en: string;
  /** Persian meaning as bundled. Displayed verbatim, RTL. */
  fa: string;
  /** First bundled English example sentence, when the source has one. */
  example?: string;
  /**
   * The further example sentences, in order. The pack ships two per word (the
   * bundled sentence plus one written for it), so the card can show the word at
   * work twice without inventing a sentence it cannot vouch for.
   */
  examples?: string[];
};

export type MemoryState = 'New' | 'Learning' | 'Review' | 'Relearning';

/** A word's memory record. `state` mirrors FSRS; the rest is bookkeeping. */
export type Memory = {
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  state: MemoryState;
  lastReview: string | null;
  learningSteps: number;
  /** How many times the word has been displayed in a lesson. */
  exposures: number;
  correct: number;
  wrong: number;
  introducedAt: string | null;
  /** Last rating given (1 Again … 4 Easy), for weakness reasoning. */
  lastRating: Rating | null;
  /**
   * FSRS-7 durability of the fast trace. Written by the engine migration from
   * replayed history, never copied or invented; absent on an FSRS-6 record and
   * on a card whose history could not reconstruct a state.
   */
  stabilityFast?: number;
  /** Which model produced this record. Absent on an FSRS-6 record. */
  model?: {
    engine: string;
    model: string;
    library: string;
    weights: string;
    policy: string;
  };
  /**
   * A retained FSRS-6 record the migration could not rebuild (reason + time).
   * It stays readable and schedulable by the old engine; it is never reported
   * as migrated.
   */
  legacy?: { reason: string; at: string };
};

export type Rating = 1 | 2 | 3 | 4;

export type ReviewEvent = {
  id: string;
  wordId: string;
  at: string;
  rating: Rating;
  correct: boolean;
  /** Only lesson and scheduled review may affect FSRS; practice never does. */
  source: 'lesson' | 'review';
  /**
   * The scheduler state the word was in before this rating. A Learning or
   * Relearning repeat is an FSRS intra-day step, not a scheduled review, so it
   * must not consume the day's review allowance — the same rule the deck queue
   * applies. Absent on rows written before this field existed; those keep
   * counting as scheduled reviews.
   */
  stateBefore?: MemoryState;
};

/**
 * One learning event: the canonical evidence (ADR 0005, Phase 3).
 *
 * A graded answer appends one row, whatever the exercise was; practice appends
 * one too, because a practice answer is evidence even though it never
 * reschedules a word. Rows are never edited: an undo removes the answer row and
 * appends a compensating row that names the sequence it voided.
 */
export type LedgerEvent = {
  /** Monotonic position in this store's ledger. Never reused, even after undo. */
  seq: number;
  /** Row identity. Equals the review row's id for a graded answer. */
  id: string;
  /** Idempotency key: session + card + which appearance of that card. */
  key: string;
  wordId: string;
  at: string;
  /** `answer` is one graded interaction; `undo` records a removal. */
  kind: 'answer' | 'undo';
  /** Only lesson and scheduled review reschedule; practice is evidence only. */
  source: 'lesson' | 'review' | 'practice';
  /** The grade; null for practice (never rescheduled) and for an undo row. */
  rating: Rating | null;
  /** Null only on an undo row, where correctness is not a property of it. */
  correct: boolean | null;
  /** How the word was tested: a step kind, or `rate`. */
  exercise: string;
  /** Copied from a review row by the Phase 4 backfill, never observed directly. */
  backfilled?: true;
  /** Undo rows only: the `seq` this row voids. */
  voids?: number;
};

export type MistakeEvent = {
  id: string;
  wordId: string;
  at: string;
  exercise: string;
  chosen: string;
  expected: string;
};

export type LessonProgress = {
  lessonId: string;
  startedAt: string;
  completedAt: string | null;
  /** Words whose recall was answered — display alone does not count. */
  introduced: string[];
};

export type PracticeMode =
  | 'quick'
  | 'reverse'
  | 'spelling'
  | 'listening'
  | 'matching'
  | 'cloze'
  | 'speed'
  | 'difficult'
  | 'mixed';

export type PracticeResult = {
  id: string;
  mode: PracticeMode;
  at: string;
  total: number;
  correct: number;
  durationMs: number;
};

export type Prefs = {
  level: LevelCode;
  dailyNewGoal: number;
  dailyReviewLimit: number;
  voice: 'en-US' | 'en-GB';
  speechRate: number;
  autoPronounce: boolean;
  sound: boolean;
  haptics: boolean;
  reducedMotion: boolean;
  offlineCache: boolean;
  onboardingComplete: boolean;
};

export type Step =
  | { kind: 'intro'; wordId: string }
  | {
      kind: 'choice';
      wordId: string;
      direction: 'en-fa' | 'fa-en';
      prompt: string;
      options: { id: string; text: string; correct: boolean }[];
      /** Listening exercises hide the prompt and rely on speech playback. */
      audio?: boolean;
    }
  | {
      kind: 'spell';
      wordId: string;
      prompt: string;
      hint: string;
    }
  | {
      kind: 'cloze';
      wordId: string;
      before: string;
      after: string;
      answer: string;
      hint: string;
    }
  | { kind: 'match'; wordId: string; pairs: { id: string; en: string; fa: string }[] }
  | { kind: 'rate'; wordId: string };

export type Answer = {
  wordId: string;
  stepIndex: number;
  correct: boolean;
  chosen: string;
  expected: string;
  at: string;
  /**
   * Idempotency key: session id + card id + which appearance of that card.
   * Stable across a double tap, a retried frame and an adopted duplicate, which
   * a timestamp is not. Optional because sessions persisted before it existed
   * are keyed from their step index and word id instead.
   */
  key?: string;
};

/**
 * What a practice run draws its words from: one level, every level, or the
 * shelf the learner saved. `SAVED` is a 5.0 scope and changes no stored shape:
 * it is the bookmark list the library already holds.
 */
export type PracticeScope = LevelCode | 'ALL' | 'SAVED';

export type ActiveSession = {
  id: string;
  kind: 'lesson' | 'review' | 'practice';
  mode?: PracticeMode;
  lessonId?: string;
  /** Practice source: the chosen level, every level, or the saved shelf. */
  scope?: PracticeScope;
  label: string;
  steps: Step[];
  index: number;
  answers: Answer[];
  /** Stable denominator: set when the session is created and never recomputed. */
  total: number;
  startedAt: string;
  /** Active study time already closed into intervals. */
  activeMs?: number;
  /** Start of the open interval, or null while the session is paused. */
  activeSince?: string | null;
  /** Closed active intervals, for per-day study attribution. */
  activeIntervals?: { start: string; end: string }[];
  revealed: boolean;
  /** Set while the current step shows corrective feedback, before continuing. */
  feedback: { correct: boolean; chosen: string; expected: string } | null;
  /** Weighted units completed. A matching round counts once per pair. */
  done: number;
  finished: boolean;
  /**
   * Pre-review memory snapshots, newest last, for review undo. `key` and
   * `reviewId` identify the exact answer and ledger row this step wrote, so an
   * undo removes that row and no other.
   */
  undo: { wordId: string; before: Memory; after: Memory; key?: string; reviewId?: string }[];
  /** Words answered for the first time in this session (lessons only). */
  newlyIntroduced?: number;
};

export type SessionResult = {
  kind: 'lesson' | 'review' | 'practice';
  label: string;
  lessonId?: string;
  mode?: PracticeMode;
  /**
   * The practice scope the run studied (a level, every level, or the saved
   * shelf). Copied from the session when it finishes, so the result can name the
   * same scope the session header named (B6). Absent on results written before
   * 5.0.
   */
  scope?: PracticeScope;
  total: number;
  correct: number;
  durationMs: number;
  /** Words whose recall was answered for the first time in this session. */
  newWords: number;
  words: { wordId: string; correct: boolean }[];
  finishedAt: string;
};

export type StudyEntry = {
  at: string;
  kind: 'lesson' | 'review' | 'practice';
  ms: number;
  items: number;
};

export type AppState = {
  version: 1;
  scenario: string;
  /**
   * Set once when the stored model has been migrated to FSRS-7. Its presence is
   * the idempotency marker: a second run reports `already-migrated` instead of
   * replaying anything.
   */
  engine?: {
    id: 'FSRS-7';
    model: string;
    library: string;
    weights: string;
    policy: string;
    migratedAt: string;
    from: 'FSRS-6';
  };
  /**
   * Set when the learner deliberately returns to the previous scheduler. Launch
   * reads this before anything else and never migrates an opted-out library, so
   * the choice survives reloads; an explicit switch back to FSRS-7 clears it.
   */
  engineOptOut?: {
    at: string;
    from: 'FSRS-7';
  };
  prefs: Prefs;
  memory: Record<string, Memory>;
  reviews: ReviewEvent[];
  /**
   * The learning event ledger. Absent means the store predates it and seeds
   * itself from `reviews` on load; present — even empty — means the ledger is
   * authoritative for everything answered since.
   */
  ledger?: LedgerEvent[];
  /** Highest sequence number ever assigned, so an undo never reuses one. */
  ledgerHead?: number;
  mistakes: MistakeEvent[];
  bookmarks: string[];
  lessons: Record<string, LessonProgress>;
  practice: PracticeResult[];
  session: ActiveSession | null;
  /** Local days covered by the weekly rest-day allowance (legacy v3 skips). */
  streakSkips?: { date: string; weekKey?: string; createdAt?: number }[];
  /** Words introduced per local date key, for the daily new-word plan. */
  newByDay: Record<string, number>;
  /** Simulated device state for the offline journey. */
  simulatedOffline: boolean;
  /** Completed sessions, for recorded study time. */
  studyLog: StudyEntry[];
  /** The result screen reads this; sessions clear themselves when they finish. */
  lastResult: SessionResult | null;
  createdAt: string;
};
