import { create } from 'zustand';
import {
  attemptAnswer,
  attemptMatch,
  attemptRating,
  attemptUndo,
  buildLessonSession,
  buildPracticeSession,
  buildReviewSession,
  continueSession,
  discardSession,
  noteSessionActivity,
  pauseSession,
  prepareSession,
  revealAnswer,
  resumeSession,
  type EngineFailure,
  type EngineResult,
  type MatchTap,
} from '../services/engines/session';
import type {
  AppState,
  LevelCode,
  PracticeMode as Mode,
  PracticeScope,
  Rating,
} from '../services/engines/types';
import {
  initialAppState,
  loadLearningSnapshot,
  readLatestLearningState,
  saveLearningState,
  subscribeToLearningRoot,
  type LearningSaveResult,
  type LearningSnapshot,
  type RootExpectation,
  type RootToken,
} from '../services/storage/learning';
import { mergeLearningStates } from '../services/storage/merge';
import { ensureSchedulingEngine, ensureSessionSchedulingEngine } from '../services/memory-engin/install';
import { installedSchedulingEngine, isNewLibrary } from '../services/memory-engin/live';
import { currentLearningStorage } from '../services/storage/backend';
import {
  defaultEngineMarker,
  ensureDefaultEngine,
  isEngineSetupProblem,
} from '../services/storage/engineDefault';

/**
 * Shown when an answer repaired an unreadable stored schedule. The repair keeps
 * the learner's counters and first-introduction date, but it changes the card's
 * schedule, so it is never silent.
 */
export const REPAIR_NOTICE =
  "One word's saved schedule was unreadable. Its review history was kept and the word was rescheduled.";

export type SaveNotice = {
  kind: 'quota' | 'unavailable' | 'trimmed' | 'conflict';
  message: string;
};

/**
 * What a bookmark tap did. `ok: false` means the shelf was put back the way it
 * was: a saved mark on screen that the device did not keep is not a save.
 */
export type BookmarkResult =
  | { ok: true; saved: boolean }
  | { ok: false; saved: boolean; message: string };

type LearningStore = {
  state: AppState;
  loaded: boolean;
  loadError: string | null;
  /**
   * The last answer, rating, match or undo the engine refused. The screen can
   * show it; the state it refused was left exactly as it was.
   */
  actionError: EngineFailure | null;
  clearActionError: () => void;
  /**
   * Set when an activated store's scheduler could not load. Answers still record
   * their evidence, but no due date moves until this clears — never a silent
   * fallback to the previous engine.
   */
  engineIssue: string | null;
  /**
   * What the one-time move onto FSRS-7 is doing, or why it did not happen.
   * Shown as a notice so the first launch of an older library is never silent,
   * and so a refusal reaches a learner without a console.
   */
  engineNotice: string | null;
  /**
   * One line, once, when an answer had to repair an unreadable schedule. The
   * counters and introduction date were kept; the learner is told instead of the
   * repair happening silently. Cleared when a new session starts.
   */
  repairNotice: string | null;
  /** Quiet, non-blocking banner state; null while saves are durable. */
  saveNotice: SaveNotice | null;
  /** Revision of the root this tab last loaded or wrote. */
  storageRevision: number;
  /**
   * The exact root this tab's state is built on. A save carries it, so a foreign
   * commit is detected even when the other tab happened to compute the same
   * revision number.
   */
  storageToken: RootToken;
  load: () => Promise<void>;
  adoptExternal: () => Promise<void>;
  startLesson: (lessonId: string) => boolean;
  startReview: () => boolean;
  startPractice: (mode: Mode, scope?: PracticeScope) => boolean;
  choose: (optionId: string) => void;
  answerText: (typed: string) => void;
  next: () => void;
  reveal: () => void;
  rate: (rating: Rating) => void;
  /** Load the FSRS-7 scheduler when a session is about to schedule a card. */
  prepareScheduler: () => Promise<void>;
  undo: () => void;
  match: (taps: MatchTap[]) => void;
  pause: () => void;
  resume: () => void;
  discard: () => void;
  /** Write the current state again, after a refused save. */
  retrySave: () => Promise<LearningSaveResult>;
  toggleBookmark: (wordId: string) => Promise<BookmarkResult>;
  setLevel: (level: LevelCode) => void;
  setPrefs: (patch: Partial<AppState['prefs']>) => void;
  setOffline: (offline: boolean) => void;
  clearResult: () => void;
};

let loadedOnce = false;
let inFlightLoad: Promise<void> | null = null;
let pendingSaves = 0;

/** User-facing text for a refused engine call. */
const ENGINE_MESSAGES: Record<EngineFailure, string> = {
  'no-session': 'There is no active session.',
  'session-finished': 'This session has already finished.',
  'wrong-step': 'This screen is out of date. Reopen the session.',
  'unknown-word': 'That word is no longer in the course.',
  'invalid-option': 'That answer was not one of the choices.',
  'invalid-answer': 'Type an answer first.',
  'duplicate-answer': 'That answer was already recorded.',
  'round-incomplete': 'Match every pair before finishing the round.',
  'round-invalid': 'That round did not match the pairs on screen.',
  'not-revealed': 'Reveal the answer before rating it.',
  'nothing-to-undo': 'There is nothing to undo.',
  'engine-unavailable': 'Scheduling is paused until the memory engine loads. Reopen Memora to retry.',
  'model-unavailable': 'Scheduling is paused until the memory engine loads. Reopen Memora to retry.',
  'invalid-record': "This word's saved schedule could not be read, so the answer was kept but not scheduled. Its history is intact.",
  'invalid-input': 'That answer could not be scheduled. Try it again.',
  'not-scheduled': 'This card has no schedule yet, so there was nothing to advance.',
  'scheduler-failed': 'The scheduler could not place this card. Your answer was not added to its schedule; try again.',
  'policy-invalid': 'The scheduling policy could not be read, so nothing was scheduled.',
};

export function engineMessage(reason: EngineFailure): string {
  return ENGINE_MESSAGES[reason];
}

/** A restored session starts paused; its screen opens the clock explicitly. */
function restoredState(state: AppState): AppState {
  // Drop cards whose word is no longer bundled before the session is resumed,
  // so an interrupted session continues instead of being discarded whole.
  const prepared = prepareSession(state);
  if (!prepared.session?.activeSince) return prepared;
  return { ...prepared, session: { ...prepared.session, activeSince: null } };
}

export const useLearningStore = create<LearningStore>((set, get) => {
  let stopExternal: (() => void) | null = null;

  const adopt = (snapshot: LearningSnapshot) => {
    // Another tab may have activated or deactivated the engine; the switch is a
    // store field, so adopting the store also adopts its scheduler.
    void ensureSchedulingEngine(snapshot.state).then((installed) =>
      set({ engineIssue: installed.ok ? null : installed.message })
    );
    const current = get().storageToken;
    const token: RootToken = { revision: snapshot.revision, writerId: snapshot.writerId };
    if (token.revision === current.revision && token.writerId === current.writerId) return;
    // An older revision from this same writer is our own late write arriving
    // after a newer one; never move backwards. A different writer is always
    // adopted, including a restore that reset the revision to a lower number.
    if (token.revision < current.revision && token.writerId === current.writerId) return;
    set({
      state: restoredState(snapshot.state),
      storageRevision: token.revision,
      storageToken: token,
      loaded: true,
    });
  };

  /** Quiet notice text for a save that had to reclaim space. */
  const trimNotice = (trimmed: { progressKeys: number; backup: boolean }): string | null => {
    if (trimmed.progressKeys === 0 && !trimmed.backup) return null;
    const parts: string[] = [];
    if (trimmed.progressKeys > 0) parts.push('old cached chunks');
    if (trimmed.backup) parts.push('the v3 rollback backup');
    return `Storage was full. Memora removed ${parts.join(' and ')} to keep saving; your current progress is intact.`;
  };

  const MAX_CONFLICT_RETRIES = 3;

  /**
   * Save, and on a revision conflict merge instead of overwriting.
   *
   * A conflict means another tab committed while this tab was editing, so the
   * stored root is no longer the one this snapshot was built on. Writing anyway
   * would delete that tab's answers. This re-reads, merges both states field by
   * field (`mergeLearningStates`), and retries against the newer token a bounded
   * number of times. The bound matters: a permanently contended tab must not
   * spin forever, and when the retries run out the merged state stays in memory
   * and a quiet banner says the answers are not durable yet. Visible, never
   * silently dropped.
   */
  const saveWithMerge = async (snapshot: AppState): Promise<LearningSaveResult> => {
    let pending = snapshot;
    let expected: RootExpectation = get().storageToken;
    let result = await saveLearningState(pending, undefined, expected);

    for (
      let attempt = 0;
      attempt < MAX_CONFLICT_RETRIES && !result.ok && result.conflict;
      attempt += 1
    ) {
      let latest: LearningSnapshot | null = null;
      try {
        latest = await readLatestLearningState();
      } catch {
        latest = null;
      }
      if (!latest) break;
      pending = mergeLearningStates(latest.state, pending);
      expected = { revision: latest.revision, writerId: latest.writerId };
      set({
        state: mergeLearningStates(latest.state, get().state),
        storageRevision: latest.revision,
        storageToken: expected,
      });
      result = await saveLearningState(pending, undefined, expected);
    }
    return result;
  };

  /**
   * Write a state and report the outcome.
   *
   * `commit` is the fire-and-forget form every answer uses; a bookmark needs the
   * answer, because a save that failed must not stay on screen (5.0, Save).
   */
  const persist = (nextState: AppState): Promise<LearningSaveResult> => {
    // Persist active study time with every session change. Hidden-tab and
    // pagehide handlers close the interval before this runs.
    const noted = noteSessionActivity(nextState, new Date());
    // The first save of a new library carries the FSRS-7 marker. The engine is
    // installed when a session starts, so the answer that records the first word
    // also records which scheduler produced it, and the next launch reads the
    // library as activated instead of new.
    const engine = installedSchedulingEngine();
    const next: AppState =
      engine && isNewLibrary(get().state) && !noted.engine
        ? { ...noted, engine: defaultEngineMarker(engine, new Date()) }
        : noted;
    // Commit to memory first. A failed storage write must never roll back the
    // answer the learner just gave or interrupt the session.
    set({ state: next });
    pendingSaves += 1;
    return saveWithMerge(next)
      .then((result) => {
        if (result.ok) {
          set({
            storageRevision: result.token.revision,
            storageToken: result.token,
          });
          const trimmed = trimNotice(result.trimmed);
          set({ saveNotice: trimmed ? { kind: 'trimmed', message: trimmed } : null });
          return result;
        }
        if (result.conflict) {
          set({
            saveNotice: {
              kind: 'conflict',
              message:
                'Another tab keeps saving this library. Your answers are kept in this tab and will be merged when the other tab is closed.',
            },
          });
          return result;
        }
        const message = result.error.quotaExceeded
          ? 'Storage is full. Progress isn’t being saved in this browser; this session will continue.'
          : 'Progress isn’t being saved in this browser. This session will continue.';
        if (get().saveNotice?.message !== message) {
          set({
            saveNotice: {
              kind: result.error.quotaExceeded ? 'quota' : 'unavailable',
              message,
            },
          });
        }
        return result;
      })
      .finally(() => {
        pendingSaves = Math.max(0, pendingSaves - 1);
      });
  };

  const commit = (nextState: AppState) => {
    if (nextState === get().state) return;
    void persist(nextState);
  };

  const run = (fn: (state: AppState) => AppState) => {
    commit(fn(get().state));
  };

  /**
   * Adopt an engine result. Accepted work is committed once; a refusal commits
   * nothing and only exposes the reason, so the screen can show it without the
   * progress having moved.
   */
  const apply = (result: EngineResult) => {
    if (result.ok) {
      set({
        actionError: null,
        ...(result.repairedWordId ? { repairNotice: REPAIR_NOTICE } : {}),
      });
      commit(result.state);
      return;
    }
    set({ actionError: result.reason });
  };

  return {
    state: initialAppState(),
    loaded: false,
    loadError: null,
    actionError: null,
    engineIssue: null,
    engineNotice: null,
    repairNotice: null,
    saveNotice: null,
    storageRevision: 0,
    storageToken: { revision: 0, writerId: null },

    load: async () => {
      if (loadedOnce) {
        set({ loaded: true });
        return;
      }
      // One hydration per process, even when a development build mounts effects
      // twice. Two concurrent loads resolve out of order, and the later result
      // (an older snapshot) would overwrite a session the learner has already
      // started — the storage layer is async now, so that window is real.
      if (inFlightLoad) return inFlightLoad;

      const hydrate = async (): Promise<void> => {
      set({ loadError: null });
      try {
        // E2E seam: tests can hold hydration open to inspect the skeleton.
        // Development only, and empty unless a test sets the session key.
        let testDelay = 0;
        if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') {
          testDelay = Number(window.sessionStorage?.getItem('memora:test:hydrate-delay') ?? 0);
        }
        if (Number.isFinite(testDelay) && testDelay > 0) {
          await new Promise((resolve) => setTimeout(resolve, testDelay));
        }
        let snapshot = await loadLearningSnapshot();
        loadedOnce = true;
        // FSRS-7 is the default: a library that is still on the old record is
        // moved once, here, before the first screen reads a due date. The move
        // is the same all-or-nothing migration Settings offers, so a library it
        // cannot complete is left exactly as it was and the reason is shown.
        let engineNotice: string | null = null;
        try {
          const setup = await ensureDefaultEngine({
            storage: currentLearningStorage(),
            onStatus: (text) => set({ engineNotice: text }),
          });
          if (setup.status === 'activated' || setup.status === 'rolled-back') {
            // Read the root that was just written, not the one hydration started
            // from: the storage layer caches the process's first root, so asking
            // it again would hand back the pre-move library.
            snapshot = (await readLatestLearningState(currentLearningStorage())) ?? snapshot;
          }
          if (isEngineSetupProblem(setup)) {
            engineNotice = 'message' in setup ? setup.message : null;
          }
        } catch {
          engineNotice =
            'The new scheduler could not be set up, so your library is unchanged and keeps working. Reopen Memora to try again.';
        }
        // An activated store schedules on FSRS-7; installing the engine is part
        // of hydration, so a failure shows before the first answer, not after it.
        const installed = await ensureSchedulingEngine(snapshot.state);
        set({
          state: restoredState(snapshot.state),
          storageRevision: snapshot.revision,
          storageToken: { revision: snapshot.revision, writerId: snapshot.writerId },
          engineIssue: installed.ok ? null : installed.message,
          engineNotice,
          loaded: true,
        });
        if (!stopExternal) {
          stopExternal = subscribeToLearningRoot((external) => {
            // While this tab has saves queued, let those finish; a stale write
            // becomes a revision conflict and adopts afterwards.
            if (pendingSaves === 0) adopt(external);
          });
        }
      } catch (error) {
        console.error('Failed to load learning state:', error);
        set({ loadError: 'Your learning progress could not be read.' });
      }
      };

      inFlightLoad = hydrate();
      try {
        await inFlightLoad;
      } finally {
        inFlightLoad = null;
      }
    },

    adoptExternal: async () => {
      try {
        const snapshot = await readLatestLearningState();
        if (snapshot) adopt(snapshot);
      } catch {
        // The existing notice already says saving is unavailable.
      }
    },

    startLesson: (lessonId) => {
      if (get().state.session) return false;
      const session = buildLessonSession(lessonId);
      if (!session) return false;
      set({ repairNotice: null });
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    startReview: () => {
      if (get().state.session) return false;
      const session = buildReviewSession(get().state);
      if (!session) return false;
      set({ repairNotice: null });
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    startPractice: (mode, scope = 'ALL') => {
      if (get().state.session) return false;
      const session = buildPracticeSession(get().state, mode, new Date(), scope);
      if (!session) return false;
      set({ repairNotice: null });
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    clearActionError: () => set({ actionError: null }),

    choose: (optionId) => apply(attemptAnswer(get().state, { kind: 'option', optionId })),

    answerText: (typed) => apply(attemptAnswer(get().state, { kind: 'text', text: typed })),

    next: () => run((state) => (state.session ? continueSession(state) : state)),
    reveal: () => run((state) => (state.session ? revealAnswer(state) : state)),
    prepareScheduler: async () => {
      const outcome = await ensureSessionSchedulingEngine(get().state);
      set({ engineIssue: outcome.ok ? null : outcome.message });
    },
    rate: (rating) => apply(attemptRating(get().state, rating)),
    undo: () => apply(attemptUndo(get().state)),
    match: (taps) => apply(attemptMatch(get().state, taps)),
    pause: () => run((state) => (state.session ? pauseSession(state) : state)),
    resume: () => run((state) => (state.session ? resumeSession(state) : state)),
    discard: () => run((state) => discardSession(state)),

    /** The write-failure row's Try again: one more attempt, same state. */
    retrySave: () => persist(get().state),

    toggleBookmark: async (wordId) => {
      const before = get().state;
      const exists = before.bookmarks.includes(wordId);
      // The list moves first so a tap answers at once; the write then decides
      // whether the move stays.
      const result = await persist({
        ...before,
        bookmarks: exists
          ? before.bookmarks.filter((id) => id !== wordId)
          : [...before.bookmarks, wordId],
      });
      if (result.ok) return { ok: true, saved: !exists };
      // A refused write is undone, so the shelf never shows a mark the device
      // does not hold (5.0 Phase 4: "a failed write reverts the change").
      set({ state: { ...get().state, bookmarks: before.bookmarks } });
      return {
        ok: false,
        saved: exists,
        message: result.error.quotaExceeded
          ? 'Storage is full, so the saved list did not change.'
          : 'This browser refused the write, so the saved list did not change.',
      };
    },

    setLevel: (level) => {
      const state = get().state;
      commit({ ...state, prefs: { ...state.prefs, level } });
    },

    setPrefs: (patch) => {
      const state = get().state;
      commit({ ...state, prefs: { ...state.prefs, ...patch } });
    },

    setOffline: (offline) => {
      const state = get().state;
      commit({ ...state, simulatedOffline: offline });
    },

    clearResult: () => {
      const state = get().state;
      if (!state.lastResult) return;
      commit({ ...state, lastResult: null });
    },
  };
});
