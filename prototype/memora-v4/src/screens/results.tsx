/**
 * Session results.
 *
 * A result screen reports what was recorded, not a score to chase. Review
 * completion is explicitly distinguished from mastery, and practice accuracy is
 * labelled as practice.
 */

import { useMemo } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, Fa, Pane, Pill, ProgressRing, T } from '../ui/core';
import { Icon } from '../ui/Icon';
import { DataNote, ForecastChart } from '../ui/charts';
import { getWord, getLesson } from '../lib/curriculum';
import { durationLabel, percent } from '../lib/format';
import { navigate } from '../lib/router';
import { nextLessonId } from '../lib/session';
import { overview } from '../lib/stats';
import { useApp } from '../lib/store';

export function ResultsScreen({ kind }: { kind: 'lesson' | 'review' | 'practice' }) {
  const { state, actions } = useApp();
  const result = state.lastResult;
  const view = useMemo(() => overview(state), [state]);

  if (!result || result.kind !== kind) {
    return (
      <>
        <AppBar title="Results" back />
        <div className="page">
          <Pane className="col gap-12">
            <T size="headline" as="h1">
              No result to show
            </T>
            <T size="bodySm" tone="muted">
              Results appear right after a session finishes. Start one from Home, Review or
              Practice.
            </T>
            <Button onClick={() => navigate('/home')}>Go to Home</Button>
          </Pane>
        </div>
      </>
    );
  }

  const answered = Math.max(1, result.total);
  const accuracy = result.correct / answered;
  const wrongWords = result.words
    .filter((entry) => !entry.correct)
    .map((entry) => getWord(entry.wordId))
    .filter((word): word is NonNullable<typeof word> => Boolean(word));
  const nextId = nextLessonId(state);
  const next = nextId ? getLesson(nextId) : null;
  const lesson = result.lessonId ? getLesson(result.lessonId) : null;

  const heading =
    kind === 'lesson'
      ? accuracy >= 0.8
        ? 'Lesson complete'
        : 'Lesson finished'
      : kind === 'review'
        ? 'Review complete'
        : 'Practice complete';

  return (
    <>
      <AppBar title="Results" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-16 center" style={{ alignItems: 'center', textAlign: 'center' }}>
          <ProgressRing
            value={accuracy}
            size={128}
            stroke={9}
            label={`${percent(accuracy)} correct`}
          >
            <span className="t-stat tabnum">{percent(accuracy)}</span>
            <span className="t-caption tertiary">correct</span>
          </ProgressRing>
          <div className="col gap-4">
            <h1 className="t-headline">{heading}</h1>
            <T size="bodySm" tone="muted" className="break">
              {lesson ? `${lesson.level} · ${lesson.name} · ` : ''}
              {result.correct} of {answered} answers · {durationLabel(result.durationMs)}
            </T>
          </div>
          <div className="row gap-8 wrap center">
            {kind === 'lesson' ? <Pill>{result.newWords} words introduced</Pill> : null}
            {kind === 'review' ? <Pill>{result.correct} recalled</Pill> : null}
            {kind === 'practice' ? <Pill>Practice only — no schedule change</Pill> : null}
            <Pill tone="locked">{view.due} due now</Pill>
          </div>
        </Pane>

        {wrongWords.length > 0 ? (
          <div className="mt-24">
            <div className="row between gap-8">
              <T size="headline" as="h2">
                Worth another look
              </T>
              <span className="t-caption tertiary tabnum">{wrongWords.length}</span>
            </div>
            <div className="col gap-2 mt-8">
              {wrongWords.slice(0, 8).map((word) => (
                <button
                  key={word.id}
                  type="button"
                  className="listrow"
                  onClick={() => navigate(`/dictionary/${word.id}`)}
                >
                  <span className="listrow__tile" style={{ color: 'var(--m-color-warning)' }}>
                    <Icon name="alert" size="var(--m-icon-lg)" />
                  </span>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{word.en}</span>
                    <Fa className="t-body-sm muted">{word.fa}</Fa>
                  </span>
                  <Icon name="chevron-right" size="var(--m-icon-md)" />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Pane className="mt-24 row gap-10">
            <Icon name="check" size="var(--m-icon-lg)" />
            <T size="bodySm" tone="muted" className="break">
              Every answer was correct. That is a good session — not proof the words are mastered.
            </T>
          </Pane>
        )}

        {kind === 'review' ? (
          <div className="mt-24">
            <T size="headline" as="h2">
              What happens next
            </T>
            <Pane className="mt-8 col gap-8">
              <ForecastChart data={view.forecast} />
              <DataNote>
                Each word was rescheduled from your rating. Clearing today's queue does not make a
                word mastered: mastery here means 21+ days of FSRS stability after three successful
                reviews.
              </DataNote>
            </Pane>
          </div>
        ) : null}

        <div className="col gap-10 mt-24">
          {next && kind !== 'review' ? (
            <Button
              block
              onClick={() => {
                if (actions.startLesson(next.id)) navigate(`/session/lesson/${next.id}`);
              }}
              iconAfter="arrow-right"
            >
              {next.level} · {next.name}
            </Button>
          ) : null}
          {kind === 'practice' && result.mode ? (
            <Button
              variant="secondary"
              block
              onClick={() => {
                if (actions.startPractice(result.mode!)) navigate(`/session/practice/${result.mode}`);
              }}
            >
              Retry this practice
            </Button>
          ) : null}
          {kind === 'review' && view.due > 0 ? (
            <Button
              block
              onClick={() => {
                if (actions.startReview()) navigate('/session/review');
              }}
            >
              Continue reviewing ({view.due} due)
            </Button>
          ) : null}
          <Button variant="secondary" block onClick={() => navigate('/home')}>
            Back to Home
          </Button>
        </div>

        <T size="caption" tone="tertiary" className="mt-16 break">
          {kind === 'practice'
            ? 'Practice answers are recorded as practice. Only lessons and scheduled reviews update your memory schedule.'
            : 'Recorded on this device only. Export a backup from Settings if you want a copy.'}
        </T>
        <PageFooter />
      </div>
    </>
  );
}
