/**
 * Dictionary — offline search over the bundled curriculum.
 *
 * Search is field-aware and script-aware: English matches run exact → prefix →
 * contains, Persian runs after them on a normalized key (Arabic yeh/kaf folded,
 * ZWNJ and harakat removed) while the displayed gloss stays untouched. No entry
 * is embellished with a part of speech or IPA the dataset does not have.
 */

import { useEffect, useMemo, useState } from 'react';
import { AppBar, PageFooter } from '../ui/shell';
import { Button, Chip, Fa, Pane, SearchField, T, Toast, useToast } from '../ui/core';
import { Icon } from '../ui/Icon';
import { AudioButton, BookmarkButton, ExampleSentence, MasteryBadge } from '../ui/word';
import { ALL_WORDS, LEVELS, getLevel, getWord, levelOfWord, toneForLevel, wordsByIds } from '../lib/curriculum';
import { count, dayLabel, percent } from '../lib/format';
import { isMastered, retrievability } from '../lib/memory';
import { searchCurriculum } from '../lib/persian';
import { navigate } from '../lib/router';
import { useApp } from '../lib/store';
import type { VocabWord } from '../lib/types';

type StatusFilter = 'all' | 'learning' | 'mastered' | 'saved';

const SEARCHABLE = ALL_WORDS.map((word) => ({
  ...word,
  level: levelOfWord(word.id) ?? 'A1',
}));

const RECENT_KEY = 'memora.v4.proto.recent';

export function useRecentWords(): [string[], (id: string) => void] {
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_KEY);
      if (raw) setRecent(JSON.parse(raw) as string[]);
    } catch {
      /* a missing history is not an error */
    }
  }, []);

  const push = (id: string) => {
    setRecent((current) => {
      const next = [id, ...current.filter((entry) => entry !== id)].slice(0, 8);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return [recent, push];
}

export function DictionaryScreen() {
  const { state } = useApp();
  const [query, setQuery] = useState('');
  const [level, setLevel] = useState<string>('ALL');
  const [status, setStatus] = useState<StatusFilter>('all');
  const [recent] = useRecentWords();

  const hits = useMemo(() => searchCurriculum(SEARCHABLE, query, 200), [query]);

  const filtered = useMemo(() => {
    return hits.filter((hit) => {
      if (level !== 'ALL' && hit.word.level !== level) return false;
      const memory = state.memory[hit.word.id];
      if (status === 'saved' && !state.bookmarks.includes(hit.word.id)) return false;
      if (status === 'mastered' && !isMastered(memory)) return false;
      if (status === 'learning' && !(memory?.introducedAt && !isMastered(memory))) return false;
      return true;
    });
  }, [hits, level, status, state.memory, state.bookmarks]);

  const savedWords = useMemo(() => wordsByIds(state.bookmarks).slice(0, 4), [state.bookmarks]);
  const recentWords = useMemo(() => wordsByIds(recent).slice(0, 4), [recent]);

  const searching = query.trim().length > 0;

  return (
    <>
      <AppBar title="Dictionary" subtitle={`${count(ALL_WORDS.length)} words · works offline`} back />
      <div className="page">
        <div className="mt-4">
          <SearchField
            value={query}
            onChange={setQuery}
            label="Search English or Persian"
            placeholder="Search English or Persian…"
            trailing={
              query ? (
                <button type="button" className="iconbtn" aria-label="Clear search" onClick={() => setQuery('')}>
                  <Icon name="close" size="var(--m-icon-md)" />
                </button>
              ) : undefined
            }
          />
        </div>

        <div className="chip-scroll mt-12">
          <Chip active={level === 'ALL'} onClick={() => setLevel('ALL')}>
            All
          </Chip>
          {LEVELS.map((entry) => (
            <Chip key={entry.code} active={level === entry.code} onClick={() => setLevel(entry.code)}>
              {entry.code}
            </Chip>
          ))}
        </div>

        <div className="chip-scroll mt-8">
          {(
            [
              ['all', 'Any status'],
              ['learning', 'In learning'],
              ['mastered', 'Mastered'],
              ['saved', 'Saved'],
            ] as [StatusFilter, string][]
          ).map(([value, label]) => (
            <Chip key={value} active={status === value} onClick={() => setStatus(value)}>
              {label}
            </Chip>
          ))}
        </div>

        {searching ? (
          <div className="col gap-2 mt-16">
            <div className="row between">
              <T size="caption" tone="tertiary">
                {filtered.length} {filtered.length === 1 ? 'result' : 'results'} for “{query.slice(0, 40)}”
              </T>
              {filtered.length > 40 ? (
                <T size="caption" tone="tertiary">
                  showing 40
                </T>
              ) : null}
            </div>
            {filtered.slice(0, 40).map((hit) => (
              <WordRow key={hit.word.id} word={hit.word} level={hit.word.level} />
            ))}
            {filtered.length === 0 ? (
              <div className="mt-8">
                <Pane className="col gap-10">
                  <div className="row gap-10">
                    <Icon name="search" size="var(--m-icon-lg)" />
                    <T size="body" className="strong">
                      Nothing matched
                    </T>
                  </div>
                  <T size="bodySm" tone="muted" className="break">
                    Try fewer letters, or search in the other script. Persian search folds Arabic
                    yeh and kaf, removes ZWNJ and harakat, and ignores Arabic-Indic digits.
                  </T>
                  <div className="row gap-8 wrap">
                    <Button variant="secondary" size="sm" onClick={() => setQuery('')}>
                      Clear search
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setStatus('all')}>
                      Any status
                    </Button>
                  </div>
                </Pane>
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <div className="mt-20">
              <div className="row between">
                <T size="headline" as="h2">
                  Browse
                </T>
                <T size="caption" tone="tertiary">
                  {count(ALL_WORDS.length)} words
                </T>
              </div>
              <div className="level-grid mt-12">
                {LEVELS.map((entry) => {
                  const levelWords = ALL_WORDS.filter((word) => levelOfWord(word.id) === entry.code);
                  const introduced = levelWords.filter((word) => state.memory[word.id]?.introducedAt).length;
                  return (
                    <button
                      key={entry.code}
                      type="button"
                      className="level-row"
                      onClick={() => setLevel(entry.code)}
                    >
                      <span
                        className="level-badge"
                        style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(entry.code)})` }}
                      >
                        {entry.code}
                      </span>
                      <span className="level-row__name">{entry.name}</span>
                      <span className="t-caption tertiary tabnum">
                        {introduced}/{levelWords.length}
                      </span>
                      <Icon name="chevron-right" size="var(--m-icon-sm)" className="tertiary" />
                    </button>
                  );
                })}
              </div>
              <T size="caption" tone="tertiary" className="mt-10 break">
                Persian search folds Arabic yeh and kaf, removes zero-width joiners and harakat,
                and ignores Arabic-Indic digits — so “ک” also finds words written with Arabic kaf.
              </T>
            </div>

            {savedWords.length > 0 ? (
              <div className="mt-24">
                <div className="row between">
                  <T size="headline" as="h2">
                    Saved
                  </T>
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('/saved')}>
                    All saved
                  </button>
                </div>
                <div className="col gap-2 mt-8">
                  {savedWords.map((word) => (
                    <WordRow key={word.id} word={word} level={levelOfWord(word.id) ?? 'A1'} />
                  ))}
                </div>
              </div>
            ) : null}

            {recentWords.length > 0 ? (
              <div className="mt-24">
                <T size="headline" as="h2">
                  Recently viewed
                </T>
                <div className="col gap-2 mt-8">
                  {recentWords.map((word) => (
                    <WordRow key={word.id} word={word} level={levelOfWord(word.id) ?? 'A1'} />
                  ))}
                </div>
              </div>
            ) : null}
          </>
        )}

        <PageFooter />
      </div>
    </>
  );
}

function WordRow({ word, level }: { word: VocabWord; level: string }) {
  const { state } = useApp();
  const memory = state.memory[word.id];
  return (
    <button
      type="button"
      className="listrow wordrow"
      onClick={() => navigate(`/dictionary/${word.id}`)}
      aria-label={`${word.en}, ${level}, ${word.fa}`}
    >
      <span className="row gap-8 wordrow__head">
        <span className="t-body strong" lang="en" dir="ltr">
          {word.en}
        </span>
        <span
          className="level-badge"
          style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level)})` }}
        >
          {level}
        </span>
      </span>
      <Fa className="t-body-sm muted wordrow__fa">{word.fa}</Fa>
      <MasteryBadge memory={memory} />
    </button>
  );
}

export function WordDetailsScreen({ wordId }: { wordId: string }) {
  const { state, actions } = useApp();
  const word = getWord(wordId);
  const [toast, showToast] = useToast();
  const [, pushRecent] = useRecentWords();

  useEffect(() => {
    if (word) pushRecent(word.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wordId]);

  if (!word) {
    return (
      <>
        <AppBar title="Word" back />
        <div className="page">
          <Pane className="col gap-10">
            <T size="headline" as="h1">
              Word not found
            </T>
            <T size="bodySm" tone="muted">
              This id is not part of the bundled curriculum.
            </T>
            <Button onClick={() => navigate('/dictionary')}>Open dictionary</Button>
          </Pane>
        </div>
      </>
    );
  }

  const level = levelOfWord(word.id) ?? 'A1';
  const memory = state.memory[word.id];
  const saved = state.bookmarks.includes(word.id);
  // Find the lesson that actually contains the word. Building an id from the
  // word's ordinal produced `l-a1-1` (no zero padding) and silently matched nothing.
  const lesson = getLevel(level)?.lessons.find((entry) => entry.wordIds.includes(word.id)) ?? null;
  const related = lesson ? wordsByIds(lesson.wordIds.filter((id) => id !== word.id)).slice(0, 4) : [];
  const retention = memory ? retrievability(memory) : null;

  return (
    <>
      <AppBar title={word.en} back />
      <div className="page page--stack">
        <div className="wordcard col gap-16">
          <div className="row between gap-8">
            <span
              className="level-badge"
              style={{ ['--level-tone' as string]: `var(--m-color-${toneForLevel(level)})` }}
            >
              {level}
            </span>
            <span className="row gap-2">
              <AudioButton
                text={word.en}
                prefs={state.prefs}
                onUnavailable={() => showToast('Audio is unavailable on this device')}
              />
              <BookmarkButton
                saved={saved}
                onToggle={() => {
                  actions.toggleBookmark(word.id);
                  showToast(saved ? 'Removed from saved' : 'Saved for later');
                }}
              />
            </span>
          </div>

          <h1 className="wordcard__word" lang="en" dir="ltr">
            {word.en}
          </h1>

          <div className="col gap-6">
            <span className="eyebrow">Persian meaning</span>
            <Fa className="wordcard__meaning">{word.fa}</Fa>
          </div>

          {word.example ? (
            <div className="col gap-6">
              <span className="eyebrow">Example</span>
              <ExampleSentence text={word.example} word={word.en} />
              <AudioButton
                text={word.example}
                label="Play the example sentence"
                prefs={state.prefs}
                small
              />
            </div>
          ) : (
            <T size="bodySm" tone="tertiary">
              The bundled dataset has no example sentence for this word.
            </T>
          )}
        </div>

        <div className="mt-16">
          <Pane className="col gap-6">
            <div className="row between">
              <span className="eyebrow">Your learning status</span>
              <MasteryBadge memory={memory} />
            </div>
            {memory?.introducedAt ? (
              <>
                <div className="row between t-body-sm">
                  <span className="muted">Due</span>
                  <span className="tabnum">{dayLabel(memory.due)}</span>
                </div>
                <div className="row between t-body-sm">
                  <span className="muted">FSRS stability</span>
                  <span className="tabnum">{memory.stability.toFixed(1)} days</span>
                </div>
                <div className="row between t-body-sm">
                  <span className="muted">Reviews</span>
                  <span className="tabnum">
                    {memory.reps} · {memory.correct} correct · {memory.lapses} lapses
                  </span>
                </div>
                <div className="row between t-body-sm">
                  <span className="muted">Estimated recall now</span>
                  <span className="tabnum">{retention !== null ? percent(retention) : '—'}</span>
                </div>
              </>
            ) : (
              <T size="bodySm" tone="muted" className="break">
                Not introduced yet. This word appears in {level} Lesson{' '}
                {lesson?.index ?? 1}; nothing is scheduled until a lesson or review records an answer.
              </T>
            )}
          </Pane>
        </div>

        {related.length > 0 ? (
          <div className="mt-24">
            <T size="headline" as="h2">
              More from {lesson?.name}
            </T>
            <div className="col gap-2 mt-8">
              {related.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className="listrow"
                  onClick={() => navigate(`/dictionary/${entry.id}`)}
                >
                  <span className="listrow__body col gap-2">
                    <span className="t-body strong">{entry.en}</span>
                    <Fa className="t-body-sm muted">{entry.fa}</Fa>
                  </span>
                  <Icon name="chevron-right" size="var(--m-icon-md)" />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="col gap-10 mt-20">
          {/* A word that has never been answered has no "difficult" history yet;
              the useful next action is the lesson that introduces it. */}
          {lesson ? (
            <Button
              variant={memory?.introducedAt ? 'secondary' : 'primary'}
              block
              onClick={() => navigate(`/learn/${lesson.level}/${lesson.unitId}/${lesson.id}`)}
            >
              Open {level} · {lesson.name}
            </Button>
          ) : null}
          {memory?.introducedAt ? (
            <Button
              variant={lesson ? 'secondary' : 'primary'}
              block
              onClick={() => navigate('/difficult')}
              icon="alert"
            >
              Practise difficult words
            </Button>
          ) : null}
        </div>

        <T size="caption" tone="tertiary" className="mt-16 break">
          Part of speech, IPA, synonyms and collocations are not in the bundled dataset, so they are
          not shown rather than guessed.
        </T>
        <PageFooter />
        <Toast message={toast} />
      </div>
    </>
  );
}
