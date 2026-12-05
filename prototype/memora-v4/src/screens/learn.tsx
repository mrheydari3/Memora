/**
 * Learn — the CEFR path.
 *
 * Every level opens without a lock, subscription or streak requirement. Lessons
 * are sequential because the bundled dataset carries no verified topic metadata;
 * claiming "Travel" or "Business" categories would be inventing content the
 * curriculum cannot support.
 */

import { useMemo } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, Fa, Meter, Pane, Pill, ProgressRail, T } from '../ui/core';
import { Icon } from '../ui/Icon';
import {
  CURRICULUM_TOTALS,
  LEVELS,
  getLesson,
  getLevel,
  toneForLevel,
  wordsByIds,
} from '../lib/curriculum';
import { count, percent } from '../lib/format';
import { navigate } from '../lib/router';
import { pickNextLesson, reviewQueue } from '../lib/session';
import { levelProgress } from '../lib/stats';
import { useApp } from '../lib/store';

function levelToneStyle(code: string) {
  return { ['--level-tone' as string]: `var(--m-color-${toneForLevel(code)})` } as React.CSSProperties;
}

export function LearnScreen() {
  const { state } = useApp();
  const current = state.prefs.level;
  const currentLevel = getLevel(current) ?? LEVELS[0];
  const progress = levelProgress(state, currentLevel.code);
  const nextId = pickNextLesson(state, currentLevel.code);
  const next = nextId ? getLesson(nextId) : null;
  const dueIds = useMemo(() => new Set(reviewQueue(state)), [state]);

  return (
    <>
      <AppBar
        title="Learn"
        subtitle={`A1–C1 · ${count(CURRICULUM_TOTALS.full)} words in the curriculum`}
        actions={
          <button type="button" className="iconbtn" aria-label="Open dictionary" onClick={() => navigate('/dictionary')}>
            <Icon name="search" size="var(--m-icon-xl)" />
          </button>
        }
      />
      <div className="page">
        <Pane tone="scene" className="col gap-14 mt-4">
          <div className="row between gap-8">
            <span className="eyebrow">Your path</span>
            <span className="level-badge" style={levelToneStyle(currentLevel.code)}>
              {currentLevel.code}
            </span>
          </div>
          <div className="col gap-4">
            <h1 className="t-headline">
              {currentLevel.code} · {currentLevel.name}
            </h1>
            <T size="bodySm" tone="muted" className="break">
              {currentLevel.blurb}
            </T>
          </div>
          <ProgressRail
            label="Level progress"
            segments={[
              { value: progress.mastered, color: 'var(--m-state-review)', label: 'Mastered' },
              {
                value: Math.max(0, progress.introduced - progress.mastered),
                color: 'var(--m-state-learning)',
                label: 'Learning',
              },
              {
                value: Math.max(0, progress.total - progress.introduced),
                color: 'var(--m-color-outline-soft)',
                label: 'Not started',
              },
            ]}
          />
          <div className="row gap-10 wrap">
            <Pill>{count(progress.introduced)} of {count(progress.total)} words</Pill>
            <Pill>{progress.completedLessons} of {progress.lessons} lessons</Pill>
            {progress.due > 0 ? <Pill tone="accent">{progress.due} due</Pill> : null}
          </div>
          {next ? (
            <Button
              block
              iconAfter="arrow-right"
              onClick={() => navigate(`/learn/${next.level}/${next.unitId}/${next.id}`)}
            >
              {progress.completedLessons === progress.lessons
                ? `Revisit ${next.name}`
                : `Continue · ${next.name}`}
            </Button>
          ) : null}
        </Pane>

        <div className="mt-24">
          <div className="row between gap-8">
            <T size="headline" as="h2">
              Levels
            </T>
            <T size="caption" tone="tertiary">
              Open any level
            </T>
          </div>
          <div className="level-grid mt-12">
            {LEVELS.map((level) => {
              const stats = levelProgress(state, level.code);
              const isCurrent = level.code === current;
              return (
                <button
                  key={level.code}
                  type="button"
                  className={`level-card ${isCurrent ? 'is-current' : ''}`}
                  onClick={() => navigate(`/learn/${level.code}`)}
                >
                  <div className="row between gap-8">
                    <span className="level-badge" style={levelToneStyle(level.code)}>
                      {level.code}
                    </span>
                    {isCurrent ? <Pill tone="accent">Current</Pill> : null}
                  </div>
                  <div className="col gap-2">
                    <span className="t-body-lg strong">{level.name}</span>
                    <span className="t-body-sm muted break">{level.blurb}</span>
                  </div>
                  <div className="col gap-6">
                    <Meter value={stats.coverage} label={`${level.code} coverage`} />
                    <div className="row between">
                      <span className="t-caption tertiary tabnum">
                        {count(stats.introduced)} / {count(stats.total)} words
                      </span>
                      <span className="t-caption tertiary tabnum">{percent(stats.coverage)}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-24 col gap-8">
          <div className="row between">
            <T size="headline" as="h2">
              {currentLevel.code} units
            </T>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate(`/learn/${currentLevel.code}`)}>
              Open level
            </button>
          </div>
          {currentLevel.units.map((unit) => {
            const done = unit.lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length;
            const unitDue = unit.lessons.reduce(
              (sum, lesson) => sum + lesson.wordIds.filter((id) => dueIds.has(id)).length,
              0
            );
            return (
              <Pane key={unit.id} className="col gap-10">
                <div className="row between gap-8">
                  <div className="col gap-2">
                    <T size="body" className="strong">
                      {unit.name}
                    </T>
                    <T size="caption" tone="tertiary">
                      {unit.range} · {done}/{unit.lessons.length} complete
                    </T>
                  </div>
                  {unitDue > 0 ? <Pill tone="accent">{unitDue} due</Pill> : null}
                </div>
                <div className="col gap-6">
                  {unit.lessons.map((lesson) => (
                    <LessonRow key={lesson.id} lessonId={lesson.id} />
                  ))}
                </div>
              </Pane>
            );
          })}
        </div>

        <T size="caption" tone="tertiary" className="mt-20 break">
          This prototype carries {count(CURRICULUM_TOTALS.fixture)} of the{' '}
          {count(CURRICULUM_TOTALS.full)} bundled words — 144 per level, 12 per lesson. The full
          curriculum structure is identical.
        </T>
        <PageFooter />
      </div>
    </>
  );
}

function LessonRow({ lessonId }: { lessonId: string }) {
  const { state } = useApp();
  const lesson = getLesson(lessonId);
  if (!lesson) return null;
  const introduced = lesson.wordIds.filter((wordId) => state.memory[wordId]?.introducedAt).length;
  const done = Boolean(state.lessons[lesson.id]?.completedAt);
  return (
    <button
      type="button"
      className={`lesson-row ${done ? 'is-done' : ''}`}
      onClick={() => navigate(`/learn/${lesson.level}/${lesson.unitId}/${lesson.id}`)}
    >
      <span className="lesson-row__index" aria-hidden="true">
        {done ? <Icon name="check" size="var(--m-icon-md)" /> : lesson.index}
      </span>
      <span className="listrow__body col gap-2">
        <span className="t-body strong">{lesson.name}</span>
        <span className="t-caption tertiary tabnum">
          Words {lesson.range} · {introduced}/{lesson.wordIds.length} introduced
        </span>
      </span>
      <Icon name="chevron-right" size="var(--m-icon-md)" />
    </button>
  );
}

export function LevelScreen({ code }: { code: string }) {
  const { state } = useApp();
  const level = getLevel(code);
  if (!level) {
    return (
      <>
        <AppBar title="Level" back />
        <div className="page">
          <T size="body">That level does not exist in this curriculum.</T>
        </div>
      </>
    );
  }
  const stats = levelProgress(state, level.code);
  const nextId = pickNextLesson(state, level.code);
  const next = nextId ? getLesson(nextId) : null;
  const levelIndex = LEVELS.findIndex((entry) => entry.code === level.code);
  const previous = levelIndex > 0 ? LEVELS[levelIndex - 1] : null;
  const following = levelIndex < LEVELS.length - 1 ? LEVELS[levelIndex + 1] : null;

  return (
    <>
      <AppBar title={`${level.code} · ${level.name}`} back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-14">
          <div className="row between gap-8">
            <span className="level-badge" style={levelToneStyle(level.code)}>
              {level.code}
            </span>
            {stats.due > 0 ? <Pill tone="accent">{stats.due} due</Pill> : null}
          </div>
          <T size="body" tone="muted" className="break">
            {level.blurb}
          </T>
          <div className="stat-strip">
            <div className="stat">
              <span className="stat__value tabnum">{count(stats.introduced)}</span>
              <span className="stat__label">Introduced</span>
            </div>
            <div className="stat">
              <span className="stat__value tabnum">{count(stats.learning)}</span>
              <span className="stat__label">Learning</span>
            </div>
            <div className="stat">
              <span className="stat__value tabnum">{count(stats.mastered)}</span>
              <span className="stat__label">Mastered</span>
            </div>
          </div>
          <div className="col gap-6">
            <Meter value={stats.coverage} label="Level coverage" />
            <div className="col gap-2 t-caption tertiary tabnum">
              <span>
                {percent(stats.coverage)} of this level's {count(stats.total)} prototype words
              </span>
              <span>{count(stats.lessons - stats.completedLessons)} lessons left</span>
            </div>
          </div>
          {next ? (
            <Button block onClick={() => navigate(`/learn/${next.level}/${next.unitId}/${next.id}`)} iconAfter="arrow-right">
              {stats.completedLessons === 0 ? 'Start the level' : 'Continue'}
            </Button>
          ) : null}
        </Pane>

        <div className="col gap-12 mt-24">
          {level.units.map((unit) => {
            const done = unit.lessons.filter((lesson) => state.lessons[lesson.id]?.completedAt).length;
            return (
              <Pane key={unit.id} className="col gap-10">
                <button
                  type="button"
                  className="row between gap-8"
                  style={{ border: 0, background: 'transparent', padding: 0, cursor: 'pointer', textAlign: 'left' }}
                  onClick={() => navigate(`/learn/${level.code}/${unit.id}`)}
                >
                  <span className="col gap-2">
                    <span className="t-body strong">{unit.name}</span>
                    <span className="t-caption tertiary">
                      {unit.range} · {done}/{unit.lessons.length} complete
                    </span>
                  </span>
                  <Icon name="chevron-right" size="var(--m-icon-md)" />
                </button>
                <div className="col gap-6">
                  {unit.lessons.map((lesson) => (
                    <LessonRow key={lesson.id} lessonId={lesson.id} />
                  ))}
                </div>
              </Pane>
            );
          })}
        </div>

        <div className="row gap-8 mt-20 wrap">
          {previous ? (
            <Button variant="secondary" size="sm" onClick={() => navigate(`/learn/${previous.code}`)}>
              ← {previous.code}
            </Button>
          ) : null}
          {following ? (
            <Button variant="secondary" size="sm" onClick={() => navigate(`/learn/${following.code}`)}>
              {following.code} →
            </Button>
          ) : null}
        </div>

        <T size="caption" tone="tertiary" className="mt-16 break">
          The full curriculum holds {count(level.totalAvailable)} {level.code} words. This prototype
          bundles {count(level.totalWords)} of them so every screen loads instantly offline.
        </T>
        <PageFooter />
      </div>
    </>
  );
}

export function UnitScreen({ code, unitId }: { code: string; unitId: string }) {
  const { state } = useApp();
  const level = getLevel(code);
  const unit = level?.units.find((entry) => entry.id === unitId);
  if (!level || !unit) {
    return (
      <>
        <AppBar title="Unit" back />
        <div className="page">
          <T size="body">That unit does not exist.</T>
        </div>
      </>
    );
  }
  const words = wordsByIds(unit.lessons.flatMap((lesson) => lesson.wordIds));
  const introduced = words.filter((word) => state.memory[word.id]?.introducedAt).length;

  return (
    <>
      <AppBar title={`${level.code} · ${unit.name}`} back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-10">
          <span className="eyebrow">{unit.range}</span>
          <T size="title" as="h1">
            {unit.name}
          </T>
          <T size="bodySm" tone="muted">
            {count(words.length)} words · {count(introduced)} introduced
          </T>
          <Meter value={introduced / Math.max(1, words.length)} label="Unit progress" />
        </Pane>

        <div className="col gap-6 mt-20">
          {unit.lessons.map((lesson) => (
            <LessonRow key={lesson.id} lessonId={lesson.id} />
          ))}
        </div>
        <PageFooter />
      </div>
    </>
  );
}

export function LessonOverviewScreen({ code, unitId, lessonId }: { code: string; unitId: string; lessonId: string }) {
  const { state, actions } = useApp();
  const lesson = getLesson(lessonId);
  const level = getLevel(code);
  if (!lesson || !level) {
    return (
      <>
        <AppBar title="Lesson" back />
        <div className="page">
          <T size="body">That lesson does not exist.</T>
        </div>
      </>
    );
  }
  const words = wordsByIds(lesson.wordIds);
  const introduced = words.filter((word) => state.memory[word.id]?.introducedAt).length;
  const completed = state.lessons[lesson.id]?.completedAt;
  const sessionHere = state.session?.lessonId === lesson.id ? state.session : null;

  const start = () => {
    if (actions.startLesson(lesson.id)) navigate(`/session/lesson/${lesson.id}`);
  };

  return (
    <>
      <AppBar title={`${level.code} · ${lesson.name}`} back />
      <div className="page page--stack">
        <Pane tone="scene" className="col gap-12">
          <div className="row between gap-8">
            <span className="eyebrow">
              {unitId.replace('u-', '').toUpperCase()} · words {lesson.range}
            </span>
            {completed ? <Pill tone="success">Completed</Pill> : null}
          </div>
          <T size="title" as="h1">
            {lesson.name}
          </T>
          <T size="bodySm" tone="muted" className="break">
            {words.length} words. Each one is introduced, then recalled twice — once from English
            and once back into English.
          </T>
          <div className="row gap-10 wrap">
            <Pill>{introduced}/{words.length} introduced</Pill>
            <Pill>{words.length * 2} steps</Pill>
            <Pill>~{Math.max(3, Math.round((words.length * 2 * 9) / 60))} min</Pill>
          </div>
          {sessionHere ? (
            <Button block onClick={() => navigate(`/session/lesson/${lesson.id}`)}>
              Resume session
            </Button>
          ) : (
            <Button block onClick={start} iconAfter="arrow-right">
              {completed ? 'Practise this lesson again' : 'Start lesson'}
            </Button>
          )}
        </Pane>

        <div className="mt-24 col gap-2">
          <div className="row between">
            <T size="headline" as="h2">
              Words in this lesson
            </T>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('/dictionary')}>
              Dictionary
            </button>
          </div>
          {words.map((word) => {
            const memory = state.memory[word.id];
            return (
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
                {memory?.introducedAt ? (
                  <Pill tone="locked">Seen</Pill>
                ) : (
                  <Icon name="chevron-right" size="var(--m-icon-md)" />
                )}
              </button>
            );
          })}
        </div>

        <T size="caption" tone="tertiary" className="mt-16 break">
          Lesson order is sequential because the bundled dataset has no verified topic metadata.
          Introducing topic names the source cannot support would misrepresent the curriculum.
        </T>
        <PageFooter />
      </div>
    </>
  );
}

