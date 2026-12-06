import { create } from 'zustand';
import {
  buildLessonSession,
  buildPracticeSession,
  buildReviewSession,
  continueSession,
  discardSession,
  evaluateText,
  expectedAnswer,
  currentStep,
  noteSessionActivity,
  pauseSession,
  rateReview,
  revealAnswer,
  resumeSession,
  submitAnswer,
  submitMatchRound,
  undoLastReview,
} from '../services/engines/session';
import type {
  AppState,
  LevelCode,
  PracticeMode as Mode,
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

export type SaveNotice = {
  kind: 'quota' | 'unavailable' | 'trimmed' | 'conflict';
  message: string;
};

type LearningStore = {
  state: AppState;
  loaded: boolean;
  loadError: string | null;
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
  startPractice: (mode: Mode, scope?: LevelCode | 'ALL') => boolean;
  choose: (optionId: string, correct: boolean) => void;
  answerText: (typed: string) => void;
  next: () => void;
  reveal: () => void;
  rate: (rating: Rating) => void;
  undo: () => void;
  match: (results: { wordId: string; correct: boolean }[]) => void;
  pause: () => void;
  resume: () => void;
  discard: () => void;
  toggleBookmark: (wordId: string) => void;
  setLevel: (level: LevelCode) => void;
  setPrefs: (patch: Partial<AppState['prefs']>) => void;
  setOffline: (offline: boolean) => void;
  clearResult: () => void;
};

let loadedOnce = false;
let pendingSaves = 0;

/** A restored session starts paused; its screen opens the clock explicitly. */
function restoredState(state: AppState): AppState {
  if (!state.session?.activeSince) return state;
  return { ...state, session: { ...state.session, activeSince: null } };
}

export const useLearningStore = create<LearningStore>((set, get) => {
  let stopExternal: (() => void) | null = null;

  const adopt = (snapshot: LearningSnapshot) => {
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

  const commit = (nextState: AppState) => {
    if (nextState === get().state) return;
    // Persist active study time with every session change. Hidden-tab and
    // pagehide handlers close the interval before this runs.
    const next = noteSessionActivity(nextState, new Date());
    // Commit to memory first. A failed storage write must never roll back the
    // answer the learner just gave or interrupt the session.
    set({ state: next });
    pendingSaves += 1;
    void saveWithMerge(next)
      .then((result) => {
        if (result.ok) {
          set({
            storageRevision: result.token.revision,
            storageToken: result.token,
          });
          const trimmed = trimNotice(result.trimmed);
          set({ saveNotice: trimmed ? { kind: 'trimmed', message: trimmed } : null });
          return;
        }
        if (result.conflict) {
          set({
            saveNotice: {
              kind: 'conflict',
              message:
                'Another tab keeps saving this library. Your answers are kept in this tab and will be merged when the other tab is closed.',
            },
          });
          return;
        }
        const message = result.error.quotaExceeded
          ? 'Storage is full. Progress isn’t being saved in this browser; this session will continue.'
          : 'Progress isn’t being saved in this browser. This session will continue.';
        if (get().saveNotice?.message === message) return;
        set({
          saveNotice: {
            kind: result.error.quotaExceeded ? 'quota' : 'unavailable',
            message,
          },
        });
      })
      .finally(() => {
        pendingSaves = Math.max(0, pendingSaves - 1);
      });
  };

  const run = (fn: (state: AppState) => AppState) => {
    commit(fn(get().state));
  };

  return {
    state: initialAppState(),
    loaded: false,
    loadError: null,
    saveNotice: null,
    storageRevision: 0,
    storageToken: { revision: 0, writerId: null },

    load: async () => {
      if (loadedOnce) {
        set({ loaded: true });
        return;
      }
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
        const snapshot = await loadLearningSnapshot();
        loadedOnce = true;
        set({
          state: restoredState(snapshot.state),
          storageRevision: snapshot.revision,
          storageToken: { revision: snapshot.revision, writerId: snapshot.writerId },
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
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    startReview: () => {
      if (get().state.session) return false;
      const session = buildReviewSession(get().state);
      if (!session) return false;
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    startPractice: (mode, scope = 'ALL') => {
      if (get().state.session) return false;
      const session = buildPracticeSession(get().state, mode, new Date(), scope);
      if (!session) return false;
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    choose: (optionId, correct) => {
      const state = get().state;
      const step = state.session ? currentStep(state.session) : null;
      if (!step || step.kind !== 'choice') return;
      const option = step.options.find((entry) => entry.id === optionId);
      const chosen = option?.text ?? optionId;
      const expected = expectedAnswer(step);
      run((current) =>
        current.session
          ? submitAnswer(current, correct, chosen, expected)
          : current
      );
    },

    answerText: (typed) => {
      const state = get().state;
      const step = state.session ? currentStep(state.session) : null;
      if (!step || (step.kind !== 'spell' && step.kind !== 'cloze')) return;
      const correct = evaluateText(step, typed);
      const expected = expectedAnswer(step);
      run((current) =>
        current.session ? submitAnswer(current, correct, typed.trim(), expected) : current
      );
    },

    next: () => run((state) => (state.session ? continueSession(state) : state)),
    reveal: () => run((state) => (state.session ? revealAnswer(state) : state)),
    rate: (rating) => run((state) => (state.session ? rateReview(state, rating) : state)),
    undo: () => run((state) => (state.session ? undoLastReview(state) : state)),
    match: (results) => run((state) => (state.session ? submitMatchRound(state, results) : state)),
    pause: () => run((state) => (state.session ? pauseSession(state) : state)),
    resume: () => run((state) => (state.session ? resumeSession(state) : state)),
    discard: () => run((state) => discardSession(state)),

    toggleBookmark: (wordId) => {
      const state = get().state;
      const exists = state.bookmarks.includes(wordId);
      commit({
        ...state,
        bookmarks: exists
          ? state.bookmarks.filter((id) => id !== wordId)
          : [...state.bookmarks, wordId],
      });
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
