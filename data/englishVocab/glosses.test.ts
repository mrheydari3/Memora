/**
 * The R4 Persian gloss layer's contract.
 *
 * The 1,119 provisional cards are the only cards this layer may touch, and it
 * must name every one of them. The check reads the same list the work was done
 * from, so a card that loses its entry fails here instead of shipping with the
 * old, shared gloss.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { ENGLISH_LEVELS } from './index';
import { a1Vocab } from './a1';
import { a2Vocab } from './a2';
import { b1Vocab } from './b1';
import { b2Vocab } from './b2';
import { c1Vocab } from './c1';
import { GLOSS_PATCHES } from './glosses/index';

type Entry = {
  id: string;
  level: string;
  front: string;
  back: string;
  example?: string;
  examples?: string[];
};

const ALL: Entry[] = ENGLISH_LEVELS.flatMap((level) => level.words as Entry[]);
const BY_ID = new Map(ALL.map((entry) => [entry.id, entry]));

const RAW = new Map<string, string>(
  [...a1Vocab, ...a2Vocab, ...b1Vocab, ...b2Vocab, ...c1Vocab].map((entry) => [
    entry.id,
    entry.back,
  ])
);

const PROVISIONAL = readFileSync(
  new URL('../../docs/vocab/target/r3-provisional.csv', import.meta.url),
  'utf8'
)
  .trim()
  .split('\n')
  .slice(1)
  .map((line) => line.split(',')[0].trim())
  .filter((id) => id.length > 0);

const PATCHED = Object.keys(GLOSS_PATCHES);
const PERSIAN = /[\u0600-\u06FF]/;

test('the layer names every provisional card, and only those cards', () => {
  assert.equal(PROVISIONAL.length, 1119);
  const listed = new Set(PROVISIONAL);
  const missing = PROVISIONAL.filter((id) => !(id in GLOSS_PATCHES));
  const extra = PATCHED.filter((id) => !listed.has(id));
  const unknown = PATCHED.filter((id) => !BY_ID.has(id));
  assert.deepEqual(missing, [], 'provisional ids with no gloss entry');
  assert.deepEqual(extra, [], 'gloss entries outside the provisional list');
  assert.deepEqual(unknown, [], 'gloss entries with no card');
});

test('every provisional card shows its rewritten gloss', () => {
  const wrong: string[] = [];
  for (const id of PROVISIONAL) {
    const entry = BY_ID.get(id);
    if (!entry) {
      wrong.push(`${id}: no card`);
      continue;
    }
    if (entry.back !== GLOSS_PATCHES[id]) wrong.push(`${id}: ${entry.back}`);
  }
  assert.deepEqual(wrong, []);
});

test('no other card moved, not one gloss', () => {
  const listed = new Set(PROVISIONAL);
  const moved: string[] = [];
  for (const entry of ALL) {
    if (listed.has(entry.id)) continue;
    if (RAW.get(entry.id) !== entry.back) moved.push(entry.id);
  }
  assert.deepEqual(moved, []);
});

test('a gloss is one clear Persian meaning, without labels or brackets', () => {
  const bad: string[] = [];
  for (const id of PATCHED) {
    const gloss = GLOSS_PATCHES[id];
    if (typeof gloss !== 'string' || gloss.trim() !== gloss || gloss.length === 0) {
      bad.push(`${id}: empty or padded`);
      continue;
    }
    if (/[A-Za-z0-9]/.test(gloss)) bad.push(`${id}: latin text — ${gloss}`);
    if (!PERSIAN.test(gloss)) bad.push(`${id}: no Persian — ${gloss}`);
    if (/[؛;]/.test(gloss)) bad.push(`${id}: more than one sense — ${gloss}`);
    if (/[[\]()]/.test(gloss)) bad.push(`${id}: bracket — ${gloss}`);
    if (/\s{2}/.test(gloss)) bad.push(`${id}: double space — ${gloss}`);
    if (/^(اسم|فعل|صفت|قید|حرف|ضمیر)\s/.test(gloss)) bad.push(`${id}: label — ${gloss}`);
  }
  assert.deepEqual(bad, []);
});

test('no Persian runs inside an English sentence', () => {
  const bad: string[] = [];
  for (const entry of ALL) {
    for (const sentence of [entry.example, ...(entry.examples ?? [])]) {
      if (typeof sentence === 'string' && PERSIAN.test(sentence)) bad.push(entry.id);
    }
  }
  assert.deepEqual(bad, []);
});
