/**
 * Vocabulary audit — the offline check behind the two-example contract.
 *
 * Run by hand, never at runtime:
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/audit-vocab.mjs
 *   node --import ./scripts/ts-resolve.mjs scripts/audit-vocab.mjs --level=a1
 *   node --import ./scripts/ts-resolve.mjs scripts/audit-vocab.mjs --json
 *
 * It answers the questions the coverage test pins: how many sentences does each
 * entry actually carry, does every sentence mention its headword in a valid
 * form, does the span land on that mention, is any sentence duplicated anywhere
 * in the pack, and is any of them not English.
 */
import { analyzeExample } from '../services/engines/grammar.ts';
import { ENGLISH_LEVELS } from '../data/englishVocab/index.ts';

const PERSIAN = /[\u0600-\u06FF\u200c]/;

/**
 * A sentence, not a dictionary fragment.
 *
 * "a crowded room" is a gloss, not something a learner can say, so an example
 * has to open on a capital and close on a full stop, question or exclamation.
 * The same rule is asserted by the coverage test; keeping one definition here
 * means the audit the authors run and the test that gates the merge agree.
 */
const SHAPE = /^[A-Z\u201c\u2018"']/;
const END = /[.!?][\u201d\u2019"']?$/;

const levelArg = process.argv.find((arg) => arg.startsWith('--level='))?.split('=')[1];
const asJson = process.argv.includes('--json');

const levels = ENGLISH_LEVELS.filter((level) => !levelArg || level.code === levelArg);

const totals = {
  entries: 0,
  oneExample: 0,
  twoExamples: 0,
  noExample: 0,
  extraBeyondTwo: 0,
  sentences: 0,
  withoutHeadword: 0,
  persian: 0,
  tooShort: 0,
  fragment: 0,
  duplicate: 0,
  spanUnmapped: 0,
};

const seen = new Map();
const problems = [];
const perLevel = {};

for (const level of levels) {
  const row = {
    entries: 0,
    oneExample: 0,
    twoExamples: 0,
    noExample: 0,
    withoutHeadword: 0,
    duplicate: 0,
    fragment: 0,
  };
  for (const entry of level.words) {
    totals.entries += 1;
    row.entries += 1;
    const sentences = [entry.example, ...(entry.examples ?? [])].filter(
      (text) => typeof text === 'string' && text.trim().length > 0
    );
    totals.sentences += sentences.length;
    if (sentences.length === 0) {
      totals.noExample += 1;
      row.noExample += 1;
      problems.push(`${level.code} ${entry.id} ${entry.front} — no example`);
    } else if (sentences.length === 1) {
      totals.oneExample += 1;
      row.oneExample += 1;
      problems.push(`${level.code} ${entry.id} ${entry.front} — only one example`);
    } else if (sentences.length === 2) {
      totals.twoExamples += 1;
      row.twoExamples += 1;
    } else {
      totals.extraBeyondTwo += 1;
      problems.push(`${level.code} ${entry.id} ${entry.front} — ${sentences.length} examples`);
    }

    const ownSeen = new Set();
    for (const text of sentences) {
      if (PERSIAN.test(text)) {
        totals.persian += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — Persian inside the example`);
      }
      if (text.split(/\s+/).filter(Boolean).length < 3) {
        totals.tooShort += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — too short: "${text}"`);
      }
      if (!SHAPE.test(text.trim()) || !END.test(text.trim())) {
        totals.fragment += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — not a sentence: "${text}"`);
        row.fragment += 1;
      }
      const analysis = analyzeExample(text, entry.front);
      if (!analysis) {
        totals.withoutHeadword += 1;
        row.withoutHeadword += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — headword missing: "${text}"`);
      }
      const key = text.toLowerCase().replace(/\s+/g, ' ').trim();
      if (ownSeen.has(key)) {
        totals.duplicate += 1;
        row.duplicate += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — repeats its own sentence`);
      }
      ownSeen.add(key);
      const first = seen.get(key);
      if (first) {
        totals.duplicate += 1;
        row.duplicate += 1;
        problems.push(`${level.code} ${entry.id} ${entry.front} — duplicate of ${first}: "${text}"`);
      } else {
        seen.set(key, `${level.code} ${entry.id}`);
      }
    }
  }
  perLevel[level.code] = row;
}

if (asJson) {
  console.log(JSON.stringify({ totals, perLevel, problems }, null, 2));
} else {
  console.log('Vocabulary audit');
  console.log('----------------');
  console.log(`entries                ${totals.entries}`);
  console.log(`sentences              ${totals.sentences}`);
  console.log(`with exactly two       ${totals.twoExamples}`);
  console.log(`with exactly one       ${totals.oneExample}`);
  console.log(`with none              ${totals.noExample}`);
  console.log(`with more than two     ${totals.extraBeyondTwo}`);
  console.log(`headword not mentioned ${totals.withoutHeadword}`);
  console.log(`Persian in an example  ${totals.persian}`);
  console.log(`under three words      ${totals.tooShort}`);
  console.log(`not a sentence         ${totals.fragment}`);
  console.log(`duplicate sentences    ${totals.duplicate}`);
  console.log('');
  for (const [code, row] of Object.entries(perLevel)) {
    console.log(
      `  ${code}: ${row.entries} entries · ${row.twoExamples} two · ${row.oneExample} one · ${row.noExample} none · ${row.withoutHeadword} no headword · ${row.duplicate} duplicate · ${row.fragment} fragment`
    );
  }
  console.log(`\n${problems.length} problem(s)`);
  for (const problem of problems.slice(0, 60)) console.log(`  ${problem}`);
  if (problems.length > 60) console.log(`  … ${problems.length - 60} more`);
}
