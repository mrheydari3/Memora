#!/usr/bin/env node
/**
 * Builds the prototype fixture from the production curriculum source.
 *
 * The prototype must not invent vocabulary, Persian glosses or examples, so the
 * fixture is extracted verbatim from `data/englishVocab/*.ts` — the same files
 * the production app bundles. Only a deterministic slice is copied so the
 * prototype stays small enough to load instantly:
 *
 *   144 words per level x 5 levels = 720 words
 *   12 words per lesson -> 12 lessons per level -> 3 units of 4 lessons
 *
 * The real totals are recorded alongside the slice so screens can say exactly
 * how much of the full curriculum the prototype carries.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SOURCE_DIR = join(ROOT, '..', '..', 'data', 'englishVocab');
const OUT_FILE = join(ROOT, 'src', 'data', 'vocabulary.json');

const LEVELS = [
  { code: 'A1', file: 'a1.ts', exportName: 'a1Vocab' },
  { code: 'A2', file: 'a2.ts', exportName: 'a2Vocab' },
  { code: 'B1', file: 'b1.ts', exportName: 'b1Vocab' },
  { code: 'B2', file: 'b2.ts', exportName: 'b2Vocab' },
  { code: 'C1', file: 'c1.ts', exportName: 'c1Vocab' },
];

const PER_LEVEL = 144;

/** One entry per line in the generated sources; strings are JSON-escaped. */
const ENTRY =
  /^\s*\{\s*id:\s*"([^"]+)",\s*front:\s*("(?:[^"\\]|\\.)*"),\s*back:\s*("(?:[^"\\]|\\.)*")(?:,\s*example:\s*("(?:[^"\\]|\\.)*"))?\s*\},?\s*$/gm;

function parseEntries(text) {
  const entries = [];
  ENTRY.lastIndex = 0;
  let match;
  while ((match = ENTRY.exec(text)) !== null) {
    entries.push({
      id: match[1],
      en: JSON.parse(match[2]),
      fa: JSON.parse(match[3]),
      ...(match[4] ? { example: JSON.parse(match[4]) } : {}),
    });
  }
  return entries;
}

const levels = [];
for (const level of LEVELS) {
  const text = readFileSync(join(SOURCE_DIR, level.file), 'utf8');
  const all = parseEntries(text);
  if (all.length === 0) {
    throw new Error(`No entries parsed from ${level.file} — the source format changed.`);
  }
  levels.push({
    code: level.code,
    source: `data/englishVocab/${level.file}`,
    totalAvailable: all.length,
    fixtureCount: Math.min(PER_LEVEL, all.length),
    words: all.slice(0, PER_LEVEL),
  });
}

const totalAvailable = levels.reduce((sum, level) => sum + level.totalAvailable, 0);
const fixtureTotal = levels.reduce((sum, level) => sum + level.words.length, 0);

const payload = {
  generatedBy: 'prototype/memora-v4/scripts/extract-vocabulary.mjs',
  generatedAt: new Date().toISOString().slice(0, 10),
  source: 'data/englishVocab/*.ts (bundled b-amooz CEFR wordlists)',
  note:
    'Verbatim subset of the bundled curriculum. English headword, Persian gloss and the first ' +
    'bundled example sentence only — the source dataset carries no part of speech, IPA, topic ' +
    'tags, synonyms or Persian example translations, so none are invented here.',
  totalAvailable,
  fixtureTotal,
  levels,
};

mkdirSync(dirname(OUT_FILE), { recursive: true });
writeFileSync(OUT_FILE, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');

console.log(`Wrote ${OUT_FILE}`);
console.log(`Full curriculum: ${totalAvailable} words across ${levels.length} levels`);
for (const level of levels) {
  console.log(`  ${level.code}: ${level.words.length} fixture / ${level.totalAvailable} available`);
}
console.log(`Prototype fixture total: ${fixtureTotal} words`);
