/**
 * The offline span generator for the vocabulary card.
 *
 * Run by hand and commit the result — never at runtime, never with an AI call:
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/enrich-vocab.mjs          # report
 *   node --import ./scripts/ts-resolve.mjs scripts/enrich-vocab.mjs --write  # rewrite metadata
 *
 * It reads the merged entries (base data + `data/englishVocab/examples/*`), runs
 * the grammar engine over every sentence, and writes the character range of the
 * headword's mention into `data/englishVocab/grammar.ts`. The card then reads a
 * stored range per example instead of searching the sentence, so it can never
 * highlight letters that merely look like the word.
 *
 * The file it writes is packed: one string per level, one `role start,end` pair
 * per example, cards separated by `|`. `data/englishVocab/grammarPack.ts` owns
 * the format and the decoder, and the ids are implicit in the card order — the
 * generator checks that order against the ids on every run, and the freeze test
 * pins the whole id space.
 */
import { writeFileSync } from 'node:fs';

import { analyzeExample, GRAMMAR_ROLES } from '../services/engines/grammar.ts';
import { ENGLISH_LEVELS } from '../data/englishVocab/index.ts';
import { encodeLevel } from '../data/englishVocab/grammarPack.ts';

const PERSIAN = /[\u0600-\u06FF\u200c]/;
const write = process.argv.includes('--write');
const levelArg = process.argv.find((arg) => arg.startsWith('--level='))?.split('=')[1];

const levels = ENGLISH_LEVELS.filter((level) => !levelArg || level.code === levelArg);

const totals = {
  entries: 0,
  sentences: 0,
  twoExamples: 0,
  oneExample: 0,
  noExample: 0,
  withSpan: 0,
  withoutSpan: 0,
  persianInExample: 0,
  duplicateExample: 0,
  tooShort: 0,
};
const seen = new Set();
const problems = [];
const rows = [];
const packedLevels = [];
const badIds = [];

for (const level of levels) {
  const levelRows = [];
  level.words.forEach((entry, index) => {
    totals.entries += 1;
    // The packed level is read back by position, so the order is part of the
    // contract: dense ids from 1, in the level's own array order.
    const expected = `en-${level.code}-${String(index + 1).padStart(4, '0')}`;
    if (entry.id !== expected) badIds.push(`${level.code} position ${index + 1}: ${entry.id}, expected ${expected}`);

    const sentences = [entry.example, ...(entry.examples ?? [])].filter(
      (text) => typeof text === 'string' && text.trim().length > 0
    );
    totals.sentences += sentences.length;
    if (sentences.length >= 2) totals.twoExamples += 1;
    else if (sentences.length === 1) {
      totals.oneExample += 1;
      problems.push(`${level.code} ${entry.id} ${entry.front} — only one example`);
    } else {
      totals.noExample += 1;
      problems.push(`${level.code} ${entry.id} ${entry.front} — no example`);
    }

    const spans = [];
    for (const text of sentences) {
      if (PERSIAN.test(text)) {
        totals.persianInExample += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — Persian inside the example`);
      }
      if (text.split(/\s+/).filter(Boolean).length < 3) {
        totals.tooShort += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — too short: "${text}"`);
      }
      const key = text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (seen.has(key)) {
        totals.duplicateExample += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — duplicate example`);
      }
      seen.add(key);

      const analysis = analyzeExample(text, entry.front);
      if (!analysis) {
        totals.withoutSpan += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — never mentions the headword: "${text}"`);
        continue;
      }
      if (!GRAMMAR_ROLES.includes(analysis.role)) {
        problems.push(`${level.code} ${entry.id} ${entry.front} — unmapped role ${analysis.role}`);
      }
      totals.withSpan += 1;
      spans.push({ pos: analysis.role, start: analysis.start, end: analysis.end });
    }
    rows.push([entry.id, spans]);
    const single = spans[0];
    levelRows.push({
      pos: single?.pos ?? 'other',
      start: single?.start ?? 0,
      end: single?.end ?? 0,
      spans,
    });
  });
  packedLevels.push({ code: level.code, packed: encodeLevel(levelRows) });
}

console.log('Vocabulary span audit');
console.log('---------------------');
console.log(`entries                ${totals.entries}`);
console.log(`sentences              ${totals.sentences}`);
console.log(`with two examples      ${totals.twoExamples}`);
console.log(`with one example       ${totals.oneExample}`);
console.log(`without an example     ${totals.noExample}`);
console.log(`validated spans        ${totals.withSpan}`);
console.log(`sentences with no span ${totals.withoutSpan}`);
console.log(`Persian in an example  ${totals.persianInExample}`);
console.log(`duplicate examples     ${totals.duplicateExample}`);
console.log(`examples under 3 words ${totals.tooShort}`);
console.log(`\n${problems.length} row(s) need attention`);
for (const problem of problems.slice(0, 40)) console.log(`  ${problem}`);
if (problems.length > 40) console.log(`  … ${problems.length - 40} more`);
if (badIds.length > 0) {
  console.error(`\n${badIds.length} id(s) are not dense in the level order:`);
  for (const line of badIds.slice(0, 40)) console.error(`  ${line}`);
}

if (write) {
  if (badIds.length > 0) {
    console.error('\nrefusing to write: the packed levels are addressed by position');
    process.exit(1);
  }
  const body = packedLevels.map((level) => `  // ${level.code.toUpperCase()}\n  '${level.packed}',`).join('\n');
  const header = `// Generated by scripts/enrich-vocab.mjs — do not edit by hand.
//
// The stored, validated form of every vocabulary entry's grammar metadata: for
// each of the entry's example sentences, the role the headword plays there and
// the exact character range that mentions it. \`spans[i]\` belongs to example
// \`i\` (the bundled sentence first, then the layer's added one); a test
// re-derives every range from the sentence and fails on drift.
//
// The form is packed, level by level: one string per CEFR level, cards in
// curriculum order, \`|\` between cards, and one \`<role><start>,<end>\` token per
// example. \`data/englishVocab/grammarPack.ts\` owns the format and the decoder;
// the id of a card is its position in its level, which is why the generator
// refuses to write an order the ids do not follow.
//
// \`pos\`/\`start\`/\`end\` mirror \`spans[0]\` so the card's badge can read one role
// without indexing. There is one colour path: the role here is looked up in
// \`grammarColors\`, and no renderer ever guesses a span with a substring search.

import { decodeGrammar } from './grammarPack';
import type { StoredGrammar } from './grammarPack';

export type { StoredGrammar, StoredSpan } from './grammarPack';

const LEVEL_LABELS = ['a1', 'a2', 'b1', 'b2', 'c1'] as const;

const PACKED: readonly string[] = [
${body}
];

const index: Record<string, StoredGrammar> = {};
PACKED.forEach((level, levelIndex) => {
  const label = LEVEL_LABELS[levelIndex];
  level.split('|').forEach((packed, cardIndex) => {
    index[\`en-\${label}-\${String(cardIndex + 1).padStart(4, '0')}\`] = decodeGrammar(packed);
  });
});

export const ENGLISH_GRAMMAR: Record<string, StoredGrammar> = index;
`;
  writeFileSync('data/englishVocab/grammar.ts', header);
  console.log('\nwrote data/englishVocab/grammar.ts');
}
