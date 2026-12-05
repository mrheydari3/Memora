/**
 * Onboarding — five short steps, no account.
 *
 * The level step says plainly that the choice is a starting preference rather
 * than a certified placement, and every optional step can be skipped.
 */

import { useMemo, useState } from 'react';
import { Brand } from '../ui/shell';
import { Button, Fa, Pane, Pill, Segmented, T, Toggle } from '../ui/core';
import { Icon } from '../ui/Icon';
import { LEVELS, getLesson, toneForLevel } from '../lib/curriculum';
import { count } from '../lib/format';
import { navigate, useRoute } from '../lib/router';
import { pickNextLesson } from '../lib/session';
import { useApp } from '../lib/store';
import type { LevelCode } from '../lib/types';

const STEP_TITLES = ['Welcome', 'Your level', 'Daily goal', 'Pronunciation', 'First lesson'];

export function OnboardingScreen() {
  const { state, actions } = useApp();
  const route = useRoute();
  const stepParam = Number(route.query.get('step') ?? '1');
  const step = Math.min(5, Math.max(1, Number.isFinite(stepParam) ? stepParam : 1));

  const [level, setLevel] = useState<LevelCode>(state.prefs.level);
  const [goal, setGoal] = useState(state.prefs.dailyNewGoal);
  const [custom, setCustom] = useState(String(state.prefs.dailyNewGoal));
  const [voice, setVoice] = useState(state.prefs.voice);
  const [autoPronounce, setAutoPronounce] = useState(state.prefs.autoPronounce);

  const firstLesson = useMemo(() => {
    const id = pickNextLesson(
      { ...state, prefs: { ...state.prefs, level } },
      level
    );
    return id ? getLesson(id) : null;
  }, [state, level]);

  const go = (next: number) => navigate(`/onboarding?step=${next}`);

  const finish = () => {
    actions.completeOnboarding({
      level,
      dailyNewGoal: goal,
      voice,
      autoPronounce,
    });
    if (firstLesson && actions.startLesson(firstLesson.id)) {
      navigate(`/session/lesson/${firstLesson.id}`);
    } else {
      navigate('/home');
    }
  };

  return (
    <div className="page page--stack" style={{ maxWidth: 560, minHeight: '100dvh', justifyContent: 'center' }}>
      <div className="row between gap-8" style={{ marginBottom: 20 }}>
        <Brand />
        <Pill tone="locked">
          {step} of {STEP_TITLES.length}
        </Pill>
      </div>

      <div className="row gap-4" aria-hidden="true" style={{ marginBottom: 24 }}>
        {STEP_TITLES.map((title, index) => (
          <span
            key={title}
            style={{
              flex: 1,
              height: 4,
              borderRadius: 4,
              background:
                index + 1 <= step ? 'var(--m-color-primary)' : 'var(--m-fill-track)',
            }}
          />
        ))}
      </div>

      <h1 className="sr-only">{`Onboarding step ${step}: ${STEP_TITLES[step - 1]}`}</h1>

      {step === 1 ? (
        <div className="col gap-20">
          <div className="col gap-10">
            <span className="eyebrow">Memora 4.0</span>
            <T size="title" as="p">
              English words,
              <br />
              Persian meanings.
            </T>
            <T size="body" tone="muted" className="break">
              A fixed A1–C1 vocabulary course with spaced review. No decks to build, no account, and
              every lesson works offline.
            </T>
          </div>
          <div className="col gap-8">
            {[
              { icon: 'learn' as const, title: 'A guided path', body: '60 lessons, 12 words each, A1 through C1.' },
              { icon: 'review' as const, title: 'Honest scheduling', body: 'FSRS-6 decides when each word returns.' },
              { icon: 'practice' as const, title: 'Practice that counts', body: 'Nine modes, separated from your schedule.' },
            ].map((row) => (
              <div className="row gap-12" key={row.title}>
                <span className="listrow__tile">
                  <Icon name={row.icon} size="var(--m-icon-lg)" />
                </span>
                <span className="col gap-2 grow">
                  <span className="t-body strong">{row.title}</span>
                  <span className="t-body-sm muted break">{row.body}</span>
                </span>
              </div>
            ))}
          </div>
          <Button block onClick={() => go(2)} iconAfter="arrow-right">
            Get started
          </Button>
          <T size="caption" tone="tertiary" className="text-center">
            English interface · Persian translations · no sign-up
          </T>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="col gap-16">
          <div className="col gap-6">
            <T size="title" as="p">
              Where would you like to start?
            </T>
            <T size="bodySm" tone="muted" className="break">
              This is a starting preference, not a placement result. Every level is open, and you can
              change it whenever you like.
            </T>
          </div>
          <div className="col gap-8" role="radiogroup" aria-label="Starting level">
            {LEVELS.map((entry) => {
              const selected = level === entry.code;
              return (
                <button
                  key={entry.code}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="lesson-row"
                  onClick={() => setLevel(entry.code)}
                  style={
                    selected
                      ? { boxShadow: 'inset 0 0 0 1.5px var(--m-color-primary)' }
                      : undefined
                  }
                >
                  <span
                    className="level-badge"
                    style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(entry.code)})` }}
                  >
                    {entry.code}
                  </span>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{entry.name}</span>
                    <span className="t-caption tertiary break">{entry.blurb}</span>
                  </span>
                  {selected ? <Icon name="check" size="var(--m-icon-lg)" className="accent" /> : null}
                </button>
              );
            })}
          </div>
          <Button block onClick={() => go(3)} iconAfter="arrow-right">
            Continue
          </Button>
          <Button variant="quiet" size="sm" onClick={() => go(1)}>
            Back
          </Button>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="col gap-16">
          <div className="col gap-6">
            <T size="title" as="p">
              How much is enough?
            </T>
            <T size="bodySm" tone="muted" className="break">
              A daily goal for new words. Reviews are additional and always come first.
            </T>
          </div>
          <div className="col gap-8" role="radiogroup" aria-label="Daily new-word goal">
            {[
              { value: 5, label: 'Casual', body: '5 new words a day' },
              { value: 10, label: 'Regular', body: '10 new words a day' },
              { value: 20, label: 'Intensive', body: '20 new words a day' },
            ].map((option) => {
              const selected = goal === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="lesson-row"
                  onClick={() => {
                    setGoal(option.value);
                    setCustom(String(option.value));
                  }}
                  style={selected ? { boxShadow: 'inset 0 0 0 1.5px var(--m-color-primary)' } : undefined}
                >
                  <span className="listrow__tile">
                    <Icon name={selected ? 'check' : 'target'} size="var(--m-icon-lg)" />
                  </span>
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{option.label}</span>
                    <span className="t-caption tertiary">{option.body}</span>
                  </span>
                  <span className="t-body strong tabnum">{option.value}</span>
                </button>
              );
            })}
          </div>
          <div className="field">
            <label htmlFor="onboarding-custom" className="t-body-sm muted" style={{ whiteSpace: 'nowrap' }}>
              Custom
            </label>
            <input
              id="onboarding-custom"
              type="number"
              min={1}
              max={60}
              inputMode="numeric"
              value={custom}
              onChange={(event) => {
                setCustom(event.target.value);
                const value = Number(event.target.value);
                if (Number.isFinite(value) && value >= 1 && value <= 60) setGoal(Math.round(value));
              }}
            />
            <span className="t-caption tertiary">words / day</span>
          </div>
          <Button block onClick={() => go(4)} iconAfter="arrow-right">
            Continue with {goal} a day
          </Button>
          <Button variant="quiet" size="sm" onClick={() => go(2)}>
            Back
          </Button>
        </div>
      ) : null}

      {step === 4 ? (
        <div className="col gap-16">
          <div className="col gap-6">
            <T size="title" as="p">
              How should words sound?
            </T>
            <T size="bodySm" tone="muted" className="break">
              Optional. Pronunciation uses the voice already installed on your device — nothing is
              downloaded and no audio is sent anywhere.
            </T>
          </div>
          <Pane className="col gap-14">
            <div className="col gap-8">
              <span className="eyebrow">Accent</span>
              <Segmented
                label="Accent"
                value={voice}
                onChange={setVoice}
                options={[
                  { value: 'en-US', label: 'US English' },
                  { value: 'en-GB', label: 'UK English' },
                ]}
              />
            </div>
            <Toggle
              label="Speak words automatically"
              description="Play a word when it first appears."
              checked={autoPronounce}
              onChange={setAutoPronounce}
            />
          </Pane>
          <Button block onClick={() => go(5)} iconAfter="arrow-right">
            Continue
          </Button>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              setAutoPronounce(false);
              go(5);
            }}
          >
            Skip — keep it silent
          </Button>
        </div>
      ) : null}

      {step === 5 ? (
        <div className="col gap-16">
          <div className="col gap-6">
            <T size="title" as="p">
              Your first lesson is ready
            </T>
            <T size="bodySm" tone="muted" className="break">
              Twelve words from {level}. Each one is introduced, then recalled — the point where
              learning actually starts.
            </T>
          </div>
          <Pane tone="scene" className="col gap-12">
            <div className="row between">
              <span
                className="level-badge"
                style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level)})` }}
              >
                {level}
              </span>
              <Pill>{goal} new / day</Pill>
            </div>
            <T size="headline" as="h2">
              {firstLesson ? firstLesson.name : 'Lesson 1'}
            </T>
            <T size="bodySm" tone="muted">
              {firstLesson ? `Words ${firstLesson.range}` : 'The first twelve words'} ·{' '}
              {firstLesson ? count(firstLesson.wordIds.length) : 12} words · about 4 minutes
            </T>
            {firstLesson ? (
              <div className="row gap-6 wrap">
                {firstLesson.wordIds.slice(0, 3).map((id) => {
                  const word = LEVELS.find((entry) => entry.code === level)?.words.find((entry) => entry.id === id);
                  if (!word) return null;
                  return (
                    <Pane tone="inset" key={id} className="col gap-2" style={{ padding: '8px 12px' }}>
                      <span className="t-body-sm strong">{word.en}</span>
                      <Fa className="t-caption muted">{word.fa}</Fa>
                    </Pane>
                  );
                })}
                <span className="t-caption tertiary" style={{ alignSelf: 'center' }}>
                  +{Math.max(0, firstLesson.wordIds.length - 3)} more
                </span>
              </div>
            ) : null}
          </Pane>
          <Button block onClick={finish} iconAfter="arrow-right">
            Start learning
          </Button>
          <Button variant="quiet" size="sm" onClick={() => go(4)}>
            Back
          </Button>
        </div>
      ) : null}
    </div>
  );
}
