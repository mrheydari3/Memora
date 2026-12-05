/**
 * Home — the daily focus screen.
 *
 * Order is deliberate and matches the "today first" layout the production app
 * already uses: one hero pane stating the day and its single action, then the
 * plan, then the reading rail. Everything shown is derived from state.
 */

import { useMemo } from 'react';
import { Button, Fa, Meter, Pane, Pill, ProgressRail, T, Toast, useToast } from '../ui/core';
import { BarChart, DataNote } from '../ui/charts';
import { Icon } from '../ui/Icon';
import { PageFooter, AppBar } from '../ui/shell';
import { AudioButton, BookmarkButton } from '../ui/word';
import { LEVELS, getLesson, getWord, toneForLevel, wordsByIds } from '../lib/curriculum';
import { count, greeting, percent } from '../lib/format';
import { isDue } from '../lib/memory';
import { recommend } from '../lib/recommendation';
import { navigate } from '../lib/router';
import { nextLessonId, pickNextLesson, weakWordIds } from '../lib/session';
import { overview } from '../lib/stats';
import { useApp } from '../lib/store';

export function HomeScreen() {
  const { state, actions } = useApp();
  const now = useMemo(() => new Date(), []);
  const view = useMemo(() => overview(state, now), [state, now]);
  const [toast, showToast] = useToast();

  const lessonId = nextLessonId(state) ?? pickNextLesson(state, state.prefs.level);
  const lesson = lessonId ? getLesson(lessonId) : null;
  const rec = recommend(state, view);
  const level = LEVELS.find((entry) => entry.code === state.prefs.level) ?? LEVELS[0];

  const wordOfDay = useMemo(() => {
    const day = Math.floor(now.getTime() / 86_400_000);
    const pool = level.words.length > 0 ? level.words : [];
    return pool[day % Math.max(1, pool.length)];
  }, [level, now]);

  const duePreview = useMemo(
    () =>
      Object.entries(state.memory)
        .filter(([, memory]) => isDue(memory, now))
        .slice(0, 3)
        .map(([wordId]) => getWord(wordId))
        .filter((word): word is NonNullable<typeof word> => Boolean(word)),
    [state.memory, now]
  );

  const weak = useMemo(() => wordsByIds(weakWordIds(state, 4)), [state]);

  const begin = () => {
    switch (rec.action) {
      case 'resume': {
        const session = state.session;
        if (!session) return;
        const to =
          session.kind === 'lesson'
            ? `/session/lesson/${session.lessonId}`
            : session.kind === 'review'
              ? '/session/review'
              : `/session/practice/${session.mode}`;
        navigate(to);
        return;
      }
      case 'review':
        if (actions.startReview()) navigate('/session/review');
        else showToast('Nothing is due right now');
        return;
      case 'lesson':
        if (rec.lessonId && actions.startLesson(rec.lessonId)) {
          navigate(`/session/lesson/${rec.lessonId}`);
        } else if (rec.lessonId) {
          showToast('That lesson is not available right now');
        }
        return;
      case 'practice':
        if (actions.startPractice('difficult')) navigate('/session/practice/difficult');
        return;
      default:
        navigate('/practice');
    }
  };

  const heroFigure =
    rec.kind === 'review' || rec.kind === 'overdue' || rec.kind === 'offline-review' ? (
      <span className="t-hero tabnum">{count(view.due)}</span>
    ) : null;

  return (
    <>
      <AppBar brand />
      <div className="page page--wide">
        {state.simulatedOffline ? (
          <div className="offline-banner mt-4" role="status">
            <Icon name="wifi-off" size="var(--m-icon-md)" />
            <span>Offline. Your curriculum, queue and progress are on this device.</span>
          </div>
        ) : null}

        <div className="home-grid mt-8">
          <div className="col gap-16">
            <T size="bodySm" tone="tertiary" className="mt-4">
              {greeting(now)} · {level.code} {level.name}
            </T>

            <Pane tone="scene" className="col gap-16">
              <div className="row between gap-12">
                <span className="eyebrow">{rec.eyebrow}</span>
                {view.overdue > 0 ? (
                  <Pill tone="warning">{view.overdue} overdue</Pill>
                ) : view.streak > 0 ? (
                  <span className="row gap-6 t-caption tertiary">
                    <Icon name="flame" size="var(--m-icon-sm)" />
                    {view.streak} day streak
                  </span>
                ) : null}
              </div>

              {heroFigure ? (
                <div className="col gap-4">
                  <div className="row gap-10 align-end">
                    {heroFigure}
                    <span className="t-headline muted" style={{ paddingBottom: 6 }}>
                      {view.due === 1 ? 'word due' : 'words due'}
                    </span>
                  </div>
                  <T size="body" tone="muted">
                    {rec.meta}
                  </T>
                </div>
              ) : (
                <div className="col gap-6">
                  <h1 className="t-hero" style={{ fontSize: rec.title.length > 24 ? '2rem' : undefined }}>
                    {rec.title}
                  </h1>
                  <T size="body" tone="muted" className="break">
                    {rec.meta}
                  </T>
                </div>
              )}

              <ProgressRail
                label="Words by memory state"
                segments={[
                  { value: view.introduced - view.learning, color: 'var(--m-state-review)', label: 'Review' },
                  { value: view.learning, color: 'var(--m-state-learning)', label: 'Learning' },
                  {
                    value: Math.max(0, level.totalWords - view.introduced),
                    color: 'color-mix(in srgb, var(--m-color-outline) 46%, transparent)',
                    label: 'Not introduced',
                  },
                ]}
              />
              <div className="legend">
                <span className="legend__item">
                  <span className="legend__dot" style={{ background: 'var(--m-state-review)' }} />
                  {count(Math.max(0, view.introduced - view.learning))} review
                </span>
                <span className="legend__item">
                  <span className="legend__dot" style={{ background: 'var(--m-state-learning)' }} />
                  {count(view.learning)} learning
                </span>
                <span className="legend__item">
                  <span
                    className="legend__dot"
                    style={{ background: 'color-mix(in srgb, var(--m-color-outline) 46%, transparent)' }}
                  />
                  {count(Math.max(0, level.totalWords - view.introduced))} not started
                </span>
              </div>

              <Button block onClick={begin} iconAfter="arrow-right">
                {rec.cta}
              </Button>
              <T size="caption" tone="tertiary" className="break">
                {rec.reason}
              </T>
            </Pane>

            <Pane className="col gap-14">
              <div className="row between gap-12">
                <div className="col gap-2">
                  <T size="headline" as="h2">
                    Today
                  </T>
                  <T size="caption" tone="tertiary">
                    {view.newToday} of {view.dailyNewGoal} new words · {view.reviewsToday} reviews
                  </T>
                </div>
                <div
                  className="row gap-8"
                  style={{
                    padding: '6px 12px',
                    borderRadius: 999,
                    background: view.goalComplete
                      ? 'color-mix(in srgb, var(--m-color-success) 14%, transparent)'
                      : 'var(--m-fill-tile)',
                  }}
                >
                  <Icon
                    name={view.goalComplete ? 'check' : 'flame'}
                    size="var(--m-icon-md)"
                    className={view.goalComplete ? 'accent' : undefined}
                  />
                  <span className="t-body-sm strong tabnum">
                    {view.goalComplete ? 'Goal met' : `${view.goalRemaining} to go`}
                  </span>
                </div>
              </div>
              <Meter
                value={Math.min(1, view.newToday / Math.max(1, view.dailyNewGoal))}
                label="Daily new-word goal"
              />
              <div className="row gap-8 wrap">
                <Pill>{view.streak} day streak</Pill>
                <Pill>Longest {view.longestStreak}</Pill>
                {view.reviewAccuracy !== null ? (
                  <Pill>Recall {percent(view.reviewAccuracy)}</Pill>
                ) : (
                  <Pill tone="locked">No recall data yet</Pill>
                )}
              </div>
            </Pane>

            {lesson ? (
              <Pane className="col gap-12">
                <div className="row between gap-8">
                  <span className="eyebrow">Continue your path</span>
                  <span
                    className="level-badge"
                    style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(lesson.level)})` }}
                  >
                    {lesson.level}
                  </span>
                </div>
                <div className="col gap-4">
                  <T size="headline" as="h3">
                    {lesson.name}
                  </T>
                  <T size="bodySm" tone="muted">
                    Words {lesson.range} of {level.fixtureCount} in this level
                  </T>
                </div>
                <Meter
                  value={
                    lesson.wordIds.filter((wordId) => state.memory[wordId]?.introducedAt).length /
                    lesson.wordIds.length
                  }
                  label="Lesson progress"
                />
                <Button
                  variant="quiet"
                  onClick={() => navigate(`/learn/${lesson.level}/${lesson.unitId}/${lesson.id}`)}
                  iconAfter="chevron-right"
                >
                  Lesson overview
                </Button>
              </Pane>
            ) : null}

            {weak.length > 0 ? (
              <Pane className="col gap-4">
                <T size="bodySm" tone="tertiary">
                  Difficult words
                </T>
                <button
                  type="button"
                  className="listrow"
                  onClick={() => navigate('/difficult')}
                  style={{ padding: 0 }}
                >
                  <span className="listrow__tile" style={{ color: 'var(--m-color-warning)' }}>
                    <Icon name="alert" size="var(--m-icon-lg)" />
                  </span>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">
                      {view.weakness.length} words need attention
                    </span>
                    <span className="t-body-sm muted break">
                      {weak.map((word) => word.en).slice(0, 3).join(' · ')}
                    </span>
                  </span>
                  <Icon name="chevron-right" size="var(--m-icon-md)" />
                </button>
              </Pane>
            ) : null}
          </div>

          <aside className="col gap-16">
            {wordOfDay ? (
              <Pane className="col gap-10">
                <div className="row between">
                  <span className="eyebrow">Word of the day</span>
                  <span className="row gap-2">
                    <AudioButton
                      text={wordOfDay.en}
                      prefs={state.prefs}
                      small
                      onUnavailable={() => showToast('Audio is unavailable on this device')}
                    />
                    <BookmarkButton
                      saved={state.bookmarks.includes(wordOfDay.id)}
                      onToggle={() => {
                        actions.toggleBookmark(wordOfDay.id);
                        showToast(
                          state.bookmarks.includes(wordOfDay.id) ? 'Removed from saved' : 'Saved for later'
                        );
                      }}
                      size="var(--m-icon-lg)"
                    />
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/dictionary/${wordOfDay.id}`)}
                  style={{ border: 0, background: 'transparent', textAlign: 'left', padding: 0, cursor: 'pointer' }}
                >
                  <span className="wordcard__word" style={{ fontSize: '2rem', display: 'block', color: 'var(--m-color-on-surface)' }}>
                    {wordOfDay.en}
                  </span>
                  <Fa className="mt-4" size="var(--m-type-body-lg-size)">
                    {wordOfDay.fa}
                  </Fa>
                </button>
                {wordOfDay.example ? (
                  <T size="bodySm" tone="muted" className="break">
                    “{wordOfDay.example}”
                  </T>
                ) : null}
              </Pane>
            ) : null}

            <Pane className="col gap-12">
              <div className="row between">
                <T size="body" className="strong">
                  This week
                </T>
                <span className="t-caption tertiary tabnum">
                  {view.activity.reduce((sum, day) => sum + day.count, 0)} reviews
                </span>
              </div>
              <BarChart
                data={view.activity}
                label="Reviews this week"
                height={76}
              />
              <DataNote>Measured activity — reviews recorded on each day.</DataNote>
            </Pane>

            <button
              type="button"
              className="field"
              onClick={() => navigate('/dictionary')}
              style={{ textAlign: 'left', cursor: 'pointer' }}
              aria-label={`Search English or Persian — ${count(level.totalWords)} words in this level`}
            >
              <span className="field__icon">
                <Icon name="search" size="var(--m-icon-lg)" />
              </span>
              <span className="t-body" style={{ color: 'var(--m-color-tertiary-container)', flex: 1 }}>
                Search English or Persian
              </span>
              <Icon name="chevron-right" size="var(--m-icon-md)" />
            </button>

            {duePreview.length > 0 ? (
              <Pane className="col gap-4">
                <div className="row between">
                  <span className="eyebrow">Due now</span>
                  <span className="t-caption tertiary tabnum">{view.due}</span>
                </div>
                {duePreview.map((word) => (
                  <button
                    key={word.id}
                    type="button"
                    className="listrow"
                    onClick={() => navigate(`/dictionary/${word.id}`)}
                  >
                    <span className="listrow__body col gap-2">
                      <span className="t-body strong">{word.en}</span>
                      <Fa className="t-body-sm muted">{word.fa}</Fa>
                    </span>
                    <Icon name="chevron-right" size="var(--m-icon-md)" />
                  </button>
                ))}
                <Button variant="secondary" size="sm" block onClick={() => navigate('/review')}>
                  Open review
                </Button>
              </Pane>
            ) : null}
          </aside>
        </div>

        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}

