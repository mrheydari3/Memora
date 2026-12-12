/**
 * The Home recommendation.
 *
 * One clear action, chosen by documented rules — never a grid of competing
 * buttons. The order below is the product decision recorded in
 * docs/information-architecture.md §Home:
 *
 *   1. Resume an unfinished session when one exists (nothing is more urgent
 *      than work already half done — but overdue reviews still come first).
 *   2. Overdue scheduled reviews: they are the highest-value memory work.
 *   3. Reviews due today.
 *   4. Returning after a gap: a deliberately small plan instead of a queue.
 *   5. New words, whether or not the daily goal has room. The goal is advisory
 *      (D-2.4): reaching it never removes the way to keep learning.
 *   6. Targeted practice when there is no next lesson and real weaknesses exist.
 *   7. A completed day.
 *
 * Offline is a modifier, not a competing recommendation: the same plan, with
 * the offline promise stated.
 */

import { getLesson } from './curriculum';
import { nextLessonId, pickNextLesson, sessionProgress } from './session';
import type { Overview } from './stats';
import type { AppState } from './types';

export type RecommendationKind =
  | 'resume'
  | 'overdue'
  | 'review'
  | 'welcome-back'
  | 'learn'
  | 'practice'
  | 'complete'
  | 'offline-review'
  | 'offline-learn';

export type Recommendation = {
  kind: RecommendationKind;
  eyebrow: string;
  title: string;
  meta: string;
  cta: string;
  /** Where the CTA goes once the session has been created. */
  action: 'resume' | 'review' | 'lesson' | 'practice' | 'none';
  lessonId?: string;
  /** Why this was chosen, shown in the UI so the plan is never a black box. */
  reason: string;
};

/**
 * Nothing has ever been studied: no word introduced, no new word today, no
 * review, no session. The first screen must not ask a learner to continue
 * something they have not begun (plan §1.3 B1).
 */
export function isFirstRun(state: AppState, view: Overview): boolean {
  return (
    !state.session && view.introduced === 0 && view.newToday === 0 && view.totalReviews === 0
  );
}

export function recommend(state: AppState, view: Overview): Recommendation {
  const session = state.session;
  if (session) {
    const progress = Math.round(sessionProgress(session) * 100);
    return {
      kind: 'resume',
      eyebrow: 'Unfinished session',
      title: session.label,
      meta: `${progress}% complete · ${session.done} of ${session.total}`,
      cta: 'Resume session',
      action: 'resume',
      ...(session.lessonId ? { lessonId: session.lessonId } : {}),
      reason: 'A session is already in progress; finishing it first avoids repeating work.',
    };
  }

  const lessonId = nextLessonId(state) ?? pickNextLesson(state, state.prefs.level);
  const lesson = lessonId ? getLesson(lessonId) : null;
  const lessonLabel = lesson ? `${lesson.level} · ${lesson.name}` : 'your next lesson';

  if (state.simulatedOffline) {
    if (view.reviewSessionSize > 0) {
      return {
        kind: 'offline-review',
        eyebrow: 'Offline · from cache',
        title: `${view.reviewSessionSize} ${view.reviewSessionSize === 1 ? 'word' : 'words'} to review`,
        meta: 'The queue and your progress are stored on this device.',
        cta: 'Review offline',
        action: 'review',
        reason: 'You are offline and reviews are due; scheduled review works without a connection.',
      };
    }
    return {
      kind: 'offline-learn',
      eyebrow: 'Offline · from cache',
      title: 'Keep learning offline',
      meta: `${lessonLabel} is available on this device.`,
      cta: 'Start lesson',
      action: 'lesson',
      ...(lessonId ? { lessonId } : {}),
      reason: 'You are offline with no reviews due; the bundled curriculum is still available.',
    };
  }

  if (view.overdue > 0 && view.reviewSessionSize > 0) {
    return {
      kind: 'overdue',
      eyebrow: "Today's focus",
      title: `${view.reviewSessionSize} words ready`,
      // The number is the hero's figure; this line says the state, not a second
      // copy of the count (plan §1.3 B2).
      meta: 'Overdue · start with the oldest',
      cta: `Review ${view.reviewSessionSize} ${view.reviewSessionSize === 1 ? 'word' : 'words'}`,
      action: 'review',
      reason: 'Overdue reviews are prioritised: memory decays fastest when reviews slip.',
    };
  }

  if (view.due > 0 && view.reviewSessionSize > 0) {
    return {
      kind: 'review',
      eyebrow: "Today's focus",
      title: `${view.reviewSessionSize} words ready`,
      meta: `About ${Math.max(1, Math.round((view.reviewSessionSize * 8) / 60))} min · scheduled by FSRS`,
      cta: `Review ${view.reviewSessionSize} ${view.reviewSessionSize === 1 ? 'word' : 'words'}`,
      action: 'review',
      reason: 'Reviews are due today; clearing them keeps intervals accurate.',
    };
  }

  if ((view.daysSinceStudy ?? 0) >= 3) {
    return {
      kind: 'welcome-back',
      eyebrow: 'Welcome back',
      title: 'Start small today',
      meta: `${view.daysSinceStudy} days since your last session · one short lesson is enough to restart`,
      cta: 'Start a short lesson',
      action: 'lesson',
      ...(lessonId ? { lessonId } : {}),
      reason: 'After a gap, a short session rebuilds the habit before the plan grows again.',
    };
  }

  if (lessonId) {
    // First run: nothing has started, so "Continue" is false and the goal has
    // no history to report. One lesson is the whole plan (plan §1.3 B1).
    if (isFirstRun(state, view)) {
      const words = lesson?.wordIds.length ?? 0;
      const minutes = Math.max(1, Math.round(words * 0.35));
      return {
        kind: 'learn',
        eyebrow: 'Start here',
        title: 'Your first lesson',
        meta: `${lesson?.level ?? 'A1'} · ${lesson?.name ?? 'Lesson 1'}${words > 0 ? ` · ${words} words` : ''} · about ${minutes} min`,
        cta: `Start ${lesson?.name ?? 'Lesson 1'}`,
        action: 'lesson',
        lessonId,
        reason: 'Nothing has been studied yet, so the whole plan today is one lesson.',
      };
    }
    // The daily new-word goal is a target, not a gate: once it is met the next
    // lesson is still the recommendation, framed as extra rather than required.
    return {
      kind: 'learn',
      eyebrow: 'Continue your path',
      title: view.goalComplete
        ? `Goal met · ${view.newToday} new ${view.newToday === 1 ? 'word' : 'words'} today`
        : `${view.goalRemaining} new ${view.goalRemaining === 1 ? 'word' : 'words'} today`,
      meta: lessonLabel,
      cta: view.goalComplete ? 'Keep learning' : 'Continue learning',
      action: 'lesson',
      lessonId,
      reason: view.goalComplete
        ? 'The daily goal is met; anything more is yours to choose.'
        : 'No reviews are due and the daily new-word goal still has room.',
    };
  }

  if (view.weakness.length >= 4) {
    return {
      kind: 'practice',
      eyebrow: "Today's focus",
      title: `Strengthen ${Math.min(8, view.weakness.length)} words`,
      meta: 'Chosen from words you have lapsed or missed',
      cta: 'Practise difficult words',
      action: 'practice',
      reason: 'The daily goal is met; targeted practice addresses your actual weak words.',
    };
  }

  if (view.due > 0 && view.reviewSessionSize === 0) {
    return {
      kind: 'practice',
      eyebrow: 'Daily review limit',
      title: 'Review limit reached',
      meta: `${view.reviewUsed} of ${view.reviewLimit} reviews done · ${view.due} still due`,
      cta: 'Practise for fun',
      action: 'practice',
      reason: 'The day-level review allowance is complete; remaining due words stay queued for tomorrow.',
    };
  }

  return {
    kind: 'complete',
    eyebrow: 'Done for today',
    title: 'Your day is complete',
    meta: `${view.newToday} new words introduced · ${view.reviewsToday} scheduled reviews`,
    cta: 'Practise for fun',
    action: 'practice',
    reason: 'Reviews and the new-word goal are both complete.',
  };
}
