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
  pauseSession,
  rateReview,
  revealAnswer,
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
import { initialAppState, loadLearningState, saveLearningState } from '../services/storage/learning';

export type SaveNotice = {
  kind: 'quota' | 'unavailable';
  message: string;
};

type LearningStore = {
  state: AppState;
  loaded: boolean;
  loadError: string | null;
  /** Quiet, non-blocking banner state; null while saves are durable. */
  saveNotice: SaveNotice | null;
  load: () => Promise<void>;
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
  discard: () => void;
  toggleBookmark: (wordId: string) => void;
  setLevel: (level: LevelCode) => void;
  setPrefs: (patch: Partial<AppState['prefs']>) => void;
  setOffline: (offline: boolean) => void;
  clearResult: () => void;
};

let loadedOnce = false;

export const useLearningStore = create<LearningStore>((set, get) => {
  const commit = (next: AppState) => {
    if (next === get().state) return;
    // Commit to memory first. A failed storage write must never roll back the
    // answer the learner just gave or interrupt the session.
    set({ state: next });
    void saveLearningState(next).then((result) => {
      if (result.ok) {
        if (get().saveNotice) set({ saveNotice: null });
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
        const state = await loadLearningState();
        loadedOnce = true;
        set({ state, loaded: true });
      } catch (error) {
        console.error('Failed to load learning state:', error);
        set({ loadError: 'Your learning progress could not be read.' });
      }
    },

    startLesson: (lessonId) => {
      const session = buildLessonSession(lessonId);
      if (!session) return false;
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    startReview: () => {
      const session = buildReviewSession(get().state);
      if (!session) return false;
      commit({ ...get().state, session, lastResult: null });
      return true;
    },

    startPractice: (mode, scope = 'ALL') => {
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
