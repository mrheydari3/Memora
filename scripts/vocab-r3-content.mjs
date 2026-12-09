#!/usr/bin/env node
/**
 * R3 content fill — the Persian gloss and two examples for every added card.
 *
 * The 1,121 cards the target list adds have no content in the old pack. This
 * script asks the same source the pack already comes from (dic.b-amooz.com) for
 * each one, parses its Persian senses and its English examples, and writes a
 * cache plus a report. It writes no app file: `scripts/vocab-r3-apply.mjs`
 * consumes the result, so the fetch can be re-run without touching the pack.
 *
 * The examples must pass the same rules the pack test enforces: at least three
 * words, a sentence shape, no Persian, and a valid mention of the headword. An
 * example is dropped, never repaired, when it fails; the report names the words
 * that still need a hand-written sentence.
 *
 * Usage:
 *   node --import ./scripts/ts-resolve.mjs scripts/vocab-r3-content.mjs
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { analyzeExample } from '../services/engines/grammar.ts';
import { SPELLING_VARIANTS } from '../data/englishVocab/spelling/rules.ts';

const ROOT = process.cwd();
const CACHE = join(ROOT, 'scripts/.cache/amooz-r3');
const OUT = join(ROOT, 'docs/vocab/target/r3-new-content.json');
const TARGET = join(ROOT, 'docs/vocab/target/target-list.csv');
const HEADERS = {
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36',
  'accept-language': 'en,fa;q=0.8',
};
const CONCURRENCY = 6;
const DELAY_MS = 120;
const PERSIAN = /[\u0600-\u06FF\u200c]/;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', zwnj: '\u200c' };

const decode = (value) =>
  value
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);
const clean = (value) =>
  decode(value.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();

/* ---- British spelling, so an example never mixes the two forms ---- */
const AMERICAN = [...SPELLING_VARIANTS].sort((a, b) => b[1].length - a[1].length);
const cap = (value) => value.charAt(0).toUpperCase() + value.slice(1);
function britishise(text) {
  let out = text;
  for (const [british, american] of AMERICAN) {
    const pattern = new RegExp(`(?<![A-Za-z])${american}(?![A-Za-z])`, 'gi');
    out = out.replace(pattern, (match) => (/^[A-Z]/.test(match) ? cap(british) : british));
  }
  return out;
}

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

const rows = parseCsv(readFileSync(TARGET, 'utf8'));
const header = rows.shift();
const column = (name) => header.indexOf(name);
const added = rows
  .filter((row) => row[column('status')] === 'added')
  .map((row) => ({ word: row[column('word')], level: row[column('level')] }));
if (added.length === 0) throw new Error('the target list has no added cards');

/* ---- fetch ---- */
const AMERICAN_OF = new Map([
  ...AMERICAN.map(([british, american]) => [british, american]),
  ['judgement', 'judgment'],
  ['sceptical', 'skeptical'],
  ['enrol', 'enroll'],
  ['enrolment', 'enrollment'],
]);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function cachePath(word) {
  const hash = createHash('sha1').update(word).digest('hex').slice(0, 16);
  return join(CACHE, `${hash}.txt`);
}
async function fetchWord(word) {
  const path = cachePath(word);
  if (existsSync(path)) return readFileSync(path, 'utf8');
  const url = `https://dic.b-amooz.com/en/dictionary/w?word=${encodeURIComponent(word)}`;
  let last = 'unknown';
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(url, { headers: HEADERS, signal: controller.signal, redirect: 'follow' });
      if (!response.ok) {
        last = `HTTP ${response.status}`;
        if (response.status !== 429 && response.status < 500) break;
        await sleep(600 * 2 ** attempt);
        continue;
      }
      const body = await response.text();
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body);
      return body;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
      await sleep(600 * 2 ** attempt);
    } finally {
      clearTimeout(timer);
    }
  }
  return { error: last };
}

/** The word's own page, or the American spelling's page for a British headword. */
async function page(word) {
  const direct = await fetchWord(word);
  if (typeof direct === 'string') return direct;
  const american = AMERICAN_OF.get(word);
  if (!american) return direct;
  return fetchWord(american);
}

/* ---- parse ---- */
const POS_TAIL = /\s*\((?:فعل|اسم|صفت|قید|حرف اضافه|حرف تعریف|ضمیر|حرف ربط|عدد|حرف ندا|پیشوند|پسوند)\)\s*$/u;

function glossOf(html) {
  const meta = html.match(/<meta name="Description" content="([^"]*)"/i)?.[1] ?? '';
  const description = clean(meta);
  const after = description.split(/توضیحات گرامری[.\s]*/u).pop() ?? description;
  const senses = [...after.matchAll(/(?:^|\s)\d+\s*-\s*([\s\S]*?)(?=\s+\d+\s*-\s+|$)/gu)]
    .map((match) => match[1].trim())
    .map((sense) => sense.replace(POS_TAIL, '').trim())
    .filter((sense) => sense.length > 0 && PERSIAN.test(sense));
  if (senses.length === 0) return '';
  return [...new Set(senses)].join('؛ ');
}

function examplesOf(html) {
  return [...html.matchAll(/<div class="col-12 example-box">[\s\S]*?<span class="m-0">([\s\S]*?)<\/span>/g)]
    .map((match) => clean(match[1]).replace(/^\d+\s*\.\s*/, '').trim())
    .map((sentence) => britishise(sentence));
}

const SHAPE = /^[A-Z\u201c\u2018"']/;
const END = /[.!?][\u201d\u2019"']?$/;
const wordCount = (text) => text.split(/\s+/).filter(Boolean).length;

function usable(sentence, word) {
  if (!sentence || PERSIAN.test(sentence)) return false;
  if (wordCount(sentence) < 3 || !SHAPE.test(sentence) || !END.test(sentence)) return false;
  return Boolean(analyzeExample(sentence, word));
}

/* ---- run ---- */
const results = new Array(added.length);
let cursor = 0;
let done = 0;
const runner = async () => {
  while (cursor < added.length) {
    const index = cursor;
    cursor += 1;
    const { word, level } = added[index];
    const html = await page(word);
    if (typeof html !== 'string') {
      results[index] = { word, level, gloss: '', examples: [], error: html.error };
    } else {
      const gloss = glossOf(html);
      const seen = new Set();
      const examples = [];
      for (const sentence of examplesOf(html)) {
        const key = sentence.toLowerCase().replace(/\s+/g, ' ').trim();
        if (seen.has(key)) continue;
        seen.add(key);
        if (usable(sentence, word)) examples.push(sentence);
        if (examples.length === 2) break;
      }
      results[index] = { word, level, gloss, examples };
    }
    done += 1;
    if (done % 50 === 0) process.stdout.write(`  ${done}/${added.length}\r`);
    if (cursor < added.length) await sleep(DELAY_MS);
  }
};
await Promise.all(Array.from({ length: CONCURRENCY }, runner));
process.stdout.write(`  ${added.length}/${added.length}\n`);

const missingGloss = results.filter((entry) => !entry.gloss);
const missingOne = results.filter((entry) => entry.gloss && entry.examples.length === 1);
const missingBoth = results.filter((entry) => entry.gloss && entry.examples.length === 0);
const errors = results.filter((entry) => entry.error);

writeFileSync(
  OUT,
  `${JSON.stringify(
    {
      generated_by: 'node --import ./scripts/ts-resolve.mjs scripts/vocab-r3-content.mjs',
      source: 'dic.b-amooz.com — Persian senses, English examples (same source as the pack)',
      note: 'Examples are provisional for R4. Every example passed the pack rules; missing ones are named here.',
      counts: {
        cards: results.length,
        with_two_examples: results.filter((entry) => entry.examples.length === 2).length,
        with_one_example: missingOne.length,
        with_no_example: missingBoth.length,
        with_gloss: results.length - missingGloss.length,
        without_gloss: missingGloss.length,
        fetch_errors: errors.length,
      },
      need: {
        gloss: missingGloss.map((entry) => `${entry.level} ${entry.word}`),
        second_example: missingOne.map((entry) => `${entry.level} ${entry.word}`),
        both_examples: missingBoth.map((entry) => `${entry.level} ${entry.word}`),
      },
      entries: results,
    },
    null,
    1
  )}\n`
);

console.log(`cards ${results.length}`);
console.log(`two examples ${results.length - missingOne.length - missingBoth.length}`);
console.log(`one example  ${missingOne.length}`);
console.log(`no example   ${missingBoth.length}`);
console.log(`gloss        ${results.length - missingGloss.length} (missing ${missingGloss.length})`);
console.log(`fetch errors ${errors.length}`);
if (errors.length > 0) console.log(errors.slice(0, 10).map((entry) => `${entry.word}: ${entry.error}`).join('\n'));
console.log(`wrote ${OUT}`);
