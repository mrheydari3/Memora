/**
 * The prototype store.
 *
 * Isolation guarantee: everything is written under `memora.v4.proto.*`. The
 * production app uses `memory:*` AsyncStorage keys and the production service
 * worker uses `memory-*` caches; the prototype registers no service worker at
 * all, so it cannot read, overwrite or cache anything the production app owns.
 */

import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { buildScenario, DEFAULT_PREFS, type ScenarioId } from './scenarios';
import {
  buildLessonSession,
  buildPracticeSession,
  buildReviewSession,
  continueSession,
  discardSession,
  pauseSession,
  rateReview,
  revealAnswer,
  submitAnswer,
  submitMatchRound,
  undoLastReview,
} from './session';
import type { AppState, LevelCode, PracticeMode, Prefs, Rating } from './types';

export const STORAGE_KEY = 'memora.v4.proto.state.v1';
function freshState(): AppState {
  const state = buildScenario('new');
  return { ...state, prefs: { ...state.prefs, onboardingComplete: false } };
}

export function loadState(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return freshState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || parsed.version !== 1 || typeof parsed.memory !== 'object') return freshState();
    return {
      ...freshState(),
      ...parsed,
      prefs: { ...DEFAULT_PREFS, ...parsed.prefs },
      studyLog: parsed.studyLog ?? [],
    };
  } catch {
    return freshState();
  }
}

function persist(state: AppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // A full or blocked storage must never break the session in progress.
  }
}

type Actions = {
  setScenario: (id: ScenarioId) => void;
  reset: () => void;
  resetProgress: () => void;
  setPrefs: (patch: Partial<Prefs>) => void;
  completeOnboarding: (patch: Partial<Prefs>) => void;
  toggleBookmark: (wordId: string) => void;
  setOffline: (value: boolean) => void;
  startLesson: (lessonId: string) => boolean;
  startReview: () => boolean;
  startPractice: (mode: PracticeMode, scope?: LevelCode | 'ALL') => boolean;
  next: () => void;
  choose: (optionId: string, correct: boolean) => void;
  answerText: (typed: string, correct: boolean) => void;
  answerMatch: (results: { wordId: string; correct: boolean }[]) => void;
  reveal: () => void;
  rate: (rating: Rating) => void;
  undo: () => void;
  pause: () => void;
  discard: () => void;
  importBackup: (json: string) => { ok: boolean; message: string };
  exportBackup: () => string;
};

type Store = { state: AppState; actions: Actions };

const StoreContext = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => loadState());
  const mounted = useRef(false);
  // Starting a session has to answer "did it start?" synchronously, so the
  // queue is built from the committed state rather than inside a state updater
  // (React may run or discard an updater, so side effects there are unreliable).
  const latest = useRef(state);
  latest.current = state;

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    persist(state);
  }, [state]);

  // Persist the very first load too, so a scenario change before any action
  // has still written a valid record.
  useEffect(() => {
    persist(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const actions = useMemo<Actions>(() => {
    const update = (next: (current: AppState) => AppState) => setState((current) => next(current));

    return {
      setScenario(id) {
        update((current) => ({ ...buildScenario(id), prefs: { ...current.prefs, ...buildScenario(id).prefs } }));
      },
      reset() {
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch {
          /* ignore */
        }
        setState(freshState());
      },
      resetProgress() {
        update((current) => ({
          ...current,
          memory: {},
          reviews: [],
          mistakes: [],
          bookmarks: [],
          lessons: {},
          practice: [],
          session: null,
          newByDay: {},
          studyLog: [],
          lastResult: null,
        }));
      },
      setPrefs(patch) {
        update((current) => ({ ...current, prefs: { ...current.prefs, ...patch } }));
      },
      completeOnboarding(patch) {
        update((current) => ({
          ...current,
          prefs: { ...current.prefs, ...patch, onboardingComplete: true },
        }));
      },
      toggleBookmark(wordId) {
        update((current) => ({
          ...current,
          bookmarks: current.bookmarks.includes(wordId)
            ? current.bookmarks.filter((id) => id !== wordId)
            : [...current.bookmarks, wordId],
        }));
      },
      setOffline(value) {
        update((current) => ({ ...current, simulatedOffline: value }));
      },
      startLesson(lessonId) {
        const session = buildLessonSession(lessonId);
        if (!session) return false;
        setState((current) => ({ ...current, session, lastResult: null }));
        return true;
      },
      startReview() {
        const session = buildReviewSession(latest.current);
        if (!session) return false;
        setState((current) => ({ ...current, session, lastResult: null }));
        return true;
      },
      startPractice(mode, scope) {
        const session = buildPracticeSession(latest.current, mode, new Date(), scope);
        if (!session) return false;
        setState((current) => ({ ...current, session, lastResult: null }));
        return true;
      },
      next() {
        update((current) => continueSession(current));
      },
      choose(optionId, correct) {
        update((current) =>
          submitAnswer(current, correct, optionId, correct ? 'correct option' : 'wrong option')
        );
      },
      answerText(typed, correct) {
        update((current) => submitAnswer(current, correct, typed, 'typed answer'));
      },
      answerMatch(results) {
        update((current) => submitMatchRound(current, results));
      },
      reveal() {
        update((current) => revealAnswer(current));
      },
      rate(rating) {
        update((current) => rateReview(current, rating));
      },
      undo() {
        update((current) => undoLastReview(current));
      },
      pause() {
        update((current) => pauseSession(current));
      },
      discard() {
        update((current) => discardSession(current));
      },
      exportBackup() {
        return JSON.stringify(state, null, 2);
      },
      importBackup(json) {
        try {
          const parsed = JSON.parse(json) as AppState;
          if (!parsed || parsed.version !== 1 || typeof parsed.memory !== 'object') {
            return { ok: false, message: 'This file is not a Memora 4.0 prototype backup.' };
          }
          const record: AppState = {
            ...buildScenario('new'),
            ...parsed,
            prefs: { ...DEFAULT_PREFS, ...parsed.prefs },
            session: null,
          };
          setState(record);
          return { ok: true, message: 'Backup restored and validated.' };
        } catch {
          return { ok: false, message: 'The file could not be read as JSON.' };
        }
      },
    };
  }, [state]);

  const value = useMemo(() => ({ state, actions }), [state, actions]);
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useApp(): Store {
  const store = useContext(StoreContext);
  if (!store) throw new Error('useApp must be used inside StoreProvider');
  return store;
}

/** A one-line summary of the prototype storage namespace, for Settings. */
export function storageSummary(state: AppState): string {
  const bytes = new Blob([JSON.stringify(state)]).size;
  return `${(bytes / 1024).toFixed(1)} KB in ${STORAGE_KEY}`;
}
