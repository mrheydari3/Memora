/**
 * Core data types for Memora flashcard app.
 *
 * These types represent the single source of truth for the data model.
 * They are used by the repository, stores, and UI components.
 */

// ---- Card Content -----------------------------------------------------------

export type CardSide = {
  text: string;
  imageUri?: string | null;
  /** Text direction flag — 'ltr' or 'rtl'. Does NOT affect app chrome. */
  direction: 'ltr' | 'rtl';
};

// ---- FSRS State -------------------------------------------------------------

export type FSRSState = 'New' | 'Learning' | 'Review' | 'Relearning';

export type FSRSCardState = {
  due: string; // ISO date string
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  state: FSRSState;
  last_review: string | null; // ISO date string or null
  /**
   * Index into ts-fsrs's learning steps. Optional because cards saved before
   * this field existed don't have it; treat a missing value as 0.
   */
  learning_steps?: number;
};

// ---- Flashcard --------------------------------------------------------------

export type Flashcard = {
  id: string;
  deckId: string;
  front: CardSide;
  back: CardSide;
  example?: string;
  synonyms?: string;
  /**
   * The learner's own note for this card. Optional: cards saved before notes
   * existed simply have none. Written from Study and shown with the answer.
   */
  note?: string;
  /**
   * Bookmark toggled from the Study tray. Optional so a card saved before
   * marking existed reads as unmarked instead of needing a migration.
   */
  marked?: boolean;
  /**
   * The card's own tint, from the palette (a user choice, not a design colour).
   * It washes the card face so a deck can be read in blocks; absent means the
   * card keeps the plain glass face.
   */
  color?: string;
  createdAt: number; // epoch ms
  fsrs: FSRSCardState;
};

// ---- Deck -------------------------------------------------------------------

export type AlgorithmPreset = 'fsrs' | 'fast' | 'general';

/**
 * A folder groups decks for browsing. It owns nothing: deleting one only clears
 * `Deck.folderId`, so no card, schedule or review is ever at risk.
 */
export type DeckFolder = {
  id: string;
  name: string;
  createdAt: number;
  /** Material icon the folder wears; absent on folders saved before this existed. */
  icon?: string;
  /** Folder tint, from the same palette as a deck's colour. */
  color?: string;
  /** Epoch ms when pinned; null/absent means normal order. */
  pinnedAt?: number | null;
};

export type Deck = {
  id: string;
  name: string;
  description?: string;
  icon: string; // material icon name
  color: string; // accent tint for the icon tile
  rating?: number; // community rating (0-5)
  /**
   * The language the card fronts are written in, as a BCP-47 tag ('de-DE',
   * 'en-US'). It names the front line in Study and picks the voice that reads
   * it. Optional: a deck saved before this existed, or one imported without a
   * declared language, falls back to the global TTS front voice.
   */
  frontLanguage?: string;
  algorithmPreset: AlgorithmPreset;
  newCardsPerDay: number; // default 20
  maxCardsPerDay: number; // default 80
  shuffleCards: boolean; // default true
  /**
   * User-controlled adaptive queue order. Optional so decks saved before this
   * existed keep their original due order; new decks turn it on explicitly.
   * It only ranks cards the existing scheduler already made due.
   */
  adaptiveOrdering?: boolean;
  learningSteps: string[]; // e.g. ['12 hours','1 day','2 days','3 days'] (SM-2 only)
  masteredIntervalMultiplier: number; // default 2.5 (SM-2 only)
  /**
   * FSRS-6 parameters. Optional so decks saved before this existed keep
   * working; data/fsrs-params.ts resolves the defaults (Anki-compatible).
   */
  requestRetention?: number; // desired retention, 0.70–0.97
  maximumInterval?: number; // days
  enableFuzz?: boolean;
  enableShortTerm?: boolean;
  fsrsLearningSteps?: string[]; // StepUnit, e.g. ['1m','10m']
  fsrsRelearningSteps?: string[]; // StepUnit, e.g. ['10m']
  createdAt: number;
  archivedAt?: number | null;
  saved?: boolean; // bookmark state on Library cards
  /** Optional browsing folder. Absent on decks saved before folders existed. */
  folderId?: string | null;
  /** Epoch ms when pinned; null/absent means normal order. */
  pinnedAt?: number | null;
};

// ---- Review Log -------------------------------------------------------------

export type Rating = 1 | 2 | 3 | 4; // Again=1, Hard=2, Good=3, Easy=4

/**
 * The pre-review memory state of a card, mirroring ts-fsrs's ReviewLog.
 * It is what `rollback()` needs to undo a review exactly, and what the FSRS
 * optimizer will train on once there is enough history.
 */
export type FSRSLogSnapshot = {
  rating: Rating;
  state: FSRSState; // state BEFORE this review
  due: string; // ISO — the due date the card had when it was answered
  stability: number; // stability BEFORE this review
  difficulty: number; // difficulty BEFORE this review
  elapsedDays: number;
  lastElapsedDays: number;
  scheduledDays: number;
  learningStep: number;
  review: number; // epoch ms
};

export type ReviewLogEntry = {
  cardId: string;
  deckId: string;
  rating: Rating;
  reviewedAt: number; // epoch ms
  elapsedMs: number;
  cardWasNew?: boolean; // enables Anki-style "new cards per day" caps from the log
  /** State before the review, for schedulers that do not emit an FSRS log (SM-2). */
  stateBefore?: FSRSState;
  /** Present for FSRS reviews; absent on entries written before this existed. */
  fsrs?: FSRSLogSnapshot;
};

// ---- Streak Rest Days -------------------------------------------------------

/**
 * One protected rest day. The date is a local YYYY-MM-DD key; weekKey is the
 * ISO Monday–Sunday identifier derived from it. Only these records are stored;
 * availability and streaks are derived from them.
 */
export type StreakSkip = {
  date: string;
  weekKey: string;
  createdAt: number;
};

// ---- Settings ---------------------------------------------------------------

/** How the Home shelf orders its folders and decks, after pins. */
export type LibrarySort = 'manual' | 'due' | 'name' | 'recent';

export type Settings = {
  ttsEnabled: boolean;
  ttsReadWholeCard: boolean;
  ttsAutoPlay: boolean;
  ttsFrontVoiceLang: string; // BCP-47, e.g. 'de-DE'
  ttsBackVoiceLang: string; // e.g. 'en-US'
  offlineCacheEnabled: boolean;
  pwaInstalled: boolean;
  /** Quiz sound effects. Optional so settings saved before the game keep working. */
  soundEnabled?: boolean;
  /**
   * Global tactile feedback for navigation, actions and learning. Optional for
   * the same reason; a missing value means enabled.
   */
  hapticsEnabled?: boolean;
  /**
   * Animated destination icons. Optional, and a missing value means enabled, so a
   * profile saved by an earlier build keeps its defaults instead of collapsing.
   *
   * Independent of `hapticsEnabled`: turning icons off changes the movement and
   * never the information, and turning feedback off never stops an icon.
   */
  animatedIconsEnabled?: boolean;
  /**
   * `system` follows the OS reduced-motion setting; `reduced` asks for less motion
   * regardless of it. The OS setting always wins over this value.
   */
  motionPreference?: 'system' | 'reduced';
  /** Home shelf order. Optional so settings saved before sorting keep working. */
  librarySort?: LibrarySort;
};

// ---- Quiz Game --------------------------------------------------------------

/**
 * Per-deck quiz record. The game itself is stateless; only the best run is kept
 * so the start card can show something worth beating.
 */
export type GameRecord = {
  deckId: string;
  bestScore: number;
  bestCombo: number;
  plays: number;
  lastPlayedAt: number; // epoch ms
};

// ---- Scheduler Engine Interface ---------------------------------------------

export type RatingButtonLabel = {
  rating: Rating;
  label: string; // interval preview label e.g. "<12h", "1.2mo", or just "Again" for fast
};

export type ScheduleResult = {
  updatedCard: Flashcard;
  intervalPreviewLabel: string;
  /** Raw FSRS review log (absent for Fast Repetition, which does not schedule). */
  log?: FSRSLogSnapshot;
};

export type IntervalPreviews = RatingButtonLabel[];

export interface SchedulerEngine {
  /** Compute the 4 interval-preview labels before the user picks, for the rating-button row. */
  getIntervalPreviews(card: Flashcard, now?: Date): IntervalPreviews;
  /** Apply the user's chosen rating and return the updated card + summary label. */
  schedule(card: Flashcard, rating: Rating, now?: Date): ScheduleResult;
  /** FSRS only: current recall probability 0–1, or null for a never-reviewed card. */
  getRetrievability?(card: Flashcard, now?: Date): number | null;
  /** FSRS only: rebuild the pre-review card from the post-review card + its log. */
  rollback?(card: Flashcard, log: FSRSLogSnapshot): Flashcard | null;
}