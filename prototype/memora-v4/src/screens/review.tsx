/**
 * Review dashboard.
 *
 * The review session itself is unchanged in principle from the production app —
 * four ratings, interval previews, undo — but the dashboard now answers the
 * three questions a learner actually has: how much is due, how long will it
 * take, and what is coming next.
 */

import { useMemo, useState } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, Fa, Pane, Pill, T, Toast, useToast } from '../ui/core';
import { DataNote, ForecastChart } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { LEVELS, getWord, toneForLevel } from '../lib/curriculum';
import { dayLabel, plural } from '../lib/format';
import { isDue, isOverdue } from '../lib/memory';
import { navigate } from '../lib/router';
import { overview } from '../lib/stats';
import { useApp } from '../lib/store';
import type { LevelCode } from '../lib/types';

export function ReviewScreen() {
  const { state, actions } = useApp();
  const now = useMemo(() => new Date(), []);
  const view = useMemo(() => overview(state, now), [state, now]);
  const [filter, setFilter] = useState<LevelCode | 'ALL'>('ALL');
  const [toast, showToast] = useToast();

  const dueWords = useMemo(
    () =>
      Object.entries(state.memory)
        .filter(([, memory]) => isDue(memory, now))
        .sort((a, b) => new Date(a[1].due).getTime() - new Date(b[1].due).getTime())
        .map(([wordId]) => getWord(wordId))
        .filter((word): word is NonNullable<typeof word> => Boolean(word)),
    [state.memory, now]
  );

  const byLevel = useMemo(() => {
    const map = new Map<string, number>();
    for (const word of dueWords) {
      const code = word.id.slice(3, 5).toUpperCase();
      map.set(code, (map.get(code) ?? 0) + 1);
    }
    return map;
  }, [dueWords]);

  const filtered = dueWords.filter((word) =>
    filter === 'ALL' ? true : word.id.slice(3, 5).toUpperCase() === filter
  );

  const nextDue = useMemo(() => {
    const upcoming = Object.values(state.memory)
      .filter((memory) => memory.state !== 'New' && !isDue(memory, now))
      .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime());
    return upcoming[0]?.due ?? null;
  }, [state.memory, now]);

  const start = () => {
    if (actions.startReview()) navigate('/session/review');
    else showToast('Nothing is due right now');
  };

  const minutes = Math.max(1, Math.round((view.due * 8) / 60));

  return (
    <>
      <AppBar title="Review" subtitle="Scheduled by FSRS-6" />
      <div className="page">
        <Pane tone="scene" className="col gap-16 mt-4">
          <div className="row between gap-8">
            <span className="eyebrow">Due today</span>
            {view.overdue > 0 ? <Pill tone="warning">{view.overdue} overdue</Pill> : null}
          </div>
          <div className="row gap-12 align-end">
            <span className="t-hero tabnum">{view.due}</span>
            <span className="t-headline muted" style={{ paddingBottom: 6 }}>
              {plural(view.due, 'word')}
            </span>
          </div>
          <T size="body" tone="muted" className="break">
            {view.due === 0
              ? 'Nothing is due. Your next review is scheduled below.'
              : `About ${minutes} ${plural(minutes, 'minute')} of focused review. Four buttons, honest intervals.`}
          </T>
          <Button block onClick={start} disabled={view.due === 0} iconAfter="arrow-right">
            {view.due === 0 ? 'Nothing due' : `Start review`}
          </Button>
          <div className="row gap-8 wrap">
            <Pill>{state.prefs.dailyReviewLimit} daily limit</Pill>
            <Pill>90% target retention</Pill>
            {nextDue ? <Pill tone="locked">Next {dayLabel(nextDue, now)}</Pill> : null}
          </div>
        </Pane>

        {view.due === 0 ? (
          <div className="mt-16">
            <Pane className="col gap-12">
              <div className="row gap-10">
                <Icon name="check" size="var(--m-icon-lg)" />
                <T size="body" className="strong">
                  Queue cleared
                </T>
              </div>
              <T size="bodySm" tone="muted" className="break">
                Clearing the queue is not the same as mastering a word. Mastery here means FSRS has
                scheduled the word at 21+ days of stability after three successful reviews.
              </T>
              <div className="row gap-8 wrap">
                <Button variant="secondary" size="sm" onClick={() => navigate('/practice')}>
                  Practise instead
                </Button>
                <Button variant="secondary" size="sm" onClick={() => navigate('/learn')}>
                  Learn new words
                </Button>
              </div>
            </Pane>
          </div>
        ) : null}

        <div className="mt-24">
          <div className="row between gap-8">
            <T size="headline" as="h2">
              Next 7 days
            </T>
            <T size="caption" tone="tertiary">
              {view.forecast.reduce((sum, day) => sum + day.count, 0)} scheduled
            </T>
          </div>
          <Pane className="mt-12 col gap-8">
            <ForecastChart data={view.forecast} />
            <DataNote>
              Estimated from each word's FSRS due date. A forecast is a model output, not a promise.
            </DataNote>
          </Pane>
        </div>

        <div className="mt-24">
          <div className="row between gap-8">
            <T size="headline" as="h2">
              Due by level
            </T>
            {byLevel.size > 0 ? <span className="t-caption tertiary">{dueWords.length} total</span> : null}
          </div>
          <div className="row gap-6 wrap mt-12">
            <button
              type="button"
              className={`chip ${filter === 'ALL' ? 'chip--active' : ''}`}
              aria-pressed={filter === 'ALL'}
              onClick={() => setFilter('ALL')}
            >
              All · {dueWords.length}
            </button>
            {LEVELS.map((level) => {
              const count = byLevel.get(level.code) ?? 0;
              return (
                <button
                  key={level.code}
                  type="button"
                  className={`chip ${filter === level.code ? 'chip--active' : ''}`}
                  aria-pressed={filter === level.code}
                  onClick={() => setFilter(level.code)}
                  disabled={count === 0}
                  style={{ opacity: count === 0 ? 0.5 : 1 }}
                >
                  <span
                    className="level-dot"
                    style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level.code)})` }}
                  />
                  {level.code} · {count}
                </button>
              );
            })}
          </div>

          <div className="col gap-2 mt-12">
            {filtered.slice(0, 8).map((word) => {
              const memory = state.memory[word.id];
              return (
                <button
                  key={word.id}
                  type="button"
                  className="listrow"
                  onClick={() => navigate(`/learn/${word.id.slice(3, 5).toUpperCase()}`)}
                >
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{word.en}</span>
                    <Fa className="t-body-sm muted">{word.fa}</Fa>
                  </span>
                  {memory && isOverdue(memory, now) ? (
                    <Pill tone="warning">Overdue</Pill>
                  ) : (
                    <Pill tone="locked">Due</Pill>
                  )}
                </button>
              );
            })}
            {filtered.length > 8 ? (
              <T size="caption" tone="tertiary" className="mt-8">
                Showing 8 of {filtered.length} due words. The session covers all of them.
              </T>
            ) : null}
            {filtered.length === 0 ? (
              <T size="bodySm" tone="muted" className="mt-8">
                No due words at this level.
              </T>
            ) : null}
          </div>
        </div>

        {view.weakness.length > 0 ? (
          <div className="mt-24">
            <div className="row between gap-8">
              <T size="headline" as="h2">
                Recently difficult
              </T>
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('/difficult')}>
                All difficult
              </button>
            </div>
            <div className="col gap-2 mt-8">
              {view.weakness.slice(0, 3).map((entry) => (
                <button
                  key={entry.word.id}
                  type="button"
                  className="listrow"
                  onClick={() => navigate(`/dictionary/${entry.word.id}`)}
                >
                  <span className="listrow__tile" style={{ color: 'var(--m-color-warning)' }}>
                    <Icon name="alert" size="var(--m-icon-lg)" />
                  </span>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{entry.word.en}</span>
                    <span className="t-body-sm muted break">{entry.reasons.join(' · ')}</span>
                  </span>
                  <Icon name="chevron-right" size="var(--m-icon-md)" />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <T size="caption" tone="tertiary" className="mt-20 break">
          Reviews are scheduled per word with the production FSRS-6 preset (90% retention, 1m/10m
          learning steps). Interval previews on each rating come from the same scheduler.
        </T>
        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}
