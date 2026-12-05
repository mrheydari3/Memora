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
} from '../services/storage/learning';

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

  const adopt = (snapshot: { state: AppState; revision: number }) => {
    if (snapshot.revision <= get().storageRevision) return;
    set({ state: restoredState(snapshot.state), storageRevision: snapshot.revision, loaded: true });
  };

  const commit = (nextState: AppState) => {
    if (nextState === get().state) return;
    // Persist active study time with every session change. Hidden-tab and
    // pagehide handlers close the interval before this runs.
    const next = noteSessionActivity(nextState, new Date());
    // Commit to memory first. A failed storage write must never roll back the
    // answer the learner just gave or interrupt the session.
    set({ state: next });
    // Local saves are queued on top of one another, so each expects the
    // revision the previous queued write will produce.
    const expected = get().storageRevision + pendingSaves;
    pendingSaves += 1;
    void saveLearningState(next, undefined, expected).then((result) => {
      pendingSaves = Math.max(0, pendingSaves - 1);
      if (!result.ok && result.conflict) {
        set({
          saveNotice: {
            kind: 'conflict',
            message: 'Another tab saved newer progress. This tab adopted it to avoid overwriting it.',
          },
        });
        void get().adoptExternal();
        return;
      }
      if (result.ok) {
        set({ storageRevision: result.revision });
        if (result.trimmed.backup || result.trimmed.progressKeys > 0) {
          const parts: string[] = [];
          if (result.trimmed.progressKeys > 0) parts.push('old cached chunks');
          if (result.trimmed.backup) parts.push('the v3 rollback backup');
          set({
            saveNotice: {
              kind: 'trimmed',
              message: `Storage was full. Memora removed ${parts.join(' and ')} to keep saving; your current progress is intact.`,
            },
          });
        } else {
          set({ saveNotice: null });
        }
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
        set({ state: restoredState(snapshot.state), storageRevision: snapshot.revision, loaded: true });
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
