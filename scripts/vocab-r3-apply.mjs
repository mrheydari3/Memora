#!/usr/bin/env node
/**
 * R3 apply — turn the target list into the app's pack, on the last numbering.
 *
 * One run does the whole content rebuild:
 *
 *   - reads `docs/vocab/target/target-list.csv` (5,748 rows, dense per level);
 *   - carries the existing raw front, gloss and first example for every kept or
 *     moved card, and the existing assembled second example;
 *   - takes the Persian gloss and two examples for every added card from
 *     `r3-new-content.json` (dic.b-amooz.com, same source as the pack);
 *   - re-keys the spelling layer and the example layer to the new ids;
 *   - writes `data/englishVocab/a1.ts` … `c1.ts`, the seven example slices and
 *     `spelling/patch.ts`;
 *   - proves the whole pack before it writes: dense ids, non-empty glosses, two
 *     examples each, a valid headword span in each sentence, no Persian in an
 *     English sentence, no repeated sentence, and no American spelling in a
 *     British card.
 *
 * It writes app content only. `scripts/enrich-vocab.mjs --write` regenerates the
 * stored spans afterwards, and the resource build reads the result directly.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { ENGLISH_LEVELS as levelsForAudit } from '../data/englishVocab/index.ts';
import { mergeExamples } from '../data/englishVocab/examples/patch.ts';
import { applySpelling } from '../data/englishVocab/spelling/index.ts';
import { SPELLING_PATCHES } from '../data/englishVocab/spelling/patch.ts';
import { BRITISH_FORM, findAmericanForms } from '../data/englishVocab/spelling/rules.ts';
import { analyzeExample } from '../services/engines/grammar.ts';
import { a1Vocab } from '../data/englishVocab/a1.ts';
import { a2Vocab } from '../data/englishVocab/a2.ts';
import { b1Vocab } from '../data/englishVocab/b1.ts';
import { b2Vocab } from '../data/englishVocab/b2.ts';
import { c1Vocab } from '../data/englishVocab/c1.ts';
import { A1_EXAMPLES } from '../data/englishVocab/examples/a1.ts';
import { A2_EXAMPLES } from '../data/englishVocab/examples/a2.ts';
import { B1_EXAMPLES } from '../data/englishVocab/examples/b1.ts';
import { B2_EXAMPLES_1 } from '../data/englishVocab/examples/b2-1.ts';
import { B2_EXAMPLES_2 } from '../data/englishVocab/examples/b2-2.ts';
import { C1_EXAMPLES_1 } from '../data/englishVocab/examples/c1-1.ts';
import { C1_EXAMPLES_2 } from '../data/englishVocab/examples/c1-2.ts';

const ROOT = process.cwd();
const TARGET = join(ROOT, 'docs/vocab/target/target-list.csv');
const NEW_CONTENT = join(ROOT, 'docs/vocab/target/r3-new-content.json');
const MANUAL_DIR = join(ROOT, 'docs/vocab/target/r3-manual');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const PERSIAN = /[\u0600-\u06FF\u200c]/;
const quote = (value) => JSON.stringify(value);

/* ---- CSV ---- */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(cell);
      cell = '';
    } else if (char === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (char !== '\r') cell += char;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const table = parseCsv(readFileSync(TARGET, 'utf8'));
const header = table.shift();
const col = (name) => header.indexOf(name);
const rows = table.map((row) => ({
  id: row[col('id')],
  word: row[col('word')],
  level: row[col('level')],
  status: row[col('status')],
  prevId: row[col('prev_id')],
}));

/* ---- the old pack, raw and assembled ---- */
const RAW = new Map();
const ASSEMBLED = new Map();
const OLD_PATCHES = new Map(
  Object.entries({
    ...A1_EXAMPLES,
    ...A2_EXAMPLES,
    ...B1_EXAMPLES,
    ...B2_EXAMPLES_1,
    ...B2_EXAMPLES_2,
    ...C1_EXAMPLES_1,
    ...C1_EXAMPLES_2,
  })
);
for (const pack of [a1Vocab, a2Vocab, b1Vocab, b2Vocab, c1Vocab]) {
  for (const entry of pack) RAW.set(entry.id, entry);
}
for (const level of levelsForAudit) {
  for (const entry of level.words) ASSEMBLED.set(entry.id, entry);
}

/* ---- the added cards' new content ---- */
const fresh = JSON.parse(readFileSync(NEW_CONTENT, 'utf8'));
const FRESH = new Map(fresh.entries.map((entry) => [entry.word.toLowerCase(), entry]));
const manualGloss = new Map();
const manualExamples = new Map();
const manualReplace = new Map();
if (existsSync(MANUAL_DIR)) {
  for (const file of readdirSync(MANUAL_DIR).filter((name) => name.endsWith('.json')).sort()) {
    const chunk = JSON.parse(readFileSync(join(MANUAL_DIR, file), 'utf8'));
    for (const [word, gloss] of Object.entries(chunk.gloss ?? {})) manualGloss.set(word, gloss);
    for (const [word, sentence] of Object.entries(chunk.replace ?? {})) manualReplace.set(word, sentence);
    for (const [word, sentences] of Object.entries(chunk.examples ?? {})) {
      manualExamples.set(word, [...(manualExamples.get(word) ?? []), ...sentences]);
    }
  }
}

/* ---- base entries ---- */
const base = new Map(LEVELS.map((level) => [level, []]));
const examplePatches = new Map();
const spellingPatches = new Map();
const problems = [];

for (const row of rows) {
  const few = row.word.toLowerCase();
  let front;
  let back;
  let primary;
  let second;

  if (row.status !== 'added') {
    const raw = RAW.get(row.prevId);
    const assembled = ASSEMBLED.get(row.prevId);
    if (!raw || !assembled) {
      problems.push(`${row.id} ${row.word}: previous card ${row.prevId} not found`);
      continue;
    }
    front = raw.front;
    back = raw.back;
    primary = raw.example;
    second = assembled.examples?.[0];
    // A carried card can still need a correction (a duplicate sentence, or one
    // shared with a card the target list adds). The manual layer wins here too.
    const carriedReplace = manualReplace.get(row.word);
    if (carriedReplace) {
      primary = carriedReplace;
      second = manualExamples.get(row.word)?.[0] ?? second;
    }
    if (!second) problems.push(`${row.id} ${row.word}: the old card has no second example`);
    if (SPELLING_PATCHES[row.prevId]) spellingPatches.set(row.id, SPELLING_PATCHES[row.prevId]);
    const patch = { add: [second].filter(Boolean) };
    if (assembled.example && assembled.example !== raw.example) patch.replace = assembled.example;
    examplePatches.set(row.id, patch);
    base.get(row.level).push({ id: row.id, front, back, ...(primary ? { example: primary } : {}) });
    continue;
  }

  const source = FRESH.get(few);
  if (!source) {
    problems.push(`${row.id} ${row.word}: no fetched content`);
    continue;
  }
  front = row.word;
  back = manualGloss.get(row.word) ?? source.gloss;
  const replaced = manualReplace.get(row.word);
  // A hand-written sentence may repeat the source sentence; the set removes it
  // so the pair is always the primary plus one genuinely different sentence.
  const examples = [
    ...new Set([...(replaced ? [replaced] : source.examples), ...(manualExamples.get(row.word) ?? [])]),
  ].slice(0, 2);
  primary = examples[0];
  second = examples[1];
  base.get(row.level).push({ id: row.id, front, back, ...(primary ? { example: primary } : {}) });
  examplePatches.set(row.id, { add: [second].filter(Boolean) });
}

/* ---- the assembly, exactly as the app does it ---- */
function assemble(level) {
  const patches = Object.fromEntries(
    base.get(level).map((entry) => [entry.id, examplePatches.get(entry.id)])
  );
  return mergeExamples(base.get(level), patches).map((entry) =>
    applySpelling(entry, level.toLowerCase(), Object.fromEntries(spellingPatches))
  );
}

const all = [];
for (const level of LEVELS) {
  const assembled = assemble(level);
  all.push(...assembled);

  const numbers = assembled.map((entry) => Number(entry.id.slice(-4)));
  numbers.forEach((number, index) => {
    if (number !== index + 1) problems.push(`${level}: id ${assembled[index].id} is not number ${index + 1}`);
  });
  for (const entry of assembled) {
    if (!entry.front || !entry.back) problems.push(`${entry.id}: empty front or gloss`);
    const sentences = [entry.example, ...(entry.examples ?? [])].filter(Boolean);
    if (sentences.length !== 2) problems.push(`${entry.id} ${entry.front}: ${sentences.length} examples`);
    for (const sentence of sentences) {
      if (PERSIAN.test(sentence)) problems.push(`${entry.id} ${entry.front}: Persian in an example`);
      if (!analyzeExample(sentence, entry.front)) {
        problems.push(`${entry.id} ${entry.front}: no headword in "${sentence}"`);
      }
      if (findAmericanForms(sentence).length > 0) {
        problems.push(`${entry.id} ${entry.front}: American spelling in "${sentence}"`);
      }
    }
    if (findAmericanForms(entry.front).length > 0) {
      problems.push(`${entry.id} ${entry.front}: American spelling in the front`);
    }
  }
}

const seenWords = new Set();
const seenSentences = new Map();
for (const entry of all) {
  const word = entry.front.toLowerCase();
  if (seenWords.has(word)) problems.push(`${entry.id}: repeated word ${entry.front}`);
  seenWords.add(word);
  for (const sentence of [entry.example, ...(entry.examples ?? [])].filter(Boolean)) {
    const key = sentence.toLowerCase().replace(/\s+/g, ' ').trim();
    if (seenSentences.has(key)) {
      problems.push(`${entry.id} ${entry.front}: repeats ${seenSentences.get(key)} — "${sentence}"`);
    } else seenSentences.set(key, `${entry.id} ${entry.front}`);
  }
}

const summary = LEVELS.map((level) => {
  const count = base.get(level).length;
  return `${level} ${count}`;
}).join(' · ');
console.log(`target ${rows.length} · ${summary}`);
if (problems.length > 0) {
  console.error(`\n${problems.length} problem(s):`);
  for (const problem of problems.slice(0, 60)) console.error(`  ${problem}`);
  if (problems.length > 60) console.error(`  … ${problems.length - 60} more`);
  process.exit(1);
}

/* ---- write the level files ---- */
const FILE = { A1: 'a1', A2: 'a2', B1: 'b1', B2: 'b2', C1: 'c1' };
for (const level of LEVELS) {
  const code = FILE[level];
  const lines = base.get(level).map((entry) => {
    const fields = [`id: ${quote(entry.id)}`, `front: ${quote(entry.front)}`, `back: ${quote(entry.back)}`];
    if (entry.example) fields.push(`example: ${quote(entry.example)}`);
    return `  { ${fields.join(', ')} },`;
  });
  const body = [
    '// Auto-generated by scripts/vocab-r3-apply.mjs — do not edit by hand.',
    `// English ${level}: the target list applied in R3, dense ids from 1.`,
    '// Fronts are the source spelling; the spelling layer applies the British form.',
    'type VocabEntry = { id: string; front: string; back: string; example?: string };',
    '',
    `export const ${code}Vocab: VocabEntry[] = [`,
    ...lines,
    '];',
    '',
  ].join('\n');
  writeFileSync(join(ROOT, `data/englishVocab/${code}.ts`), body);
}

/* ---- write the example slices ---- */
const slices = [
  { file: 'a1', level: 'A1', name: 'A1_EXAMPLES', from: 0, to: Infinity },
  { file: 'a2', level: 'A2', name: 'A2_EXAMPLES', from: 0, to: Infinity },
  { file: 'b1', level: 'B1', name: 'B1_EXAMPLES', from: 0, to: Infinity },
  { file: 'b2-1', level: 'B2', name: 'B2_EXAMPLES_1', from: 0, to: 0.5 },
  { file: 'b2-2', level: 'B2', name: 'B2_EXAMPLES_2', from: 0.5, to: Infinity },
  { file: 'c1-1', level: 'C1', name: 'C1_EXAMPLES_1', from: 0, to: 0.5 },
  { file: 'c1-2', level: 'C1', name: 'C1_EXAMPLES_2', from: 0.5, to: Infinity },
];
for (const slice of slices) {
  const entries = base.get(slice.level);
  const start = Math.floor(entries.length * slice.from);
  const end = slice.to === Infinity ? entries.length : Math.floor(entries.length * slice.to);
  const lines = entries.slice(start, end).map((entry) => {
    const patch = examplePatches.get(entry.id);
    const body = [
      ...(patch.replace ? [`replace: ${quote(patch.replace)}`] : []),
      ...(patch.add?.length ? [`add: [${patch.add.map(quote).join(', ')}]`] : []),
    ].join(', ');
    return `  ${quote(entry.id)}: { ${body} },`;
  });
  const text = [
    '/**',
    ` * ${slice.name} — the reviewed second example for this slice, keyed by the R3 id.`,
    ' *',
    ' * Generated from the old example layer by scripts/vocab-r3-apply.mjs. R4',
    ' * rewrites the Persian layer; an entry here is provisional until then.',
    ' */',
    "import type { ExamplePatch } from './patch';",
    '',
    `export const ${slice.name}: Record<string, ExamplePatch> = {`,
    ...lines,
    '};',
    '',
  ].join('\n');
  writeFileSync(join(ROOT, `data/englishVocab/examples/${slice.file}.ts`), text);
}

/* ---- write the spelling layer, re-keyed ---- */
const patchLines = [...spellingPatches.entries()].map(([id, patch]) => {
  const fields = [
    ...(patch.headword ? [`headword: ${quote(patch.headword)}`] : []),
    ...(patch.variants?.length ? [`variants: [${patch.variants.map(quote).join(', ')}]`] : []),
    ...(patch.examples?.length ? [`examples: [${patch.examples.map(quote).join(', ')}]`] : []),
  ];
  return `  ${quote(id)}: { ${fields.join(', ')} },`;
});
const spellingText = [
  '/**',
  ' * The European spelling layer, re-keyed in R3.',
  ' *',
  ' * Every patch here was keyed by its old id before the one renumber; the R3',
  ' * apply mapped it to the card’s new id. A patch still does three things and no',
  ' * more: British headword, recorded American variant, corrected sentences.',
  ' */',
  "import type { SpellingPatch } from './rules';",
  '',
  'export const SPELLING_PATCHES: Record<string, SpellingPatch> = {',
  ...patchLines,
  '};',
  '',
].join('\n');
writeFileSync(join(ROOT, 'data/englishVocab/spelling/patch.ts'), spellingText);

console.log(`wrote 5 level files, 7 example slices and the spelling layer (${spellingPatches.size} patches)`);
