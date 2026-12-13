/**
 * Curriculum engine — production adapter.
 *
 * The prototype's engine, minus its JSON fixture: this builds the course
 * structure (Level → Unit → Lesson → Word) over the entries that
 * `services/content/vocabulary.ts` supplies, so there is one word list in the
 * app rather than a second copy that can drift.
 *
 * Structure is the approved one: Level → Unit → Lesson → Word, with lessons
 * fixed at 12 words and units at four lessons. Lessons are sequential rather
 * than themed because the data carries no verified topic metadata; inventing
 * one would be fabrication.
 *
 * Counts come from the data, never from a constant: the full pack is 5,748
 * words, which is 481 lessons and 122 units across five levels. A level's tail
 * lesson may hold fewer than 12 words.
 *
 * This module no longer imports the content files. `getWord` and `wordsByIds`
 * stay as the structure-era aliases the engines read, and both delegate to the
 * vocabulary source; new code resolves ids there instead.
 */

import { LEVEL_ENTRIES, entriesByIds, findEntry, vocabularyIsBuilt } from '../content/vocabulary';
import type { LevelCode, VocabWord } from './types';

export const WORDS_PER_LESSON = 12;
export const LESSONS_PER_UNIT = 4;

export type Level = {
  code: LevelCode;
  /** CEFR descriptor shown under the level code. */
  name: string;
  /** Short line for the level card. */
  blurb: string;
  /** Palette role for the level tone; every level reuses an existing colour. */
  tone: 'success' | 'info' | 'primary' | 'secondary' | 'warning';
  words: VocabWord[];
  /** Words in the bundled pack at this level (there is no larger source). */
  totalAvailable: number;
  fixtureCount: number;
  totalWords: number;
  lessons: Lesson[];
  units: Unit[];
};

export type Lesson = {
  id: string;
  level: LevelCode;
  unitId: string;
  index: number;
  /** Human label, e.g. "Lesson 3". */
  name: string;
  range: string;
  wordIds: string[];
};

export type Unit = {
  id: string;
  level: LevelCode;
  index: number;
  name: string;
  range: string;
  lessons: Lesson[];
};

const LEVEL_META: Record<LevelCode, { name: string; blurb: string; tone: Level['tone'] }> = {
  A1: { name: 'Beginner', blurb: 'Everyday words and the first things you say.', tone: 'success' },
  A2: { name: 'Elementary', blurb: 'Daily life, travel, work and simple opinions.', tone: 'info' },
  B1: { name: 'Intermediate', blurb: 'Longer conversations and familiar topics in depth.', tone: 'primary' },
  B2: {
    name: 'Upper Intermediate',
    blurb: 'Abstract ideas, argument and precise wording.',
    tone: 'secondary',
  },
  C1: { name: 'Advanced', blurb: 'Nuanced, idiomatic and academic English.', tone: 'warning' },
};

const LEVEL_ORDER: LevelCode[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

/** The starting letter a word is grouped by, folded to lower case. */
function letterOf(word: VocabWord): string {
  const first = word.en.trim().charAt(0).toLocaleLowerCase();
  return /^[a-z]$/.test(first) ? first : '#';
}

/**
 * The order a level is taught in.
 *
 * The pack is filed alphabetically: ids were minted from the word text, so the
 * array is sorted by id and a lesson cut straight from it is twelve words on one
 * letter. A fresh device therefore met "a, about, above…" for four lessons —
 * 51 A1 words begin with "a" — and its review cards for the first days all
 * began with "a" too.
 *
 * This keeps every word, every id and every lesson, and changes only the order
 * the lessons are cut in: one word per starting letter per turn, letters in
 * alphabetical order. Lesson 1 of a level now holds a spread of letters instead
 * of one letter twelve times. `level.words` stays in pack order, so the
 * dictionary and every id-indexed lookup still read the same list.
 *
 * Deterministic: no clock, no random source, and the same words always give the
 * same order.
 */
export function learningOrder(words: readonly VocabWord[]): VocabWord[] {
  const groups = new Map<string, VocabWord[]>();
  for (const word of words) {
    const letter = letterOf(word);
    const bucket = groups.get(letter);
    if (bucket) bucket.push(word);
    else groups.set(letter, [word]);
  }
  const buckets = [...groups.keys()].sort().map((letter) => groups.get(letter) ?? []);
  const longest = buckets.reduce((max, bucket) => Math.max(max, bucket.length), 0);
  const ordered: VocabWord[] = [];
  for (let turn = 0; turn < longest; turn += 1) {
    for (const bucket of buckets) {
      const word = bucket[turn];
      if (word) ordered.push(word);
    }
  }
  return ordered;
}

function buildLevel(code: LevelCode, words: VocabWord[]): Level {
  const meta = LEVEL_META[code];
  const lessons: Lesson[] = [];
  const taught = learningOrder(words);

  for (let start = 0; start < taught.length; start += WORDS_PER_LESSON) {
    const slice = taught.slice(start, start + WORDS_PER_LESSON);
    const index = lessons.length + 1;
    const unitIndex = Math.floor((index - 1) / LESSONS_PER_UNIT) + 1;
    const pad = String(index).padStart(2, '0');
    lessons.push({
      id: `l-${code.toLowerCase()}-${pad}`,
      level: code,
      unitId: `u-${code.toLowerCase()}-${unitIndex}`,
      index,
      name: `Lesson ${index}`,
      range: `${start + 1}–${start + slice.length}`,
      wordIds: slice.map((word) => word.id),
    });
  }

  const units: Unit[] = [];
  for (let index = 0; index < lessons.length; index += LESSONS_PER_UNIT) {
    const group = lessons.slice(index, index + LESSONS_PER_UNIT);
    const unitIndex = units.length + 1;
    units.push({
      id: `u-${code.toLowerCase()}-${unitIndex}`,
      level: code,
      index: unitIndex,
      name: `Unit ${unitIndex}`,
      range: `Lessons ${group[0].index}–${group[group.length - 1].index}`,
      lessons: group,
    });
  }

  return {
    code,
    name: meta.name,
    blurb: meta.blurb,
    tone: meta.tone,
    words,
    totalAvailable: words.length,
    fixtureCount: words.length,
    totalWords: words.length,
    lessons,
    units,
  };
}

function rawToLevels(): Level[] {
  return LEVEL_ORDER.map((code) => {
    const source = LEVEL_ENTRIES.find((level) => level.code === code);
    if (!source) throw new Error(`Curriculum pack is missing level ${code}`);
    return buildLevel(code, source.words);
  });
}

/**
 * The course, level by level. Empty until the pack is in memory.
 *
 * The arrays are filled by `buildCurriculum()` and never replaced, so a screen
 * that captured `LEVELS` at import time still reads the finished structure. On
 * Node and native the build runs at import, as before; on the web build it runs
 * after the vocabulary chunks arrive, inside `services/content/initContent.ts`,
 * before any route mounts.
 */
export const LEVELS: Level[] = [];

export const ALL_WORDS: VocabWord[] = [];
export const ALL_LESSONS: Lesson[] = [];

export const CURRICULUM_TOTALS = {
  fixture: 0,
  full: 0,
  levels: 0,
  lessons: 0,
  units: 0,
};

// The content module already indexes every entry; these two maps only answer
// structural questions (which level, which lesson), never "does the word exist".
const WORD_LEVEL = new Map<string, LevelCode>();
const LESSON_INDEX = new Map<string, Lesson>();

/**
 * A word's position in the course: level, then lesson, then the order inside
 * the lesson. The review queue breaks a due-date tie with this, never with the
 * word's text or its id.
 */
const CURRICULUM_RANK = new Map<string, number>();

let built = false;

/** True once the course structure exists for a loaded pack. */
export function curriculumIsBuilt(): boolean {
  return built;
}

/**
 * Build the structure from the loaded pack. Idempotent, and a no-op while the
 * pack is still empty — `initContent()` calls it again after the chunks land.
 */
export function buildCurriculum(): void {
  if (built || !vocabularyIsBuilt()) return;
  LEVELS.length = 0;
  ALL_WORDS.length = 0;
  ALL_LESSONS.length = 0;
  WORD_LEVEL.clear();
  LESSON_INDEX.clear();
  CURRICULUM_RANK.clear();

  LEVELS.push(...rawToLevels());
  for (const level of LEVELS) {
    ALL_WORDS.push(...level.words);
    ALL_LESSONS.push(...level.lessons);
    for (const word of level.words) WORD_LEVEL.set(word.id, level.code);
  }
  for (const lesson of ALL_LESSONS) {
    LESSON_INDEX.set(lesson.id, lesson);
    for (const wordId of lesson.wordIds) CURRICULUM_RANK.set(wordId, CURRICULUM_RANK.size);
  }

  CURRICULUM_TOTALS.fixture = ALL_WORDS.length;
  CURRICULUM_TOTALS.full = ALL_WORDS.length;
  CURRICULUM_TOTALS.levels = LEVELS.length;
  CURRICULUM_TOTALS.lessons = ALL_LESSONS.length;
  CURRICULUM_TOTALS.units = LEVELS.reduce((sum, level) => sum + level.units.length, 0);
  built = true;
}

// Node and native: the pack is already in memory, so the structure is too.
if (vocabularyIsBuilt()) buildCurriculum();

/** Structure-era alias: the entry comes from the vocabulary source. */
export function getWord(id: string): VocabWord | undefined {
  return findEntry(id);
}

/** Structure-era alias: the entries come from the vocabulary source, in order. */
export function wordsByIds(ids: readonly string[]): VocabWord[] {
  return entriesByIds(ids);
}

export function getLesson(id: string): Lesson | undefined {
  return LESSON_INDEX.get(id);
}

export function getLevel(code: string): Level | undefined {
  return LEVELS.find((level) => level.code === code);
}

export function levelOfWord(id: string): LevelCode | undefined {
  return WORD_LEVEL.get(id);
}

export function levelIndex(code: LevelCode): number {
  return LEVEL_ORDER.indexOf(code);
}

/**
 * A word's place in the course: 0 for the first word of the first lesson, and
 * larger for every word after it. `null` when the pack does not hold the id, so
 * a stored record for a dropped word still has an answer.
 */
export function curriculumRank(id: string): number | null {
  return CURRICULUM_RANK.get(id) ?? null;
}

/** The palette role a level tone uses; every level reuses an existing colour. */
export function toneForLevel(code: string): Level['tone'] {
  return LEVEL_META[code as LevelCode]?.tone ?? 'primary';
}
