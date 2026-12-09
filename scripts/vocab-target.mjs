#!/usr/bin/env node
/**
 * Derive the R2 target list — the set the app will teach after the rebuild — and
 * measure its impact. It changes no app content.
 *
 * Authority order (settled by the owner):
 *   1. Oxford 3000 + Oxford 5000. 4,921 headwords. The level is the source's,
 *      never ours. Order inside a level is the order printed in the PDF.
 *   2. Our own 66-item checklist (`docs/vocab/target/checklist.json`): the
 *      essential European items the pack does not teach. Marked as ours, with
 *      its theme. The level is ours; Oxford wins where the word is on the list.
 *   3. Documented phrases. The English Vocabulary Profile is the source of
 *      record for phrases but has no export, so a phrase keeps the level the app
 *      gives it today and is marked as ours. That is the accepted phrase route.
 *   4. The theme coverage we already have: a card stays only if it is one of the
 *      three groups above. A card with no source leaves the set.
 *
 * Ids in the target list are dense per level, in the order of the list itself.
 * They are the last numbering: after R3 the id space is frozen and dense.
 *
 * Usage:
 *   node --import ./scripts/ts-resolve.mjs scripts/vocab-target.mjs \
 *     --oxford-3000=/path/The_Oxford_3000_by_CEFR_level.pdf \
 *     --oxford-5000=/path/The_Oxford_5000_by_CEFR_level.pdf
 *
 * Output: docs/vocab/target/{target-list.csv,target-list.json,target-drops.csv}
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, 'docs/vocab/target');
const CHECKLIST_PATH = join(OUT_DIR, 'checklist.json');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];
const WORDS_PER_LESSON = 12;
const LESSONS_PER_UNIT = 4;
const CARDS_PER_RESOURCE = 24;

const arg = (name) => {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
};
const ox3000Path = arg('oxford-3000');
const ox5000Path = arg('oxford-5000');
if (!ox3000Path || !ox5000Path) {
  console.error('Both --oxford-3000=<path> and --oxford-5000=<path> are required. See the header.');
  process.exit(2);
}

/** Text streams of a Flate-compressed PDF, in document order, without a dependency. */
function pdfLines(path) {
  const buf = readFileSync(path);
  const raw = buf.toString('latin1');
  const streams = [];
  let index = 0;
  while ((index = raw.indexOf('stream', index)) !== -1) {
    let start = index + 6;
    if (raw[start] === '\r') start += 1;
    if (raw[start] === '\n') start += 1;
    const end = raw.indexOf('endstream', start);
    if (end === -1) break;
    try {
      streams.push(inflateSync(buf.subarray(start, end)).toString('latin1'));
    } catch {
      // An image or font stream: nothing to read here.
    }
    index = end + 9;
  }
  const lines = [];
  for (const block of streams.join('\n').split('\n')) {
    if (!/Tj|TJ/.test(block)) continue;
    let line = '';
    for (const match of block.matchAll(/\((?:\\\\.|[^\\\\()])*\)/g)) {
      line += match[0].slice(1, -1).replace(/\\([()\\])/g, '$1');
    }
    if (line.trim()) lines.push(line.trim());
  }
  return lines;
}

/** A word line: an optional capital, then lower case, spaces, hyphens, apostrophes. */
const WORD_LINE = /^[A-Za-z][a-z'’.]*(?:[ -][a-z'’.]+)*$/;

/**
 * The parts of speech the list prints after each headword. They are labels, not
 * words, and an entry line is followed by one of them (or by a sense note in
 * brackets), which is how a headword is told apart from page furniture.
 */
const POS = new Set([
  'n',
  'v',
  'adj',
  'adv',
  'pron',
  'prep',
  'det',
  'conj',
  'exclam',
  'number',
  'modal v',
  'auxiliary v',
  'definite article',
  'indefinite article',
  'infinitive marker',
]);

/**
 * The list, in printed order, as [{ word, level }].
 *
 * The PDF prints, for every entry: the headword, an optional sense note (bare or
 * in brackets), then one or more parts of speech separated by commas or slashes.
 * A homograph repeats the headword, so "light (from the sun) n., adj." and
 * "light (not heavy) adj." both appear. That grammar is what tells a headword
 * apart from a label, a sense note or a page footer.
 */
const isPos = (line) => POS.has(line.replace(/\.$/, '').toLowerCase());
const isSeparator = (line) => line === ',' || line === '/';
const isLabel = (line) => line.endsWith('.') && isPos(line);
const isSenseNote = (line) => line.startsWith('(') && line.endsWith(')');

/** True when a line starts an entry: a headword, an optional note, then a POS. */
function startsEntry(lines, index) {
  const line = lines[index] ?? '';
  if (!WORD_LINE.test(line) || isLabel(line)) return false;
  if (endOfPosRun(lines, index + 1) !== -1) return true;
  return !isPos(lines[index + 1] ?? '') && endOfPosRun(lines, index + 2) !== -1;
}

/** Index just after a run of parts of speech that starts at `from`, or -1. */
function endOfPosRun(lines, from) {
  let index = from;
  while (index < lines.length && isSeparator(lines[index])) index += 1;
  if (!isPos(lines[index] ?? '')) return -1;
  while (index < lines.length && (isSeparator(lines[index]) || isPos(lines[index]))) {
    // `number` is a part of speech after a numeral (`eight number`) and a headword
    // of its own (`number n.`). It stops the run when an entry starts with it.
    if (lines[index] === 'number' && endOfPosRun(lines, index + 1) !== -1) break;
    index += 1;
  }
  return index;
}

function oxfordList(path, label) {
  const all = pdfLines(path);
  const seen = new Set();
  const out = [];
  let current = null;
  let index = 0;
  while (index < all.length) {
    const line = all[index];
    if (LEVELS.includes(line)) {
      current = line;
      index += 1;
      continue;
    }
    if (!current || !WORD_LINE.test(line) || isLabel(line)) {
      index += 1;
      continue;
    }
    // The headword is followed by its parts of speech, or by one sense note and
    // then its parts of speech.
    let after = endOfPosRun(all, index + 1);
    if (after === -1 && !isPos(all[index + 1] ?? '')) after = endOfPosRun(all, index + 2);
    if (after === -1) {
      index += 1;
      continue;
    }
    const word = europeanise(line);
    const key = word.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ word, printed: line, level: current, source: label });
    }
    index = after;
  }
  return out;
}

const ARTIFACTS_PATH = join(OUT_DIR, 'pdf-artifacts.json');
const artifacts = new Set(JSON.parse(readFileSync(ARTIFACTS_PATH, 'utf8')).artifacts.map((entry) => entry.word));

const checklist = JSON.parse(readFileSync(CHECKLIST_PATH, 'utf8'));
const { ENGLISH_LEVELS } = await import('../data/englishVocab/index.ts');
const { BRITISH_FORM, ALLOWED_AMERICAN } = await import('../data/englishVocab/spelling/rules.ts');

/**
 * The Oxford list prints some words with the American `-ize` (`organize`,
 * `realize`). The rule we teach is British, so the headword is normalised with
 * the same table R1 uses, and `program`/`disk` keep their documented form.
 */
const ALLOWED = new Set(ALLOWED_AMERICAN);
/**
 * The PDF prints `oclock` with no apostrophe. The word is `o'clock`, and the
 * pack already holds that spelling; this one correction is what lets the card
 * keep its Persian and its examples.
 */
const PRINTED = new Map([['oclock', "o'clock"]]);
const europeanise = (word) =>
  PRINTED.get(word.toLowerCase()) ??
  (ALLOWED.has(word.toLowerCase()) ? word : (BRITISH_FORM.get(word.toLowerCase()) ?? word));

/** Chicago-style: the pack as it stands, in curriculum order. */
const pack = [];
const packByWord = new Map();
const levelOfCode = { a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2', c1: 'C1' };
for (const level of ENGLISH_LEVELS) {
  for (const entry of level.words) {
    const card = { id: entry.id, word: entry.front, level: levelOfCode[level.code], order: pack.length };
    pack.push(card);
    packByWord.set(entry.front.toLowerCase(), card);
  }
}

/**
 * Drop what is not a headword: a label ends with a full stop, a multi-word line
 * that we do not teach is a sense note rather than an entry, and a few lines are
 * text-layer fragments named in `pdf-artifacts.json`.
 */
const keepCandidate = (word) => {
  if (isLabel(word)) return false;
  if (word.includes(' ') && word.split(' ').some((token) => isPos(token))) return false;
  if (artifacts.has(word)) return false;
  return true;
};

const raw3000 = oxfordList(ox3000Path, 'oxford-3000');
const raw5000 = oxfordList(ox5000Path, 'oxford-5000');
const ox3000 = raw3000.filter((entry) => keepCandidate(entry.word));
const ox5000 = raw5000.filter((entry) => keepCandidate(entry.word));
const strays = [...artifacts].filter((word) => ![...raw3000, ...raw5000].some((entry) => entry.word === word));
if (strays.length === [...artifacts].length) {
  console.warn(`note: pdf-artifacts.json no longer matches the parse (${strays.join(', ')}); it can be emptied`);
}

const oxford = [];
const oxfordByWord = new Map();
for (const entry of [...ox3000, ...ox5000]) {
  const key = entry.word.toLowerCase();
  const seen = oxfordByWord.get(key);
  if (seen) {
    if (LEVELS.indexOf(entry.level) < LEVELS.indexOf(seen.level)) {
      seen.level = entry.level;
    }
    continue;
  }
  const record = { ...entry, order: oxford.length };
  oxfordByWord.set(key, record);
  oxford.push(record);
}

/** 1. Oxford headwords, grouped by level, in the source's own order. */
const entries = [];
const used = new Set();
for (const level of LEVELS) {
  for (const word of oxford.filter((entry) => entry.level === level)) {
    const card = packByWord.get(word.word.toLowerCase());
    used.add(word.word.toLowerCase());
    entries.push({
      word: card ? card.word : word.word,
      level,
      source: word.source,
      source_note: word.source === 'oxford-3000' ? 'Oxford 3000' : 'Oxford 5000',
      theme: '',
      prev_id: card ? card.id : '',
      prev_level: card ? card.level : '',
      status: !card ? 'added' : card.level === level ? 'kept' : 'moved',
    });
  }
}

/** 2. Our checklist, in file order, where Oxford does not already carry the word. */
let checklistAlreadyOxford = 0;
let checklistAlreadyInPack = 0;
for (const level of LEVELS) {
  const seen = new Set();
  for (const item of checklist.items) {
    if (item.level !== level) continue;
    const key = item.word.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    if (oxfordByWord.has(key)) {
      checklistAlreadyOxford += 1;
      continue;
    }
    const card = packByWord.get(key);
    if (card) checklistAlreadyInPack += 1;
    entries.push({
      word: card ? card.word : item.word,
      level,
      source: 'checklist',
      source_note: 'our checklist',
      theme: item.themes.join(' + '),
      prev_id: card ? card.id : '',
      prev_level: card ? card.level : '',
      status: !card ? 'added' : card.level === level ? 'kept' : 'moved',
    });
    used.add(key);
  }
}

/** 3. Our phrases: a multi-word card with no Oxford entry. Level is ours. */
let phrasesKept = 0;
for (const level of LEVELS) {
  for (const card of pack) {
    if (card.level !== level) continue;
    if (!card.word.includes(' ')) continue;
    const key = card.word.toLowerCase();
    if (used.has(key) || oxfordByWord.has(key)) continue;
    used.add(key);
    entries.push({
      word: card.word,
      level,
      source: 'phrase',
      source_note: 'our phrase, level set by us',
      theme: '',
      prev_id: card.id,
      prev_level: card.level,
      status: card.level === level ? 'kept' : 'moved',
    });
    phrasesKept += 1;
  }
}

/** 4. Dense ids per level, in list order. The last numbering. */
const counters = Object.fromEntries(LEVELS.map((level) => [level, 0]));
for (const entry of entries) {
  counters[entry.level] += 1;
  entry.id = `en-${entry.level.toLowerCase()}-${String(counters[entry.level]).padStart(4, '0')}`;
}

/** Every pack card the target set does not carry. */
const dropped = pack
  .filter((card) => !used.has(card.word.toLowerCase()))
  .map((card) => {
    const proper = /^[A-Z]/.test(card.word) && !/^I$/.test(card.word);
    return {
      prev_id: card.id,
      word: card.word,
      prev_level: card.level,
      kind: proper ? 'proper noun or brand' : /\d/.test(card.word) ? 'number' : 'single word',
      reason: 'not on Oxford 3000/5000, not a phrase, not on our checklist',
    };
  });

/** The list must be internally sound before anyone reads it. */
const targetWords = new Set(entries.map((entry) => entry.word.toLowerCase()));
if (targetWords.size !== entries.length) throw new Error('the target list repeats a word');
if (used.size !== entries.length) throw new Error('a card is carried twice or a word was not marked as used');
if (pack.length !== entries.filter((entry) => entry.prev_id).length + dropped.length) {
  throw new Error('the pack is not the carried cards plus the dropped cards');
}
for (const level of LEVELS) {
  const ids = entries.filter((entry) => entry.level === level).map((entry) => entry.id);
  const expected = ids.map((_, index) => `en-${level.toLowerCase()}-${String(index + 1).padStart(4, '0')}`);
  if (ids.join() !== expected.join()) throw new Error(`ids are not dense at ${level}`);
}

const perLevel = (list, level) => list.filter((entry) => entry.level === level);
const byLevel = {};
for (const level of LEVELS) {
  const before = perLevel(pack.map((card) => ({ level: card.level })), level).length;
  const after = perLevel(entries, level);
  byLevel[level] = {
    before,
    after: after.length,
    kept: after.filter((entry) => entry.status === 'kept').length,
    moved: after.filter((entry) => entry.status === 'moved').length,
    added: after.filter((entry) => entry.status === 'added').length,
    dropped: dropped.filter((entry) => entry.prev_level === level).length,
    phrases: after.filter((entry) => entry.source === 'phrase').length,
    checklist: after.filter((entry) => entry.source === 'checklist').length,
    oxford: after.filter((entry) => entry.source.startsWith('oxford')).length,
  };
}

const lessons = (cards) => Math.ceil(cards / WORDS_PER_LESSON);
const units = (cards) => Math.ceil(lessons(cards) / LESSONS_PER_UNIT);
const beforeTotal = pack.length;
const afterTotal = entries.length;
const beforeLessons = LEVELS.reduce((sum, level) => sum + lessons(byLevel[level].before), 0);
const afterLessons = LEVELS.reduce((sum, level) => sum + lessons(byLevel[level].after), 0);
const beforeUnits = LEVELS.reduce((sum, level) => sum + units(byLevel[level].before), 0);
const afterUnits = LEVELS.reduce((sum, level) => sum + units(byLevel[level].after), 0);
const resourcesBefore = LEVELS.reduce((sum, level) => sum + Math.ceil(byLevel[level].before / CARDS_PER_RESOURCE), 0);
const resourcesAfter = LEVELS.reduce((sum, level) => sum + Math.ceil(byLevel[level].after / CARDS_PER_RESOURCE), 0);

const impact = {
  cards: { before: beforeTotal, after: afterTotal },
  lessons: { before: beforeLessons, after: afterLessons },
  units: { before: beforeUnits, after: afterUnits },
  content_files: { before: resourcesBefore + LEVELS.length + 1, after: resourcesAfter + LEVELS.length + 1 },
  word_routes: { before: beforeTotal, after: afterTotal },
  lesson_routes: { before: beforeLessons, after: afterLessons },
  unit_routes: { before: beforeUnits, after: afterUnits },
  new_persian_glosses: afterTotal - beforeTotal,
  new_examples: 2 * (afterTotal - beforeTotal),
  moved_keep_persian: entries.filter((entry) => entry.status === 'moved').length,
  checklist_rows_outside_oxford: entries.filter((entry) => entry.source === 'checklist').length,
  checklist_already_on_oxford: checklistAlreadyOxford,
  checklist_already_in_pack: checklistAlreadyInPack,
  phrases_kept: phrasesKept,
  dropped: dropped.length,
};

const columns = ['id', 'word', 'level', 'source', 'source_note', 'theme', 'status', 'prev_id', 'prev_level'];
const escape = (value) => (/[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value));
const csv = [columns.join(','), ...entries.map((row) => columns.map((key) => escape(row[key] ?? '')).join(','))].join('\n') + '\n';
writeFileSync(join(OUT_DIR, 'target-list.csv'), csv);

const dropColumns = ['prev_id', 'word', 'prev_level', 'kind', 'reason'];
const dropCsv =
  [dropColumns.join(','), ...dropped.map((row) => dropColumns.map((key) => escape(row[key] ?? '')).join(','))].join('\n') + '\n';
writeFileSync(join(OUT_DIR, 'target-drops.csv'), dropCsv);

const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const payload = {
  generated_by: 'node --import ./scripts/ts-resolve.mjs scripts/vocab-target.mjs --oxford-3000=… --oxford-5000=…',
  authority_order: ['oxford-3000', 'oxford-5000', 'checklist', 'phrase'],
  inputs: {
    oxford_3000: { file: 'The_Oxford_3000_by_CEFR_level.pdf', words: ox3000.length, sha256: hash(ox3000Path) },
    oxford_5000: { file: 'The_Oxford_5000_by_CEFR_level.pdf', words: ox5000.length, sha256: hash(ox5000Path) },
    oxford_unique: {
      words: oxford.length,
      printed_american: oxford.filter((entry) => entry.printed !== entry.word).length,
      artifacts_skipped: artifacts.size,
    },
    checklist: { file: 'docs/vocab/target/checklist.json', rows: checklist.items.length, sha256: hash(CHECKLIST_PATH) },
    pack: { file: 'data/englishVocab/index.ts', cards: pack.length },
  },
  counts: {
    total: afterTotal,
    by_level: byLevel,
    by_source: {
      'oxford-3000': entries.filter((entry) => entry.source === 'oxford-3000').length,
      'oxford-5000': entries.filter((entry) => entry.source === 'oxford-5000').length,
      checklist: entries.filter((entry) => entry.source === 'checklist').length,
      phrase: entries.filter((entry) => entry.source === 'phrase').length,
    },
    by_status: {
      kept: entries.filter((entry) => entry.status === 'kept').length,
      moved: entries.filter((entry) => entry.status === 'moved').length,
      added: entries.filter((entry) => entry.status === 'added').length,
      dropped: dropped.length,
    },
  },
  impact,
  rows: { target_list: 'docs/vocab/target/target-list.csv', drops: 'docs/vocab/target/target-drops.csv' },
};
writeFileSync(join(OUT_DIR, 'target-list.json'), JSON.stringify(payload, null, 1) + '\n');

for (const level of LEVELS) {
  const row = byLevel[level];
  console.log(
    `${level}: ${String(row.before).padStart(4)} -> ${String(row.after).padStart(4)}  ` +
      `kept ${String(row.kept).padStart(4)} · moved ${String(row.moved).padStart(3)} · added ${String(row.added).padStart(4)} · ` +
      `dropped ${String(row.dropped).padStart(3)} · phrases ${String(row.phrases).padStart(3)} · checklist ${String(row.checklist).padStart(2)}`
  );
}
console.log(
  `all: ${beforeTotal} -> ${afterTotal} · kept ${payload.counts.by_status.kept} · moved ${payload.counts.by_status.moved} · ` +
    `added ${payload.counts.by_status.added} · dropped ${dropped.length}`
);
console.log(
  `oxford ${oxford.length} (3000 ${ox3000.length} / 5000 ${ox5000.length}) · checklist outside oxford ${impact.checklist_rows_outside_oxford} · ` +
    `checklist already on oxford ${checklistAlreadyOxford} · phrases ${phrasesKept}`
);
console.log(
  `lessons ${beforeLessons} -> ${afterLessons} · units ${beforeUnits} -> ${afterUnits} · ` +
    `content files ${impact.content_files.before} -> ${impact.content_files.after} · new glosses ${impact.new_persian_glosses}`
);
console.log(`wrote docs/vocab/target/target-list.csv, target-list.json and target-drops.csv`);
