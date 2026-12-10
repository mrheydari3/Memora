/**
 * The vocabulary pack's own contract.
 *
 * The card shows two examples per entry and highlights the headword in each one
 * in the colour of the role it plays *there*. That promise is only worth
 * something if it holds for all 5,746 entries rather than for the handful a
 * screen test happens to open, so this file checks the whole pack:
 *
 *   - every entry carries exactly two distinct English sentences, written for
 *     its CEFR level;
 *   - every sentence contains a valid form of the entry's own headword — not a
 *     word that merely shares its letters;
 *   - every stored span still points at that mention once re-derived, and its
 *     role is one the palette knows;
 *   - no sentence repeats itself or another entry's, anywhere in the pack;
 *   - no English sentence carries Persian text.
 *
 * It replaces the audit that used to pin the gap (5,384 one-example entries, 696
 * none) with the state the content is supposed to reach.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ENGLISH_GRAMMAR } from './grammar';
import { ENGLISH_LEVELS, ENGLISH_CARD_COUNT } from './index';
import { analyzeExample, GRAMMAR_ROLES } from '../../services/engines/grammar';

const PERSIAN = /[\u0600-\u06FF\u200c]/;

type Entry = {
  id: string;
  level: string;
  front: string;
  back: string;
  example?: string;
  examples?: string[];
  variants?: string[];
};

const ALL: { level: string; entry: Entry }[] = ENGLISH_LEVELS.flatMap((level) =>
  (level.words as Entry[]).map((entry) => ({ level: level.code, entry }))
);

const sentencesOf = (entry: Entry): string[] =>
  [entry.example, ...(entry.examples ?? [])].filter(
    (text): text is string => typeof text === 'string' && text.trim().length > 0
  );

const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

const LEVEL_CODES = ['a1', 'a2', 'b1', 'b2', 'c1'] as const;

test('the pack is still 5,746 cards under stable ids', () => {
  assert.equal(ALL.length, ENGLISH_CARD_COUNT);
  assert.equal(ALL.length, 5746);
  const seen = new Set<string>();
  for (const { level, entry } of ALL) {
    assert.ok(!seen.has(entry.id), `${entry.id} appears twice`);
    seen.add(entry.id);
    assert.match(entry.id, /^en-(a1|a2|b1|b2|c1)-\d{4}$/);
    assert.ok(entry.front.length > 0, `${entry.id} has a front`);
    assert.ok(entry.back.length > 0, `${entry.id} has a back`);
    assert.equal(LEVEL_CODES.includes(entry.level as (typeof LEVEL_CODES)[number]), true, `${entry.id} has a level`);
    assert.equal(entry.level, level, `${entry.id} is filed under its own level`);
  }
});

/**
 * The frozen id space.
 *
 * An id is `en-<level label>-<4 digits>` and it stays with its word for ever:
 * never renumbered, never reused, never moved. The label records the level the
 * card was minted at, not the level it has today — a corrected card keeps its id
 * and changes `level`. What must never drift is the numbering itself: for each
 * label the digits run 1..N with no gap and no repeat, so an id can always be
 * resolved to exactly one card and a saved record can never collide.
 */
test('the frozen id space has no gaps and no duplicates', () => {
  const byLabel = new Map<string, number[]>();
  for (const { entry } of ALL) {
    const [, label, digits] = entry.id.match(/^en-(a1|a2|b1|b2|c1)-(\d{4})$/) ?? [];
    assert.ok(label && digits, `${entry.id} is not an id`);
    byLabel.set(label, [...(byLabel.get(label) ?? []), Number(digits)]);
  }
  assert.deepEqual([...byLabel.keys()], [...LEVEL_CODES], 'every level label is present');
  for (const [label, numbers] of byLabel) {
    const sorted = [...numbers].sort((a, b) => a - b);
    assert.equal(new Set(sorted).size, sorted.length, `${label} reuses a number`);
    assert.deepEqual(
      sorted,
      Array.from({ length: sorted.length }, (_, index) => index + 1),
      `${label} is not dense from 1 to ${sorted.length}`
    );
  }
  assert.deepEqual(
    [...byLabel.entries()].map(([label, numbers]) => [label, numbers.length]),
    [['a1', 929], ['a2', 884], ['b1', 856], ['b2', 1536], ['c1', 1541]],
    'the per-label totals are the frozen ones'
  );
});

test('every entry carries exactly two example sentences', () => {
  const wrong = ALL.filter(({ entry }) => sentencesOf(entry).length !== 2).map(({ level, entry }) => {
    const count = sentencesOf(entry).length;
    return `${level} ${entry.id} ${entry.front}: ${count}`;
  });
  assert.deepEqual(wrong, []);
});

test('every example contains a valid form of its own headword', () => {
  const missing: string[] = [];
  for (const { level, entry } of ALL) {
    for (const text of sentencesOf(entry)) {
      if (!analyzeExample(text, entry.front)) {
        missing.push(`${level} ${entry.id} ${entry.front}: "${text}"`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

/**
 * A sentence opens on a capital (or an opening quote before one) and closes on
 * a full stop, question or exclamation. `a crowded room` is a dictionary gloss,
 * not something a learner can say, and the word count alone cannot tell them
 * apart — "An exhausted builder" is three words and still not a sentence.
 */
const SHAPE = /^[A-Z\u201c\u2018"']/;
const END = /[.!?][\u201d\u2019"']?$/;

test('every example is a real sentence, not a dictionary fragment', () => {
  const bad = ALL.flatMap(({ level, entry }) =>
    sentencesOf(entry)
      .filter((text) => {
        const trimmed = text.trim();
        return words(trimmed) < 3 || !SHAPE.test(trimmed) || !END.test(trimmed);
      })
      .map((text) => `${level} ${entry.id} ${entry.front}: "${text}"`)
  );
  assert.deepEqual(bad, []);
});

test('no English example contains Persian text', () => {
  const bad = ALL.flatMap(({ level, entry }) =>
    sentencesOf(entry)
      .filter((text) => PERSIAN.test(text))
      .map((text) => `${level} ${entry.id}: "${text}"`)
  );
  assert.deepEqual(bad, []);
});

test('no sentence is duplicated, on its own card or anywhere in the pack', () => {
  const seen = new Map<string, string>();
  const duplicates: string[] = [];
  for (const { level, entry } of ALL) {
    for (const text of sentencesOf(entry)) {
      const key = text.toLowerCase().replace(/\s+/g, ' ').trim();
      const owner = seen.get(key);
      if (owner) duplicates.push(`${level} ${entry.id} repeats ${owner}: "${text}"`);
      else seen.set(key, `${level} ${entry.id}`);
    }
  }
  assert.deepEqual(duplicates, []);
});

test('every sentence has a stored span that re-derives exactly', () => {
  const broken: string[] = [];
  for (const { level, entry } of ALL) {
    const sentences = sentencesOf(entry);
    const stored = ENGLISH_GRAMMAR[entry.id];
    if (!stored) {
      broken.push(`${level} ${entry.id}: no stored metadata`);
      continue;
    }
    if (stored.spans.length !== sentences.length) {
      broken.push(`${level} ${entry.id}: ${stored.spans.length} spans for ${sentences.length} sentences`);
      continue;
    }
    sentences.forEach((text, index) => {
      const span = stored.spans[index];
      if (!span || !GRAMMAR_ROLES.includes(span.pos)) {
        broken.push(`${level} ${entry.id} example ${index + 1}: ${span?.pos ?? 'no role'} is not a grammar role`);
        return;
      }
      if (span.start < 0 || span.end > text.length || span.end <= span.start) {
        broken.push(`${level} ${entry.id} example ${index + 1}: range outside the sentence`);
        return;
      }
      const slice = text.slice(span.start, span.end);
      if (!/[\p{L}]/u.test(slice)) {
        broken.push(`${level} ${entry.id} example ${index + 1}: range is not a word`);
        return;
      }
      if (/\s$/.test(slice) || /^\s/.test(slice)) {
        broken.push(`${level} ${entry.id} example ${index + 1}: range carries whitespace`);
        return;
      }
      const derived = analyzeExample(text, entry.front);
      if (!derived) {
        broken.push(`${level} ${entry.id} example ${index + 1}: the sentence never mentions "${entry.front}"`);
        return;
      }
      if (derived.start !== span.start || derived.end !== span.end) {
        broken.push(
          `${level} ${entry.id} example ${index + 1}: stored ${span.start}-${span.end}, derived ${derived.start}-${derived.end}`
        );
      }
      if (derived.role !== span.pos) {
        broken.push(`${level} ${entry.id} example ${index + 1}: stored role ${span.pos}, derived ${derived.role}`);
      }
    });
    // The row holds one span per sentence and nothing else, so there is no
    // second copy of `spans[0]` that could disagree with it.
    if (Object.keys(stored).join(',') !== 'spans') {
      broken.push(`${level} ${entry.id}: the row carries more than its spans`);
    }
  }
  assert.deepEqual(broken, []);
});

test('the stored metadata covers the whole pack, not a sample', () => {
  const keys = Object.keys(ENGLISH_GRAMMAR);
  assert.equal(keys.length, ALL.length);
  for (const { entry } of ALL) assert.ok(entry.id in ENGLISH_GRAMMAR, `${entry.id} has metadata`);
});
