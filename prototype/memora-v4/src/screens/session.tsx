/**
 * The session surface: lesson, review and practice in one focused shell.
 *
 * Design rules enforced here:
 *   - the denominator is fixed at session creation and shown as "n of total";
 *   - progression is explicit — an answer shows corrective feedback and waits,
 *     so a wrong answer is read rather than flashed past;
 *   - review ratings appear only after the answer is revealed;
 *   - leaving offers pause (resumable) or discard (explicit), never a silent
 *     loss of the queue;
 *   - every gesture has a button equivalent.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../lib/store';
import { navigate } from '../lib/router';
import {
  currentStep,
  evaluateText,
  expectedAnswer,
  sessionProgress,
  stepWord,
} from '../lib/session';
import { toneForLevel } from '../lib/curriculum';
import { Button, Fa, Meter, Pane, Pill, Sheet, T, Toast, useToast } from '../ui/core';
import { Icon } from '../ui/Icon';
import { AudioButton, BookmarkButton, ExampleSentence, FeedbackStrip, OptionButton, RatingKeys } from '../ui/word';
import { tap } from '../lib/platform';
import { emptyMemory } from '../lib/memory';

export function SessionScreen() {
  const { state, actions } = useApp();
  const session = state.session;
  const [exitOpen, setExitOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [toast, showToast] = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [initialIndex] = useState(() => state.session?.index ?? 0);

  const step = session ? currentStep(session) : null;
  const word = stepWord(step ?? null);
  const feedback = session?.feedback ?? null;
  const answered = feedback !== null;
  const liveRef = useRef<HTMLDivElement>(null);

  // A finished session clears itself; the result screen is the destination.
  useEffect(() => {
    if (!session) {
      if (state.lastResult) navigate(`/results/${state.lastResult.kind}`, { replace: true });
      else navigate('/home', { replace: true });
    }
  }, [session, state.lastResult]);

  useEffect(() => {
    setTyped('');
  }, [session?.index]);

  // Focus the typing field when a typed exercise appears.
  useEffect(() => {
    if (step && (step.kind === 'spell' || step.kind === 'cloze') && !answered) {
      const timer = window.setTimeout(() => inputRef.current?.focus(), 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [step, answered]);

  const canSubmitText = typed.trim().length > 0;

  const submitChoice = (optionId: string, correct: boolean) => {
    if (answered) return;
    if (state.prefs.haptics) tap(correct ? 10 : [12, 40, 12]);
    actions.choose(optionId, correct);
  };

  const submitText = () => {
    if (!step || (step.kind !== 'spell' && step.kind !== 'cloze') || !canSubmitText) return;
    const correct = evaluateText(step, typed);
    if (state.prefs.haptics) tap(correct ? 10 : [12, 40, 12]);
    actions.answerText(typed.trim(), correct);
  };

  const advance = () => {
    if (answered || (step?.kind === 'intro' && session?.revealed)) {
      actions.next();
      return;
    }
    if (step?.kind === 'intro') actions.reveal();
  };

  // Keyboard: 1–4 pick an option, Enter continues, Escape offers the exit sheet.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';
      if (event.key === 'Escape') {
        setExitOpen(true);
        return;
      }
      if (typing) return;
      if (step?.kind === 'choice' && !answered && /^[1-4]$/.test(event.key)) {
        const option = step.options[Number(event.key) - 1];
        if (option) submitChoice(option.id, option.correct);
        return;
      }
      // Rating keys 1–4 after the answer is revealed, matching the printed keys.
      if (
        step?.kind === 'rate' &&
        session?.revealed &&
        !session.feedback &&
        /^[1-4]$/.test(event.key)
      ) {
        actions.rate(Number(event.key) as 1 | 2 | 3 | 4);
        return;
      }
      if (event.key === 'Enter') {
        event.preventDefault();
        advance();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const progress = session ? sessionProgress(session) : 0;

  if (!session) return null;

  const level = word ? word.id.slice(3, 5).toUpperCase() : state.prefs.level;
  const title =
    session.kind === 'lesson'
      ? session.label
      : session.kind === 'review'
        ? 'Review'
        : session.label;
  // "Resumed" is decided once, from where the session stood when this screen
  // mounted — not from elapsed wall-clock time, which mislabelled a long
  // uninterrupted session as resumed.
  const resumed = initialIndex > 0;

  return (
    <div className="session">
      <div className="session__bar">
        <button
          type="button"
          className="iconbtn"
          aria-label="Exit session"
          onClick={() => setExitOpen(true)}
        >
          <Icon name="close" size="var(--m-icon-xl)" />
        </button>
        <div className="session__progress col gap-6">
          <div className="row between gap-8">
            <span className="t-caption tertiary" style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {title}
            </span>
            <span className="row gap-8">
              {session.mode === 'speed' ? <SpeedClock startedAt={session.startedAt} /> : null}
              <span className="t-caption tabnum tertiary">
                {session.done} of {session.total}
              </span>
            </span>
          </div>
          <Meter value={progress} label={`Session progress: ${session.done} of ${session.total} steps`} />
        </div>
        {session.kind === 'review' && session.undo.length > 0 ? (
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={() => actions.undo()}
            aria-label="Undo last review"
          >
            Undo
          </button>
        ) : (
          <span style={{ width: 44 }} aria-hidden="true" />
        )}
      </div>

      <div className="session__body">
        <div className="session__inner">
          <div className="row gap-6 wrap" style={{ marginBottom: 10 }}>
            <span
              className="level-badge"
              style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level)})` }}
            >
              {level}
            </span>
            {session.kind === 'practice' ? <Pill tone="accent">Practice</Pill> : null}
            {session.kind === 'review' ? <Pill tone="accent">Scheduled</Pill> : null}
            {resumed ? <Pill tone="locked">Resumed</Pill> : null}
          </div>

          {step && word ? (
            <StepView
              step={step}
              word={word}
              revealed={session.revealed}
              feedback={feedback}
              typed={typed}
              setTyped={setTyped}
              inputRef={inputRef}
              prefs={state.prefs}
              saved={state.bookmarks.includes(word.id)}
              onBookmark={() => {
                actions.toggleBookmark(word.id);
                showToast(state.bookmarks.includes(word.id) ? 'Removed from saved' : 'Saved for later');
              }}
              onChoose={submitChoice}
              onSubmitText={submitText}
              memory={state.memory[word.id] ?? emptyMemory()}
              onAudioUnavailable={() => showToast('Audio is unavailable on this device')}
              onMatch={(results) => actions.answerMatch(results)}
              answered={answered}
            />
          ) : null}

          <div className="session__spacer" />
        </div>
      </div>

      <div className="session__footer">
        <div className="session__footer-inner col gap-10">
          {feedback ? (
            <FeedbackStrip
              correct={feedback.correct}
              title={feedback.correct ? 'Correct' : 'Not quite'}
              persian={word ? `${word.en} — ${word.fa}` : undefined}
              detail={
                !feedback.correct && expectedAnswer(step ?? { kind: 'intro', wordId: '' })
                  ? `Answer: ${expectedAnswer(step ?? { kind: 'intro', wordId: '' })}`
                  : undefined
              }
            />
          ) : null}

          {step?.kind === 'rate' ? (
            session.revealed ? (
              <RatingKeys memory={state.memory[word?.id ?? ''] ?? emptyMemory()} onRate={actions.rate} />
            ) : (
              <Button block onClick={() => actions.reveal()} icon="volume">
                Show answer
              </Button>
            )
          ) : feedback ? (
            <Button block onClick={advance} iconAfter="arrow-right">
              Continue
            </Button>
          ) : step?.kind === 'intro' ? (
            <Button block onClick={advance} iconAfter={session.revealed ? 'arrow-right' : undefined}>
              {session.revealed ? 'Continue' : 'Show meaning'}
            </Button>
          ) : step?.kind === 'choice' ? (
            <T size="caption" tone="tertiary" className="text-center">
              Choose one answer. Keys 1–4 work too.
            </T>
          ) : (
            <Button block onClick={submitText} disabled={!canSubmitText}>
              Check answer
            </Button>
          )}

          <T size="caption" tone="tertiary" className="text-center">
            {session.kind === 'lesson'
              ? 'A lesson introduces a word, then asks you to recall it. Display alone never counts.'
              : session.kind === 'review'
                ? 'Your rating updates FSRS. Undo restores the previous schedule exactly.'
                : 'Practice does not change your review schedule.'}
          </T>
        </div>
      </div>

      <Sheet
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title="Leave this session?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setExitOpen(false)}>
              Keep going
            </Button>
            <Button
              block
              onClick={() => {
                actions.pause();
                setExitOpen(false);
                navigate('/home');
              }}
            >
              Save for later
            </Button>
          </>
        }
      >
        <div className="col gap-12">
          <T size="body" className="break">
            Your progress is kept at {session.done} of {session.total}. You can resume from Home.
          </T>
          <button
            type="button"
            className="listrow"
            onClick={() => {
              actions.discard();
              setExitOpen(false);
              navigate('/home');
            }}
          >
            <span className="listrow__tile" style={{ color: 'var(--m-color-error)' }}>
              <Icon name="trash" size="var(--m-icon-lg)" />
            </span>
            <span className="listrow__body col gap-2">
              <span className="t-body strong">Discard this session</span>
              <span className="t-body-sm muted">Answers already given stay in your history.</span>
            </span>
          </button>
        </div>
      </Sheet>
      <Toast message={toast} />
      <div ref={liveRef} aria-live="polite" className="sr-announcer">
        {feedback ? (feedback.correct ? 'Correct' : 'Incorrect') : ''}
      </div>
    </div>
  );
}

function StepView({
  step,
  word,
  revealed,
  feedback,
  typed,
  setTyped,
  inputRef,
  prefs,
  saved,
  onBookmark,
  onChoose,
  onSubmitText,
  memory,
  onAudioUnavailable,
  onMatch,
  answered,
}: {
  step: NonNullable<ReturnType<typeof currentStep>>;
  word: NonNullable<ReturnType<typeof stepWord>>;
  revealed: boolean;
  feedback: { correct: boolean; chosen: string; expected: string } | null;
  typed: string;
  setTyped: (value: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  prefs: ReturnType<typeof useApp>['state']['prefs'];
  saved: boolean;
  onBookmark: () => void;
  onChoose: (optionId: string, correct: boolean) => void;
  onSubmitText: () => void;
  memory: ReturnType<typeof emptyMemory>;
  onAudioUnavailable: () => void;
  onMatch: (results: { wordId: string; correct: boolean }[]) => void;
  answered: boolean;
}) {
  if (step.kind === 'intro') {
    return (
      <div className="wordcard col gap-16">
        <div className="row between gap-8">
          <span className="eyebrow">New word</span>
          <span className="row gap-2">
            <AudioButton text={word.en} prefs={prefs} onUnavailable={onAudioUnavailable} auto />
            <BookmarkButton saved={saved} onToggle={onBookmark} />
          </span>
        </div>
        <h1 className="wordcard__word" lang="en" dir="ltr">
          {word.en}
        </h1>
        {revealed ? (
          <div className="col gap-14 reveal">
            <Fa className="wordcard__meaning">{word.fa}</Fa>
            {word.example ? <ExampleSentence text={word.example} word={word.en} /> : null}
            <div className="row gap-8 wrap">
              <Pill>Introduced now</Pill>
              <Pill tone="locked">IPA not in dataset</Pill>
            </div>
          </div>
        ) : (
          <div className="col gap-6">
            <div
              aria-hidden="true"
              style={{
                height: 10,
                width: '72%',
                borderRadius: 999,
                background: 'var(--m-fill-tile)',
              }}
            />
            <div
              aria-hidden="true"
              style={{ height: 10, width: '46%', borderRadius: 999, background: 'var(--m-fill-tile)' }}
            />
            <T size="bodySm" tone="tertiary" className="mt-8">
              Meaning hidden — recall first, then reveal.
            </T>
          </div>
        )}
      </div>
    );
  }

  if (step.kind === 'rate') {
    return (
      <div className="wordcard col gap-16">
        <div className="row between gap-8">
          <span className="eyebrow">Due now</span>
          <span className="row gap-2">
            <AudioButton text={word.en} prefs={prefs} onUnavailable={onAudioUnavailable} />
            <BookmarkButton saved={saved} onToggle={onBookmark} />
          </span>
        </div>
        <h1 className="wordcard__word" lang="en" dir="ltr">
          {word.en}
        </h1>
        {revealed ? (
          <div className="col gap-14 reveal">
            <Fa className="wordcard__meaning">{word.fa}</Fa>
            {word.example ? <ExampleSentence text={word.example} word={word.en} /> : null}
            <div className="row gap-8 wrap">
              <Pill>{memory.reps} reviews</Pill>
              {memory.lapses > 0 ? <Pill tone="warning">{memory.lapses} lapses</Pill> : null}
              <Pill tone="locked">{memory.state}</Pill>
            </div>
          </div>
        ) : (
          <T size="bodySm" tone="tertiary">
            Say the meaning to yourself, then reveal. Rating an unrevealed answer would be guessing.
          </T>
        )}
      </div>
    );
  }

  if (step.kind === 'choice') {
    const promptIsPersian = step.direction === 'fa-en';
    return (
      <div className="col gap-16">
        <Pane tone="scene" className="col gap-12">
          <span className="eyebrow">
            {step.audio
              ? 'Listen, then choose the meaning'
              : promptIsPersian
                ? 'Choose the English word'
                : 'Choose the Persian meaning'}
          </span>
          {step.audio ? (
            <div className="col gap-12 center" style={{ alignItems: 'center', padding: '8px 0' }}>
              <AudioButton
                text={word.en}
                label="Play the word"
                prefs={prefs}
                auto
                onUnavailable={onAudioUnavailable}
              />
              <T size="bodySm" tone="tertiary">
                Audio only — the word is hidden.
              </T>
              {revealed ? null : null}
            </div>
          ) : promptIsPersian ? (
            <Fa className="wordcard__meaning" size="2rem">
              {step.prompt}
            </Fa>
          ) : (
            <h1 className="wordcard__word" lang="en" dir="ltr">
              {step.prompt}
            </h1>
          )}
          {!step.audio ? (
            <T size="bodySm" tone="tertiary">
              {promptIsPersian ? word.en.length : word.fa.length} characters · {memory.reps} prior reviews
            </T>
          ) : null}
        </Pane>

        <div className="options" role="group" aria-label="Answer options">
          {step.options.map((option, index) => {
            const state =
              feedback === null
                ? 'idle'
                : option.correct
                  ? 'correct'
                  : option.id === feedback.chosen
                    ? 'wrong'
                    : 'dim';
            return (
              <OptionButton
                key={option.id}
                text={option.text}
                index={index}
                state={state}
                rtl={!promptIsPersian}
                disabled={answered}
                onClick={() => onChoose(option.id, option.correct)}
              />
            );
          })}
        </div>
      </div>
    );
  }

  if (step.kind === 'spell') {
    return (
      <div className="col gap-16">
        <Pane tone="scene" className="col gap-10">
          <span className="eyebrow">Type the English word</span>
          <Fa className="wordcard__meaning" size="1.75rem">
            {step.prompt}
          </Fa>
          <T size="bodySm" tone="tertiary" className="tabnum">
            {step.hint}
          </T>
        </Pane>
        <div className="field field--lg">
          <label htmlFor="spell-input" className="sr-only">
            Your answer in English
          </label>
          <input
            id="spell-input"
            ref={inputRef}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onSubmitText();
              }
            }}
            disabled={answered}
            lang="en"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Type the word"
          />
        </div>
        {feedback ? (
          <Pane tone="inset" className="col gap-4">
            <T size="caption" tone="tertiary">
              Correct spelling
            </T>
            <T size="headline" lang="en" dir="ltr">
              {word.en}
            </T>
          </Pane>
        ) : null}
      </div>
    );
  }

  if (step.kind === 'cloze') {
    return (
      <div className="col gap-16">
        <Pane tone="scene" className="col gap-12">
          <span className="eyebrow">Fill in the blank</span>
          <p className="t-body-lg" lang="en" dir="ltr" style={{ lineHeight: 1.7 }}>
            {step.before}
            <span
              aria-label="missing word"
              style={{
                display: 'inline-block',
                minWidth: 72,
                borderBottom: '2px solid var(--m-color-primary)',
                marginInline: 4,
              }}
            >
              &nbsp;
            </span>
            {step.after}
          </p>
          <Fa className="t-body-sm muted">{step.hint}</Fa>
        </Pane>
        <div className="field field--lg">
          <label htmlFor="cloze-input" className="sr-only">
            The missing English word
          </label>
          <input
            id="cloze-input"
            ref={inputRef}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                onSubmitText();
              }
            }}
            disabled={answered}
            lang="en"
            dir="ltr"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Missing word"
          />
        </div>
        {feedback ? (
          <Pane tone="inset" className="col gap-4">
            <T size="caption" tone="tertiary">
              The sentence reads
            </T>
            <T size="bodyLg" lang="en" dir="ltr" className="break">
              {step.before}
              <strong style={{ color: 'var(--m-color-success)' }}>{step.answer}</strong>
              {step.after}
            </T>
          </Pane>
        ) : null}
      </div>
    );
  }

  return <MatchStep step={step} answered={answered} feedback={feedback} onSubmit={onMatch} />;
}

function MatchStep({
  step,
  answered,
  feedback,
  onSubmit,
}: {
  step: Extract<NonNullable<ReturnType<typeof currentStep>>, { kind: 'match' }>;
  answered: boolean;
  feedback: { correct: boolean; chosen: string; expected: string } | null;
  onSubmit: (results: { wordId: string; correct: boolean }[]) => void;
}) {
  const [selectedEn, setSelectedEn] = useState<string | null>(null);
  const [selectedFa, setSelectedFa] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string[]>([]);
  const [missed, setMissed] = useState<string[]>([]);

  useEffect(() => {
    setSelectedEn(null);
    setSelectedFa(null);
    setMatched([]);
    setWrong([]);
    setMissed([]);
  }, [step.wordId]);

  const pairs = step.pairs;
  const english = useMemo(() => [...pairs].sort((a, b) => a.en.localeCompare(b.en)), [pairs]);
  const persian = useMemo(() => [...pairs].sort((a, b) => a.id.localeCompare(b.id)), [pairs]);

  const pick = (side: 'en' | 'fa', id: string) => {
    if (answered) return;
    if (matched.includes(id)) return;
    const nextEn = side === 'en' ? id : selectedEn;
    const nextFa = side === 'fa' ? id : selectedFa;

    if (side === 'en') setSelectedEn(id);
    else setSelectedFa(id);

    if (nextEn && nextFa) {
      if (nextEn === nextFa) {
        const nextMatched = [...matched, nextEn];
        setMatched(nextMatched);
        setSelectedEn(null);
        setSelectedFa(null);
        if (nextMatched.length === pairs.length) {
          onSubmit(
            pairs.map((pair) => ({
              wordId: pair.id,
              correct: !missed.includes(pair.id),
            }))
          );
        }
      } else {
        setWrong([nextEn, nextFa]);
        setMissed((current) => [...new Set([...current, nextEn, nextFa])]);
        window.setTimeout(() => {
          setWrong([]);
          setSelectedEn(null);
          setSelectedFa(null);
        }, 520);
      }
    }
  };

  return (
    <div className="col gap-14">
      <Pane tone="scene" className="col gap-6">
        <span className="eyebrow">Match the pairs</span>
        <T size="bodySm" tone="muted">
          {matched.length} of {pairs.length} matched. Tap a word, then its meaning.
        </T>
      </Pane>

      <div className="match-grid">
        <div className="col gap-8">
          {english.map((pair) => (
            <button
              key={pair.id}
              type="button"
              className={`match-btn ${selectedEn === pair.id ? 'is-selected' : ''} ${
                matched.includes(pair.id) ? 'is-matched' : ''
              } ${wrong.includes(pair.id) ? 'is-wrong' : ''}`}
              onClick={() => pick('en', pair.id)}
              disabled={matched.includes(pair.id)}
              lang="en"
              dir="ltr"
            >
              {pair.en}
            </button>
          ))}
        </div>
        <div className="col gap-8">
          {persian.map((pair) => (
            <button
              key={pair.id}
              type="button"
              className={`match-btn ${selectedFa === pair.id ? 'is-selected' : ''} ${
                matched.includes(pair.id) ? 'is-matched' : ''
              } ${wrong.includes(pair.id) ? 'is-wrong' : ''}`}
              onClick={() => pick('fa', pair.id)}
              disabled={matched.includes(pair.id)}
              lang="fa"
              dir="rtl"
            >
              <span className="fa-inline">{pair.fa}</span>
            </button>
          ))}
        </div>
      </div>

      {feedback ? (
        <T size="bodySm" tone={feedback.correct ? 'success' : 'warning'}>
          {feedback.correct ? 'Every pair matched first time.' : 'Some pairs needed a second attempt.'}
        </T>
      ) : null}
    </div>
  );
}

/** Elapsed time for the speed mode, whose copy promises a clock. */
function SpeedClock({ startedAt }: { startedAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  return (
    <span className="t-caption tabnum tertiary" aria-label={`Elapsed ${seconds} seconds`}>
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
    </span>
  );
}
