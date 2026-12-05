/**
 * Vocabulary surfaces: the word card, pronunciation, bookmarking, exercise
 * options and review rating keys.
 *
 * Persian is always rendered through `<Fa>` (RTL + isolated + Vazirmatn). The
 * English headword keeps LTR. Nothing here fabricates lexical data: if the
 * bundled dataset has no IPA or part of speech, the card does not show a label
 * for it.
 */

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Fa, T } from './core';
import { Icon } from './Icon';
import { intervalPreviews } from '../lib/memory';
import { speak, speechSupported, tap } from '../lib/platform';
import type { Memory, Prefs, Rating, VocabWord } from '../lib/types';

// ---- Audio ------------------------------------------------------------------

export function AudioButton({
  text,
  label = 'Play pronunciation',
  prefs,
  small,
  auto,
  onUnavailable,
}: {
  text: string;
  label?: string;
  prefs: Prefs;
  small?: boolean;
  auto?: boolean;
  onUnavailable?: () => void;
}) {
  const [speaking, setSpeaking] = useState(false);
  const [supported] = useState(() => speechSupported());
  const playedOnce = useRef(false);

  const play = async () => {
    if (prefs.haptics) tap(6);
    const ok = await speak(text, { lang: prefs.voice, rate: prefs.speechRate });
    if (!ok) {
      onUnavailable?.();
      return;
    }
    setSpeaking(true);
    window.setTimeout(() => setSpeaking(false), 900);
  };

  useEffect(() => {
    if (!auto || !prefs.autoPronounce || playedOnce.current) return;
    playedOnce.current = true;
    void speak(text, { lang: prefs.voice, rate: prefs.speechRate });
  }, [auto, prefs.autoPronounce, prefs.voice, prefs.speechRate, text]);

  if (!supported) {
    return (
      <button
        type="button"
        className="iconbtn"
        aria-label={`${label} — audio unavailable on this device`}
        title="Audio unavailable on this device"
        onClick={() => onUnavailable?.()}
      >
        <Icon name="volume-off" size={small ? 'var(--m-icon-md)' : 'var(--m-icon-xl)'} />
      </button>
    );
  }

  return (
    <button
      type="button"
      className="iconbtn"
      aria-label={label}
      title={label}
      onClick={() => void play()}
      data-speaking={speaking || undefined}
    >
      <Icon name="volume" size={small ? 'var(--m-icon-md)' : 'var(--m-icon-xl)'} />
    </button>
  );
}

export function BookmarkButton({
  saved,
  onToggle,
  size,
}: {
  saved: boolean;
  onToggle: () => void;
  size?: string;
}) {
  return (
    <button
      type="button"
      className="iconbtn"
      aria-label={saved ? 'Remove from saved words' : 'Save this word'}
      aria-pressed={saved}
      title={saved ? 'Saved' : 'Save word'}
      onClick={onToggle}
    >
      <Icon
        name="bookmark"
        size={size ?? 'var(--m-icon-xl)'}
        className={saved ? 'accent' : undefined}
      />
    </button>
  );
}

// ---- Word card --------------------------------------------------------------

export function WordHead({
  word,
  prefs,
  saved,
  onBookmark,
  onUnavailable,
  showLevel,
  level,
}: {
  word: VocabWord;
  prefs: Prefs;
  saved: boolean;
  onBookmark: () => void;
  onUnavailable?: () => void;
  showLevel?: string;
  level?: string;
}) {
  return (
    <div className="col gap-8">
      <div className="row between gap-8">
        <div className="row gap-8 wrap">
          {level ? (
            <span className="level-badge" style={{ ['--level-tone' as string]: `var(--m-color-${level})` }}>
              {level}
            </span>
          ) : null}
          {showLevel ? <span className="pill">{showLevel}</span> : null}
        </div>
        <div className="row gap-2">
          <AudioButton text={word.en} prefs={prefs} onUnavailable={onUnavailable} />
          <BookmarkButton saved={saved} onToggle={onBookmark} />
        </div>
      </div>
      <h2 className="wordcard__word" lang="en" dir="ltr">
        {word.en}
      </h2>
    </div>
  );
}

/** English example with the headword highlighted, when it really contains it. */
export function ExampleSentence({ text, word }: { text: string; word: string }) {
  const pattern = word
    .trim()
    .split(/\s+/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('\\s+');
  let parts: ReactNode = text;
  if (pattern) {
    const matcher = new RegExp(`(${pattern})`, 'i');
    const pieces = text.split(matcher);
    parts = pieces.map((piece, index) =>
      matcher.test(piece) ? <mark key={index}>{piece}</mark> : <span key={index}>{piece}</span>
    );
  }
  return (
    <p className="wordcard__example" lang="en" dir="ltr">
      {parts}
    </p>
  );
}

// ---- Exercise options -------------------------------------------------------

export function OptionButton({
  text,
  index,
  state,
  rtl,
  onClick,
  disabled,
}: {
  text: string;
  index: number;
  state: 'idle' | 'correct' | 'wrong' | 'dim';
  rtl?: boolean;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`option ${state === 'correct' ? 'option--correct' : ''} ${state === 'wrong' ? 'option--wrong' : ''} ${state === 'dim' ? 'option--dim' : ''}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span className="option__key" aria-hidden="true">
        {index + 1}
      </span>
      {rtl ? (
        <span className="grow fa" lang="fa" dir="rtl">
          {text}
        </span>
      ) : (
        <span className="grow" lang="en" dir="ltr">
          {text}
        </span>
      )}
      {state === 'correct' ? <Icon name="check" size="var(--m-icon-lg)" /> : null}
      {state === 'wrong' ? <Icon name="close" size="var(--m-icon-lg)" /> : null}
    </button>
  );
}

// ---- Rating keys ------------------------------------------------------------

export const RATING_LABELS: Record<Rating, string> = {
  1: 'Again',
  2: 'Hard',
  3: 'Good',
  4: 'Easy',
};

export function RatingKeys({
  memory,
  onRate,
  disabled,
}: {
  memory: Memory;
  onRate: (rating: Rating) => void;
  disabled?: boolean;
}) {
  const previews = intervalPreviews(memory);
  return (
    <div className="rating-row" role="group" aria-label="How well did you recall this word?">
      {previews.map((preview) => (
        <button
          key={preview.rating}
          type="button"
          className={`rating rating--${RATING_LABELS[preview.rating].toLowerCase()}`}
          onClick={() => onRate(preview.rating)}
          disabled={disabled}
          title={`Next review in ${preview.label} · key ${preview.rating}`}
        >
          <span className="rating__label">{RATING_LABELS[preview.rating]}</span>
          <span className="rating__when">{preview.label}</span>
          <span className="rating__key">{preview.rating}</span>
        </button>
      ))}
    </div>
  );
}

// ---- Feedback ---------------------------------------------------------------

export function FeedbackStrip({
  correct,
  title,
  detail,
  persian,
}: {
  correct: boolean;
  title: string;
  detail?: string;
  persian?: string;
}) {
  return (
    <div className={`feedback ${correct ? '' : 'feedback--wrong'} reveal`} role="status" aria-live="polite">
      <span className="feedback__icon" aria-hidden="true">
        <Icon name={correct ? 'check' : 'close'} size="var(--m-icon-md)" />
      </span>
      <div className="col gap-2" style={{ minWidth: 0 }}>
        <T size="body" className="strong">
          {title}
        </T>
        {persian ? <Fa size="var(--m-type-body-lg-size)">{persian}</Fa> : null}
        {detail ? (
          <T size="bodySm" tone="muted" className="break">
            {detail}
          </T>
        ) : null}
      </div>
    </div>
  );
}

// ---- Mastery badge ----------------------------------------------------------

export function MasteryBadge({ memory }: { memory: Memory | undefined }) {
  if (!memory || !memory.introducedAt) return <span className="pill pill--locked">New</span>;
  if (memory.state === 'Review') {
    if (memory.stability >= 21 && memory.reps >= 3) return <span className="pill pill--success">Mastered</span>;
    return <span className="pill pill--accent">Review</span>;
  }
  if (memory.state === 'Relearning') return <span className="pill pill--danger">Relearning</span>;
  return <span className="pill pill--warning">Learning</span>;
}
