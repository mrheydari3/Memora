import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ENGLISH_GRAMMAR } from './grammar';
import { a1Vocab } from './a1';
import { a2Vocab } from './a2';
import { b1Vocab } from './b1';
import { b2Vocab } from './b2';
import { c1Vocab } from './c1';
import { analyzeExample, GRAMMAR_ROLES } from '../../services/engines/grammar';

/**
 * The vocabulary pack's own contract.
 *
 * The card shows an example only if the sentence really contains the headword,
 * and it highlights only the range a validator wrote. These checks are what make
 * that true for all 6,080 entries rather than for the handful a screen test
 * happens to open: every stored span must still point at a real mention, every
 * stored role must be a role the palette knows, and no English example may
 * carry Persian text.
 */

const LEVELS = [
  ['a1', a1Vocab],
  ['a2', a2Vocab],
  ['b1', b1Vocab],
  ['b2', b2Vocab],
  ['c1', c1Vocab],
] as const;

type Entry = { id: string; front: string; back: string; example?: string; examples?: string[] };
const ALL: { level: string; entry: Entry }[] = LEVELS.flatMap(([level, words]) =>
  (words as Entry[]).map((entry) => ({ level, entry }))
);

const PERSIAN = /[\u0600-\u06FF\u200c]/;

test('every card id is unique and names its level', () => {
  const seen = new Set<string>();
  for (const { level, entry } of ALL) {
    assert.ok(!seen.has(entry.id), `${entry.id} appears twice`);
    seen.add(entry.id);
    assert.equal(entry.id.startsWith(`en-${level}-`), true, `${entry.id} names ${level}`);
    assert.match(entry.id, /^en-(a1|a2|b1|b2|c1)-\d{4}$/);
  }
  assert.equal(ALL.length, 6080);
});

test('no English example contains Persian text', () => {
  const bad = ALL.filter(({ entry }) =>
    [entry.example, ...(entry.examples ?? [])].some((text) => text && PERSIAN.test(text))
  );
  assert.deepEqual(
    bad.map(({ entry }) => entry.id),
    []
  );
});

test('every entry that has an example has stored grammar metadata', () => {
  const missing = ALL.filter(({ entry }) => entry.example && !(entry.id in ENGLISH_GRAMMAR));
  assert.deepEqual(
    missing.map(({ entry }) => entry.id),
    []
  );
});

test('every stored span points at the headword, re-derived from the example', () => {
  const broken: string[] = [];
  for (const { entry } of ALL) {
    const stored = ENGLISH_GRAMMAR[entry.id];
    if (!stored) continue;
    const text = entry.example ?? '';
    assert.ok(text, `${entry.id} stores a span but has no example`);
    if (stored.start < 0 || stored.end > text.length || stored.end <= stored.start) {
      broken.push(`${entry.id}: range outside the sentence`);
      continue;
    }
    const slice = text.slice(stored.start, stored.end);
    if (!/[\p{L}]/u.test(slice)) broken.push(`${entry.id}: range is not a word`);
    const derived = analyzeExample(text, entry.front);
    if (!derived) {
      broken.push(`${entry.id}: the example never mentions "${entry.front}"`);
      continue;
    }
    if (derived.start !== stored.start || derived.end !== stored.end) {
      broken.push(`${entry.id}: stored ${stored.start}-${stored.end}, derived ${derived.start}-${derived.end}`);
    }
    if (derived.role !== stored.pos) {
      broken.push(`${entry.id}: stored role ${stored.pos}, derived ${derived.role}`);
    }
    if (!GRAMMAR_ROLES.includes(stored.pos)) {
      broken.push(`${entry.id}: ${stored.pos} is not a grammar role`);
    }
  }
  assert.deepEqual(broken, []);
});

test('the stored metadata covers the whole pack, not a sample', () => {
  const keys = Object.keys(ENGLISH_GRAMMAR);
  assert.equal(keys.length, ALL.length);
  const highlighted = Object.values(ENGLISH_GRAMMAR).filter(Boolean).length;
  assert.equal(highlighted, 5250);
});

test('the pack reports its example coverage honestly', () => {
  const withExample = ALL.filter(({ entry }) => Boolean(entry.example?.trim())).length;
  const withoutExample = ALL.filter(({ entry }) => !entry.example?.trim()).length;
  const twoOrMore = ALL.filter(({ entry }) => {
    const texts = [entry.example, ...(entry.examples ?? [])].filter(Boolean);
    return new Set(texts.map((text) => text!.toLowerCase())).size >= 2;
  }).length;
  assert.equal(withExample + withoutExample, ALL.length);
  // The bundled pack ships one English example per entry; the card shows a
  // second only when an entry actually carries one, so this number is reported
  // rather than assumed. See the engineering report for the enrichment backlog.
  assert.equal(twoOrMore, 0);
  assert.equal(withExample, 5384);
  assert.equal(withoutExample, 696);
});
