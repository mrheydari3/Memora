#!/usr/bin/env node
/**
 * Build the vocabulary reference table — the evidence base for every later
 * content step.
 *
 * One row per card, keyed by the frozen id: what the app teaches today, what a
 * documented source says, and where the two disagree. It is generated, never
 * typed, so it can be re-run after any content change and compared.
 *
 * Sources (see `docs/vocab/reference/sources.json`):
 *   - the pack itself (`data/englishVocab/index.ts`), which is the level the app
 *     gives today and the headword the card now shows;
 *   - the Oxford 3000 and Oxford 5000 lists by CEFR level, © Oxford University
 *     Press, as published on oxfordlearnersdictionaries.com. They are read from
 *     the PDFs, which stay out of the repository: the table records the level of
 *     our own words, not a copy of OUP's list.
 *
 * The English Vocabulary Profile is the source of record for phrases, but it is
 * an interactive site with no export, so the phrase levels are **not** in this
 * table. That gap is marked per row (`phrase_gap`) rather than guessed.
 *
 * Usage:
 *   node --import ./scripts/ts-resolve.mjs scripts/vocab-reference.mjs \
 *     --oxford-3000=/path/The_Oxford_3000_by_CEFR_level.pdf \
 *     --oxford-5000=/path/The_Oxford_5000_by_CEFR_level.pdf
 *
 * Output: docs/vocab/reference/vocabulary-reference.csv and .json
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

const ROOT = process.cwd();
const OUT_DIR = join(ROOT, 'docs/vocab/reference');
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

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

/** Text of a PDF whose content streams are Flate-compressed, without a dependency. */
function pdfText(path) {
  const buf = readFileSync(path);
  const raw = buf.toString('latin1');
  const text = [];
  let index = 0;
  while ((index = raw.indexOf('stream', index)) !== -1) {
    let start = index + 6;
    if (raw[start] === '\r') start += 1;
    if (raw[start] === '\n') start += 1;
    const end = raw.indexOf('endstream', start);
    if (end === -1) break;
    try {
      text.push(inflateSync(buf.subarray(start, end)).toString('latin1'));
    } catch {
      // An image or font stream: nothing to read here.
    }
    index = end + 9;
  }
  const lines = [];
  for (const block of text.join('\n').split('\n')) {
    if (!/Tj|TJ/.test(block)) continue;
    let line = '';
    for (const match of block.matchAll(/\((?:\\.|[^\\()])*\)/g)) {
      line += match[0].slice(1, -1).replace(/\\([()\\])/g, '$1');
    }
    if (line.trim()) lines.push(line.trim());
  }
  return lines;
}

/** Headword → its level, lowest level winning when a word appears twice. */
function oxfordLevels(path) {
  const levels = new Map();
  let current = null;
  for (const line of pdfText(path)) {
    if (LEVELS.includes(line)) {
      current = line;
      continue;
    }
    if (!current || !/^[a-z][a-z' -]*$/.test(line)) continue;
    if (!levels.has(line)) levels.set(line, current);
    else if (LEVELS.indexOf(current) < LEVELS.indexOf(levels.get(line))) levels.set(line, current);
  }
  return levels;
}

const oxford = new Map([...oxfordLevels(ox3000Path), ...oxfordLevels(ox5000Path)]);
for (const [word, level] of oxfordLevels(ox3000Path)) {
  const seen = oxford.get(word);
  if (!seen || LEVELS.indexOf(level) < LEVELS.indexOf(seen)) oxford.set(word, level);
}

const { ENGLISH_LEVELS } = await import('../data/englishVocab/index.ts');

const rows = [];
for (const level of ENGLISH_LEVELS) {
  for (const entry of level.words) {
    const oxfordLevel = oxford.get(entry.front.toLowerCase()) ?? '';
    const status = !oxfordLevel
      ? 'unsupported'
      : oxfordLevel === level.code.toUpperCase()
        ? 'documented'
        : 'documented-at-another-level';
    rows.push({
      id: entry.id,
      level_today: level.code,
      label: entry.id.split('-')[1],
      headword: entry.front,
      source_status: status,
      oxford_level: oxfordLevel,
      phrase_gap: entry.front.includes(' ') && !oxfordLevel ? 'yes' : 'no',
      variants: (entry.variants ?? []).join('|'),
    });
  }
}

const columns = ['id', 'level_today', 'label', 'headword', 'source_status', 'oxford_level', 'phrase_gap', 'variants'];
const escape = (value) => (/[",\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value));
const csv = [columns.join(','), ...rows.map((row) => columns.map((key) => escape(row[key])).join(','))].join('\n') + '\n';
writeFileSync(join(OUT_DIR, 'vocabulary-reference.csv'), csv);
writeFileSync(join(OUT_DIR, 'vocabulary-reference.json'), JSON.stringify({ generated: 'scripts/vocab-reference.mjs', rows }, null, 0) + '\n');

const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
const sources = {
  generated_by: 'node --import ./scripts/ts-resolve.mjs scripts/vocab-reference.mjs --oxford-3000=… --oxford-5000=…',
  pack: { file: 'data/englishVocab/index.ts', cards: rows.length },
  oxford_3000: {
    title: 'The Oxford 3000 by CEFR level',
    publisher: 'Oxford University Press',
    url: 'https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_3000_by_CEFR_level.pdf',
    pdf_sha256: hash(ox3000Path),
    levels: 'A1–B2',
  },
  oxford_5000: {
    title: 'The Oxford 5000 by CEFR level',
    publisher: 'Oxford University Press',
    url: 'https://www.oxfordlearnersdictionaries.com/external/pdf/wordlists/oxford-3000-5000/The_Oxford_5000_by_CEFR_level.pdf',
    pdf_sha256: hash(ox5000Path),
    levels: 'B2–C1 (2,000 further words)',
  },
  evp: {
    title: 'English Vocabulary Profile',
    publisher: 'English Profile programme / Cambridge University Press',
    url: 'https://englishprofile.org/?menu=evp-online',
    used_for: 'phrases and per-sense levels',
    status: 'not extracted — the site has no export; phrase levels are marked phrase_gap, not guessed',
  },
  frequency: {
    title: 'BNC2014 / SUBTLEX-UK',
    status: 'not used — no licence, and the SUBTLEX-UK download failed on 9 Dec 2026',
  },
};
writeFileSync(join(OUT_DIR, 'sources.json'), JSON.stringify(sources, null, 2) + '\n');

const count = (rows_, key) => rows_.filter((row) => row.source_status === key).length;
for (const level of ['a1', 'a2', 'b1', 'b2', 'c1']) {
  const at = rows.filter((row) => row.level_today === level);
  console.log(
    `${level}: ${String(at.length).padStart(4)} cards · documented ${String(count(at, 'documented')).padStart(4)} · ` +
      `another level ${String(count(at, 'documented-at-another-level')).padStart(4)} · ` +
      `unsupported ${String(count(at, 'unsupported')).padStart(4)} · phrase gap ${String(at.filter((r) => r.phrase_gap === 'yes').length).padStart(3)}`
  );
}
console.log(
  `all: ${rows.length} cards · documented ${count(rows, 'documented')} · another level ${count(rows, 'documented-at-another-level')} · ` +
    `unsupported ${count(rows, 'unsupported')} · phrase gap ${rows.filter((r) => r.phrase_gap === 'yes').length}`
);
console.log(`wrote ${join('docs/vocab/reference', 'vocabulary-reference.csv')} and sources.json`);
