/**
 * Practice Center.
 *
 * Practice is deliberately separate from scheduled review: it is where a
 * learner experiments, and nothing here writes FSRS memory. A mistake is
 * recorded as a mistake, which feeds Difficult Words and the weakness list, but
 * casual guessing can never inflate mastery or retention.
 */

import { useMemo, useState } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, Pane, Pill, Sheet, T, Toast, useToast } from '../ui/core';
import { Icon, type IconName } from '../ui/Icon';
import { LEVELS, toneForLevel } from '../lib/curriculum';
import { PRACTICE_LABELS } from '../lib/exercises';
import { durationLabel, percent } from '../lib/format';
import { navigate } from '../lib/router';
import { overview } from '../lib/stats';
import { useApp } from '../lib/store';
import type { LevelCode, PracticeMode } from '../lib/types';

const MODES: PracticeMode[] = [
  'quick',
  'reverse',
  'spelling',
  'listening',
  'matching',
  'cloze',
  'speed',
  'difficult',
  'mixed',
];

const INSTRUCTIONS: Record<PracticeMode, string[]> = {
  quick: ['Read the English word.', 'Choose the Persian meaning that fits.', 'Eight questions, no timer.'],
  reverse: ['Read the Persian meaning.', 'Choose the English word.', 'This is production practice: harder than recognition.'],
  spelling: ['Read the Persian meaning and the letter hint.', 'Type the English word exactly.', 'Punctuation and spacing are ignored when checking.'],
  listening: ['Press play to hear the word.', 'Choose the meaning you heard.', 'If audio is unavailable, the mode says so instead of failing silently.'],
  matching: ['Tap an English word, then its Persian meaning.', 'Two rounds of four pairs.', 'A pair matched on the first try counts as correct.'],
  cloze: ['Read the real example sentence with one word missing.', 'Type the missing English word.', 'Only sentences from the bundled dataset are used.'],
  speed: ['Six questions against the clock.', 'Answer as quickly as you can read.', 'Speed is for fluency, never for mastery.'],
  difficult: ['Words you lapsed or missed, in rotation.', 'Recognition and production alternate.', 'Clearing this list takes repeated correct recall.'],
  mixed: ['A short adaptive mix: recognition, production, spelling and sentences.', 'Chosen from your level.', 'The best all-round warm-up.'],
};

export function PracticeScreen() {
  const { state, actions } = useApp();
  const view = useMemo(() => overview(state), [state]);
  const [pending, setPending] = useState<PracticeMode | null>(null);
  const [scope, setScope] = useState<LevelCode | 'ALL'>(state.prefs.level);
  const [toast, showToast] = useToast();

  const start = () => {
    if (!pending) return;
    if (actions.startPractice(pending, scope)) {
      navigate(`/session/practice/${pending}`);
    } else {
      // A silent button is a dead end: say why no session was built.
      showToast('No exercises are available for this scope yet');
    }
  };

  const recent = state.practice.slice(-4).reverse();

  return (
    <>
      <AppBar title="Practice" subtitle="No scheduling, no pressure" />
      <div className="page">
        <Pane tone="scene" className="col gap-10 mt-4">
          <span className="eyebrow">Practice center</span>
          <T size="title" as="h1">
            Choose an exercise
          </T>
          <T size="bodySm" tone="muted" className="break">
            Practice never changes your review schedule. It builds fluency and surfaces the words
            worth reviewing next.
          </T>
          <div className="row gap-8 wrap">
            <Pill>{view.weakness.length} weak words</Pill>
            <Pill>{state.practice.length} sessions recorded</Pill>
            {view.practiceAccuracy !== null ? (
              <Pill>Practice accuracy {percent(view.practiceAccuracy)}</Pill>
            ) : (
              <Pill tone="locked">No practice data yet</Pill>
            )}
          </div>
        </Pane>

        <div className="level-grid mt-20">
          {MODES.map((mode) => {
            const meta = PRACTICE_LABELS[mode];
            const isWeak = mode === 'difficult';
            return (
              <button
                key={mode}
                type="button"
                className="level-card"
                onClick={() => setPending(mode)}
              >
                <div className="row between gap-8">
                  <span
                    className="listrow__tile"
                    style={{
                      color: isWeak ? 'var(--m-color-warning)' : 'var(--m-color-primary)',
                      background: isWeak
                        ? 'color-mix(in srgb, var(--m-color-warning) 14%, transparent)'
                        : 'var(--m-color-accent-soft)',
                    }}
                  >
                    <Icon name={meta.icon as IconName} size="var(--m-icon-lg)" />
                  </span>
                  {isWeak && view.weakness.length > 0 ? (
                    <Pill tone="warning">{view.weakness.length}</Pill>
                  ) : null}
                </div>
                <span className="col gap-2">
                  <span className="t-body-lg strong">{meta.title}</span>
                  <span className="t-body-sm muted break">{meta.blurb}</span>
                </span>
              </button>
            );
          })}
        </div>

        {recent.length > 0 ? (
          <div className="mt-24">
            <div className="row between">
              <T size="headline" as="h2">
                Recent sessions
              </T>
              <span className="t-caption tertiary tabnum">{state.practice.length} total</span>
            </div>
            <div className="col gap-2 mt-8">
              {recent.map((result) => (
                <div key={result.id} className="listrow">
                  <span className="listrow__tile">
                    <Icon name={(PRACTICE_LABELS[result.mode]?.icon ?? 'bolt') as IconName} size="var(--m-icon-lg)" />
                  </span>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{PRACTICE_LABELS[result.mode]?.title ?? result.mode}</span>
                    <span className="t-caption tertiary tabnum">
                      {result.correct}/{result.total} correct · {durationLabel(result.durationMs)}
                    </span>
                  </span>
                  <span className="pill">{percent(result.correct / result.total)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        <T size="caption" tone="tertiary" className="mt-20 break">
          Every exercise is generated from the bundled curriculum. A mode that cannot build an
          unambiguous question skips it rather than inventing one — no distractor ever shares the
          correct answer's meaning or spelling.
        </T>
        <PageFooter />
        <Toast message={toast} />
      </div>

      <Sheet
        open={pending !== null}
        onClose={() => setPending(null)}
        title={pending ? PRACTICE_LABELS[pending].title : 'Practice'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPending(null)}>
              Cancel
            </Button>
            <Button block onClick={start}>
              Start session
            </Button>
          </>
        }
      >
        {pending ? (
          <div className="col gap-16">
            <T size="body" tone="muted" className="break">
              {PRACTICE_LABELS[pending].blurb}
            </T>
            <ol className="col gap-8" style={{ margin: 0, paddingLeft: 18 }}>
              {INSTRUCTIONS[pending].map((line) => (
                <li key={line} className="t-body-sm muted break">
                  {line}
                </li>
              ))}
            </ol>

            <div className="col gap-8">
              <span className="eyebrow">Scope</span>
              <div className="row gap-6 wrap">
                <button
                  type="button"
                  className={`chip ${scope === 'ALL' ? 'chip--active' : ''}`}
                  aria-pressed={scope === 'ALL'}
                  onClick={() => setScope('ALL')}
                >
                  All levels
                </button>
                {LEVELS.map((level) => (
                  <button
                    key={level.code}
                    type="button"
                    className={`chip ${scope === level.code ? 'chip--active' : ''}`}
                    aria-pressed={scope === level.code}
                    onClick={() => setScope(level.code)}
                  >
                    <span
                      className="level-dot"
                      style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level.code)})` }}
                    />
                    {level.code}
                  </button>
                ))}
              </div>
            </div>

            <div className="inset">
              <T size="caption" tone="tertiary" className="break">
                Practice answers are recorded as practice, never as reviews. FSRS is only updated by
                lessons and scheduled reviews.
              </T>
            </div>
          </div>
        ) : null}
      </Sheet>
    </>
  );
}
