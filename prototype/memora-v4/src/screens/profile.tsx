/**
 * Profile — the learning dashboard.
 *
 * Every figure is labelled by how it is known: measured activity, observed
 * recall, estimated retention, or curriculum coverage. The screen never implies
 * that vocabulary recall equals CEFR proficiency.
 */

import { useMemo, useState } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, Fa, Meter, Pane, Pill, ProgressRail, Stat, T, Toast, useToast } from '../ui/core';
import { DataNote, Donut } from '../ui/charts';
import { Icon, type IconName } from '../ui/Icon';
import { CURRICULUM_TOTALS, LEVELS, getWord, toneForLevel } from '../lib/curriculum';
import { count, durationLabel, localDateKey, percent } from '../lib/format';
import { isMastered, isDue } from '../lib/memory';
import { navigate } from '../lib/router';
import { achievements, overview } from '../lib/stats';
import { useApp } from '../lib/store';

const SETTINGS_LINKS: { label: string; hint: string; to: string; icon: IconName }[] = [
  { label: 'Statistics', hint: 'Activity, accuracy, retention', to: '/statistics', icon: 'chart' },
  { label: 'Vocabulary progress', hint: 'Coverage by CEFR level', to: '/progress', icon: 'layers' },
  { label: 'Saved words', hint: 'Bookmarked while reading', to: '/saved', icon: 'bookmark' },
  { label: 'Difficult words', hint: 'Words that keep slipping', to: '/difficult', icon: 'alert' },
  { label: 'Mistake history', hint: 'Every recorded miss', to: '/mistakes', icon: 'refresh' },
  { label: 'Streak calendar', hint: 'Days you studied', to: '/streak', icon: 'calendar' },
  { label: 'Achievements', hint: 'Milestones already earned', to: '/achievements', icon: 'trophy' },
  { label: 'Settings', hint: 'Goal, audio, offline, backup', to: '/settings', icon: 'sliders' },
];

export function ProfileScreen() {
  const { state } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const badges = achievements(state, view);
  const earned = badges.filter((badge) => badge.earned);

  return (
    <>
      <AppBar
        title="Profile"
        subtitle={`${state.prefs.level} · ${state.scenario
          .replace(/-/g, ' ')
          .replace(/^./, (letter) => letter.toUpperCase())}`}
      />
      <div className="page">
        <Pane tone="scene" className="col gap-14 mt-4">
          <div className="row between gap-10">
            <div className="col gap-2">
              <span className="eyebrow">Your progress</span>
              <T size="headline" as="h1">
                {view.streak} day{view.streak === 1 ? '' : 's'} in a row
              </T>
              <T size="bodySm" tone="muted">
                Longest {view.longestStreak} days · {durationLabel(view.studyMs)} studied
              </T>
            </div>
            <span
              className="listrow__tile"
              style={{
                width: 48,
                height: 48,
                borderRadius: 16,
                background: 'var(--m-color-accent-soft)',
                color: 'var(--m-color-primary)',
              }}
            >
              <Icon name="flame" size="var(--m-icon-xl)" />
            </span>
          </div>

          <div className="stat-strip">
            <Stat value={count(view.introduced)} label="Introduced" />
            <Stat value={count(view.learning)} label="Learning" />
            <Stat value={count(view.mastered)} label="Mastered" />
          </div>
          <div className="stat-strip">
            <Stat value={view.reviewAccuracy !== null ? percent(view.reviewAccuracy) : '—'} label="Observed recall" />
            <Stat value={view.estimatedRetention !== null ? percent(view.estimatedRetention) : '—'} label="Estimated retention" />
            <Stat value={count(view.due)} label="Due now" />
          </div>

          <T size="caption" tone="tertiary" className="break">
            Observed recall counts correct answers. Estimated retention is the mean FSRS
            retrievability of scheduled words — a model output, not a test score.
          </T>
        </Pane>

        <div className="mt-24">
          <div className="row between">
            <T size="headline" as="h2">
              Levels
            </T>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('/progress')}>
              Details
            </button>
          </div>
          <Pane className="mt-8 col gap-14">
            {view.levels.map((level) => (
              <div className="col gap-6" key={level.code}>
                <div className="row between gap-8">
                  <span className="row gap-8">
                    <span
                      className="level-badge"
                      style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level.code)})` }}
                    >
                      {level.code}
                    </span>
                    <span className="t-body-sm">{level.name}</span>
                  </span>
                  <span className="t-caption tertiary tabnum">
                    {count(level.introduced)}/{count(level.total)}
                  </span>
                </div>
                <Meter value={level.coverage} label={`${level.code} coverage`} />
              </div>
            ))}
          </Pane>
        </div>

        <div className="mt-24">
          <div className="row between">
            <T size="headline" as="h2">
              Achievements
            </T>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('/achievements')}>
              {earned.length}/{badges.length}
            </button>
          </div>
          <div className="row gap-8 mt-8 wrap">
            {badges.slice(0, 5).map((badge) => (
              <div
                key={badge.id}
                className="col gap-6 center"
                style={{
                  width: 88,
                  padding: 12,
                  borderRadius: 'var(--radius-control)',
                  background: badge.earned ? 'var(--m-color-accent-soft)' : 'var(--m-fill-inset)',
                  opacity: badge.earned ? 1 : 0.6,
                }}
                title={badge.blurb}
              >
                <Icon
                  name={badge.icon as IconName}
                  size="var(--m-icon-xl)"
                  className={badge.earned ? 'accent' : 'tertiary'}
                />
                <span className="t-caption text-center break">{badge.title}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="col gap-2 mt-24">
          {SETTINGS_LINKS.map((link) => (
            <button
              key={link.to}
              type="button"
              className="listrow"
              onClick={() => navigate(link.to)}
            >
              <span className="listrow__tile">
                <Icon name={link.icon} size="var(--m-icon-lg)" />
              </span>
              <span className="listrow__body col gap-2">
                <span className="t-body strong">{link.label}</span>
                <span className="t-caption tertiary">{link.hint}</span>
              </span>
              <Icon name="chevron-right" size="var(--m-icon-md)" />
            </button>
          ))}
        </div>

        <PageFooter />
      </div>
    </>
  );
}

export function StatisticsScreen() {
  const { state } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const [range, setRange] = useState<'7' | '30'>('7');
  const hasReviews = state.reviews.length > 0;

  return (
    <>
      <AppBar title="Statistics" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-12">
          <span className="eyebrow">Recorded activity</span>
          <div className="row gap-12 align-end">
            <span className="t-hero tabnum">{count(state.reviews.length)}</span>
            <span className="t-headline muted" style={{ paddingBottom: 6 }}>
              reviews
            </span>
          </div>
          <T size="bodySm" tone="muted" className="break">
            Every review is logged with its rating and timestamp. Study time comes from completed
            sessions, not from time the app was open.
          </T>
        </Pane>

        <div className="mt-24">
          <div className="row between gap-8 wrap">
            <T size="headline" as="h2">
              Activity
            </T>
            <div className="row gap-4 wrap">
              <button
                type="button"
                className={`chip ${range === '7' ? 'chip--active' : ''}`}
                aria-pressed={range === '7'}
                onClick={() => setRange('7')}
              >
                7 days
              </button>
              <button
                type="button"
                className={`chip ${range === '30' ? 'chip--active' : ''}`}
                aria-pressed={range === '30'}
                onClick={() => setRange('30')}
              >
                30 days
              </button>
            </div>
          </div>
          <Pane className="mt-8 col gap-12">
            {hasReviews ? (
              <>
                <div className="bars" style={{ height: 108 }} role="img" aria-label="Reviews by day">
                  {Array.from({ length: range === '7' ? 7 : 30 }, (_, index) => {
                    const days = range === '7' ? 7 : 30;
                    const date = new Date(Date.now() - (days - 1 - index) * 86_400_000);
                    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                    const total = state.reviews.filter((event) => {
                      const at = new Date(event.at);
                      return (
                        `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}` === key
                      );
                    }).length;
                    const max = Math.max(1, ...Array.from({ length: days }, (_, offset) => {
                      const day = new Date(Date.now() - (days - 1 - offset) * 86_400_000);
                      const k = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
                      return state.reviews.filter((event) => {
                        const at = new Date(event.at);
                        return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}` === k;
                      }).length;
                    }));
                    return (
                      <div className="bars__col" key={key}>
                        {range === '7' ? (
                          <span className={`bars__value${total === 0 ? ' is-empty' : ''}`}>{total}</span>
                        ) : null}
                        <span
                          className={`bars__bar ${total > 0 ? 'is-filled' : ''}`}
                          style={{ height: `${Math.max(4, (total / max) * 68)}px` }}
                        />
                        {range === '7' ? (
                          <span className="bars__label">{['M', 'T', 'W', 'T', 'F', 'S', 'S'][(date.getDay() + 6) % 7]}</span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <DataNote>Measured: reviews recorded on each day, from the local review log.</DataNote>
              </>
            ) : (
              <T size="bodySm" tone="muted" className="break">
                No reviews recorded yet, so there is no honest chart to draw. Finish a lesson or a
                review and this section fills in.
              </T>
            )}
          </Pane>
        </div>

        <div className="mt-24">
          <T size="headline" as="h2">
            Memory
          </T>
          <Pane className="mt-8 row gap-16 wrap">
            <Donut
              size={124}
              label="Words by memory state"
              segments={[
                { label: 'Review', value: Math.max(0, view.introduced - view.learning), color: 'var(--m-state-review)' },
                { label: 'Learning', value: view.learning, color: 'var(--m-state-learning)' },
              ]}
              center={{
                value: String(view.introduced),
                caption: 'introduced',
              }}
            />
            <div className="col gap-8 grow">
              <div className="legend__item">
                <span className="legend__dot" style={{ background: 'var(--m-state-review)' }} />
                Review · {count(Math.max(0, view.introduced - view.learning))}
              </div>
              <div className="legend__item">
                <span className="legend__dot" style={{ background: 'var(--m-state-learning)' }} />
                Learning · {count(view.learning)}
              </div>
              <div className="legend__item">
                <span className="legend__dot" style={{ background: 'var(--m-color-success)' }} />
                Mastered · {count(view.mastered)}
              </div>
              <T size="caption" tone="tertiary" className="break">
                Mastered = Review state, 21+ days stability, 3+ successful reviews.
              </T>
            </div>
          </Pane>
        </div>

        <div className="stat-strip mt-16">
          <Stat value={view.reviewAccuracy !== null ? percent(view.reviewAccuracy) : '—'} label="Observed recall" />
          <Stat value={view.estimatedRetention !== null ? percent(view.estimatedRetention) : '—'} label="Estimated retention" />
          <Stat value={durationLabel(view.studyMs)} label="Study time" />
        </div>

        <T size="caption" tone="tertiary" className="mt-16 break">
          Estimates are model outputs. Vocabulary recall is one part of language ability and is not a
          CEFR certification.
        </T>
        <PageFooter />
      </div>
    </>
  );
}

export function ProgressScreen() {
  const { state } = useApp();
  const view = useMemo(() => overview(state), [state]);

  return (
    <>
      <AppBar title="Vocabulary progress" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-10">
          <span className="eyebrow">Curriculum coverage</span>
          <div className="row gap-12 align-end">
            <span className="t-hero tabnum">
              {percent(view.introduced / CURRICULUM_TOTALS.fixture)}
            </span>
            <span className="t-headline muted" style={{ paddingBottom: 6 }}>
              of the prototype curriculum
            </span>
          </div>
          <ProgressRail
            label="Overall coverage"
            segments={LEVELS.map((level) => ({
              value: view.levels.find((entry) => entry.code === level.code)?.introduced ?? 0,
              color: `var(--m-color-${toneForLevel(level.code)})`,
              label: level.code,
            }))}
          />
          <T size="caption" tone="tertiary" className="break">
            {count(view.introduced)} of {count(CURRICULUM_TOTALS.fixture)} words introduced. The
            full curriculum holds {count(CURRICULUM_TOTALS.full)} words; this prototype bundles 144
            per level.
          </T>
        </Pane>

        <div className="col gap-12 mt-24">
          {view.levels.map((level) => (
            <Pane key={level.code} className="col gap-10">
              <div className="row between gap-8">
                <div className="row gap-8">
                  <span
                    className="level-badge"
                    style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level.code)})` }}
                  >
                    {level.code}
                  </span>
                  <span className="t-body strong">{level.name}</span>
                </div>
                <span className="t-caption tertiary tabnum">{count(level.totalAvailable)} in full curriculum</span>
              </div>
              <div className="stat-strip">
                <Stat value={count(level.introduced)} label="Introduced" />
                <Stat value={count(level.learning)} label="Learning" />
                <Stat value={count(level.mastered)} label="Mastered" />
              </div>
              <div className="row between t-caption tertiary">
                <span>
                  {level.completedLessons}/{level.lessons} lessons complete
                </span>
                <span>{level.due} due</span>
              </div>
              <Meter value={level.coverage} label={`${level.code} coverage`} />
            </Pane>
          ))}
        </div>

        <T size="caption" tone="tertiary" className="mt-16 break">
          Coverage counts words introduced, not words mastered. Completing every lesson in this
          prototype would still be a fraction of the full A1–C1 curriculum.
        </T>
        <PageFooter />
      </div>
    </>
  );
}

export function AchievementsScreen() {
  const { state } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const badges = achievements(state, view);

  return (
    <>
      <AppBar title="Achievements" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-8">
          <span className="eyebrow">Milestones</span>
          <T size="headline" as="h1">
            {badges.filter((badge) => badge.earned).length} of {badges.length} earned
          </T>
          <T size="bodySm" tone="muted" className="break">
            Each badge is derived from recorded activity — there is no separate award state to drift
            out of sync.
          </T>
        </Pane>

        <div className="level-grid mt-20">
          {badges.map((badge) => (
            <div
              key={badge.id}
              className="pane col gap-8"
              style={{ opacity: badge.earned ? 1 : 0.7 }}
            >
              <div className="row between">
                <span
                  className="listrow__tile"
                  style={{
                    color: badge.earned ? 'var(--m-color-primary)' : 'var(--m-color-outline)',
                    background: badge.earned ? 'var(--m-color-accent-soft)' : 'var(--m-fill-inset)',
                  }}
                >
                  <Icon name={badge.icon as IconName} size="var(--m-icon-lg)" />
                </span>
                {badge.earned ? <Pill tone="success">Earned</Pill> : <Pill tone="locked">Locked</Pill>}
              </div>
              <T size="body" className="strong">
                {badge.title}
              </T>
              <T size="bodySm" tone="muted" className="break">
                {badge.blurb}
              </T>
              <div className="col gap-4">
                <Meter value={badge.progress / badge.target} label={`${badge.title} progress`} />
                <span className="t-caption tertiary tabnum">
                  {Math.min(badge.progress, badge.target)} / {badge.target}
                </span>
              </div>
            </div>
          ))}
        </div>
        <PageFooter />
      </div>
    </>
  );
}

export function StreakScreen() {
  const { state } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const [monthOffset, setMonthOffset] = useState(0);

  const studied = useMemo(() => {
    const set = new Set<string>();
    for (const event of state.reviews) {
      const date = new Date(event.at);
      set.add(
        `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
      );
    }
    return set;
  }, [state.reviews]);

  const cells = useMemo(() => {
    const base = new Date();
    base.setDate(1);
    base.setMonth(base.getMonth() + monthOffset);
    base.setHours(0, 0, 0, 0);
    const offset = (base.getDay() + 6) % 7;
    const start = new Date(base);
    start.setDate(base.getDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setDate(start.getDate() + index);
      return {
        key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
        day: date.getDate(),
        inMonth: date.getMonth() === base.getMonth(),
      };
    });
  }, [monthOffset]);

  const monthLabel = useMemo(() => {
    const base = new Date();
    base.setDate(1);
    base.setMonth(base.getMonth() + monthOffset);
    return base.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  }, [monthOffset]);

  const monthStudies = cells.filter((cell) => cell.inMonth && studied.has(cell.key)).length;

  return (
    <>
      <AppBar title="Streak calendar" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-12">
          <div className="row between gap-8">
            <div className="col gap-2">
              <span className="eyebrow">Current streak</span>
              <span className="t-hero tabnum">{view.streak}</span>
              <span className="t-body-sm muted">Longest {view.longestStreak} days</span>
            </div>
            <span
              className="listrow__tile"
              style={{
                width: 56,
                height: 56,
                borderRadius: 18,
                background: 'var(--m-color-accent-soft)',
                color: 'var(--m-color-primary)',
              }}
            >
              <Icon name="flame" size="var(--m-icon-display)" />
            </span>
          </div>
          <T size="bodySm" tone="muted" className="break">
            A day counts when at least one review is recorded. Reading the dictionary does not
            extend a streak.
          </T>
        </Pane>

        <Pane className="mt-20 col gap-12">
          <div className="row between">
            <button
              type="button"
              className="iconbtn"
              aria-label="Previous month"
              onClick={() => setMonthOffset((value) => value - 1)}
            >
              <Icon name="chevron-left" size="var(--m-icon-lg)" />
            </button>
            <T size="body" className="strong">
              {monthLabel}
            </T>
            <button
              type="button"
              className="iconbtn"
              aria-label="Next month"
              onClick={() => setMonthOffset((value) => Math.min(0, value + 1))}
              disabled={monthOffset === 0}
            >
              <Icon name="chevron-right" size="var(--m-icon-lg)" />
            </button>
          </div>
          <div className="heat__week" aria-hidden="true">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((day, index) => (
              <span key={`${day}-${index}`}>{day}</span>
            ))}
          </div>
          <div className="heat" role="grid" aria-label={`Study days in ${monthLabel}`}>
            {cells.map((cell) => {
              const isToday = cell.key === localDateKey(new Date());
              return (
                <div
                  key={cell.key}
                  role="gridcell"
                  aria-label={`${cell.key}${studied.has(cell.key) ? ', studied' : ', no reviews'}`}
                  className={`heat__cell ${studied.has(cell.key) ? 'is-studied' : ''} ${
                    isToday ? 'is-today' : ''
                  } ${cell.inMonth ? '' : 'is-outside'}`}
                >
                  {cell.day}
                </div>
              );
            })}
          </div>
          <T size="caption" tone="tertiary">
            {monthStudies} study {monthStudies === 1 ? 'day' : 'days'} this month.
          </T>
        </Pane>

        <Pane className="mt-16 col gap-8">
          <div className="row between">
            <span className="t-body">Reviews today</span>
            <span className="tabnum strong">{view.reviewsToday}</span>
          </div>
          <div className="row between">
            <span className="t-body">Days studied (all time)</span>
            <span className="tabnum strong">{studied.size}</span>
          </div>
          <div className="row between">
            <span className="t-body">New words today</span>
            <span className="tabnum strong">
              {view.newToday} / {state.prefs.dailyNewGoal}
            </span>
          </div>
        </Pane>
        <PageFooter />
      </div>
    </>
  );
}

export function SavedWordsScreen() {
  const { state, actions } = useApp();
  const words = useMemo(
    () => state.bookmarks.map((id) => getWord(id)).filter((word): word is NonNullable<typeof word> => Boolean(word)),
    [state.bookmarks]
  );

  return (
    <WordListScreen
      title="Saved words"
      emptyTitle="No saved words yet"
      emptyBody="Bookmark a word from the dictionary or from a lesson and it will be waiting here."
      words={words}
      actions={actions}
      emptyAction={<Button onClick={() => navigate('/dictionary')}>Open dictionary</Button>}
    />
  );
}

export function DifficultWordsScreen() {
  const { state, actions } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const [toast, showToast] = useToast();

  return (
    <>
      <AppBar title="Difficult words" back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-10">
          <span className="eyebrow">Weak vocabulary</span>
          <T size="headline" as="h1">
            {view.weakness.length} {view.weakness.length === 1 ? 'word' : 'words'} need attention
          </T>
          <T size="bodySm" tone="muted" className="break">
            Chosen from lapses, missed recalls and practice mistakes — the actual record, not a guess.
          </T>
          <Button
            block
            disabled={view.weakness.length === 0}
            onClick={() => {
              if (actions.startPractice('difficult')) navigate('/session/practice/difficult');
            }}
          >
            Practise these words
          </Button>
        </Pane>

        <div className="col gap-2 mt-20">
          {view.weakness.map((entry) => (
            <div key={entry.word.id} className="listrow">
              <button
                type="button"
                className="listrow__body col gap-2"
                style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer' }}
                onClick={() => navigate(`/dictionary/${entry.word.id}`)}
              >
                <span className="t-body strong">{entry.word.en}</span>
                <Fa className="t-body-sm muted">{entry.word.fa}</Fa>
                <span className="t-caption" style={{ color: 'var(--m-color-warning)' }}>
                  {entry.reasons.join(' · ')}
                </span>
              </button>
              <button
                type="button"
                className="iconbtn"
                aria-label={`Save ${entry.word.en}`}
                onClick={() => {
                  actions.toggleBookmark(entry.word.id);
                  showToast('Saved for later');
                }}
              >
                <Icon name="bookmark" size="var(--m-icon-md)" />
              </button>
            </div>
          ))}
          {view.weakness.length === 0 ? (
            <T size="bodySm" tone="muted" className="mt-8">
              Nothing is flagged yet. Complete a few reviews and this list fills from real lapses.
            </T>
          ) : null}
        </div>
        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}

export function MistakesScreen() {
  const { state } = useApp();
  const rows = useMemo(
    () =>
      [...state.mistakes]
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 60)
        .flatMap((mistake) => {
          const word = getWord(mistake.wordId);
          return word ? [{ mistake, word }] : [];
        }),
    [state.mistakes]
  );

  return (
    <>
      <AppBar title="Mistake history" subtitle={`${state.mistakes.length} recorded`} back />
      <div className="page page--stack">
        {rows.length === 0 ? (
          <Pane className="col gap-10">
            <T size="headline" as="h1">
              No mistakes recorded
            </T>
            <T size="bodySm" tone="muted">
              Practice mistakes are logged here with the exercise type and what you chose.
            </T>
            <Button onClick={() => navigate('/practice')}>Open practice</Button>
          </Pane>
        ) : (
          <div className="col gap-2">
            {rows.map(({ mistake, word }) => (
              <div key={mistake.id} className="listrow">
                <span className="listrow__tile" style={{ color: 'var(--m-color-error)' }}>
                  <Icon name="close" size="var(--m-icon-md)" />
                </span>
                <button
                  type="button"
                  className="listrow__body col gap-2"
                  style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer' }}
                  onClick={() => navigate(`/dictionary/${word.id}`)}
                >
                  <span className="t-body strong">{word.en}</span>
                  <span className="t-caption tertiary">
                    {mistake.exercise} · chose “{mistake.chosen || '—'}” ·{' '}
                    {new Date(mistake.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}
                  </span>
                </button>
              </div>
            ))}
          </div>
        )}
        <PageFooter />
      </div>
    </>
  );
}

function WordListScreen({
  title,
  emptyTitle,
  emptyBody,
  words,
  actions,
  emptyAction,
}: {
  title: string;
  emptyTitle: string;
  emptyBody: string;
  words: NonNullable<ReturnType<typeof getWord>>[];
  actions: ReturnType<typeof useApp>['actions'];
  emptyAction: React.ReactNode;
}) {
  const { state } = useApp();
  return (
    <>
      <AppBar title={title} back />
      <div className="page page--stack">
        {words.length === 0 ? (
          <Pane className="col gap-10">
            <T size="headline" as="h1">
              {emptyTitle}
            </T>
            <T size="bodySm" tone="muted" className="break">
              {emptyBody}
            </T>
            {emptyAction}
          </Pane>
        ) : (
          <div className="col gap-2">
            {words.map((word) => {
              const memory = state.memory[word.id];
              return (
                <div key={word.id} className="listrow">
                  <button
                    type="button"
                    className="listrow__body col gap-2"
                    style={{ border: 0, background: 'transparent', padding: 0, textAlign: 'left', cursor: 'pointer' }}
                    onClick={() => navigate(`/dictionary/${word.id}`)}
                  >
                    <span className="row gap-8">
                      <span className="t-body strong">{word.en}</span>
                      {memory?.introducedAt ? (
                        <Pill tone={isDue(memory) ? 'accent' : 'locked'}>
                          {isDue(memory) ? 'Due' : isMastered(memory) ? 'Mastered' : 'Learning'}
                        </Pill>
                      ) : null}
                    </span>
                    <Fa className="t-body-sm muted">{word.fa}</Fa>
                  </button>
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={`Remove ${word.en} from saved`}
                    aria-pressed
                    onClick={() => actions.toggleBookmark(word.id)}
                  >
                    <Icon name="bookmark" size="var(--m-icon-md)" className="accent" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
        <PageFooter />
      </div>
    </>
  );
}
