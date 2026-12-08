/**
 * Curriculum engine — production adapter.
 *
 * The prototype's engine, minus its JSON fixture: this reads the bundled
 * b-amooz CEFR pack directly (`data/englishVocab/*`), so there is one word list
 * in the app rather than a second copy that can drift.
 *
 * Structure is the approved one: Level → Unit → Lesson → Word, with lessons
 * fixed at 12 words and units at four lessons. Lessons are sequential rather
 * than themed because the data carries no verified topic metadata; inventing
 * one would be fabrication.
 *
 * Counts come from the data, never from a constant: the full pack is 6,080
 * words, which is 508 lessons and 130 units across five levels. A level's tail
 * lesson may hold fewer than 12 words.
 */

import { a1Vocab } from '../../data/englishVocab/a1';
import { a2Vocab } from '../../data/englishVocab/a2';
import { b1Vocab } from '../../data/englishVocab/b1';
import { b2Vocab } from '../../data/englishVocab/b2';
import { c1Vocab } from '../../data/englishVocab/c1';
import type { LevelCode, VocabWord } from './types';

export const WORDS_PER_LESSON = 12;
export const LESSONS_PER_UNIT = 4;

type RawWord = { id: string; front: string; back: string; example?: string; examples?: string[] };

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

const RAW: Array<{ code: LevelCode; words: RawWord[] }> = [
  { code: 'A1', words: a1Vocab },
  { code: 'A2', words: a2Vocab },
  { code: 'B1', words: b1Vocab },
  { code: 'B2', words: b2Vocab },
  { code: 'C1', words: c1Vocab },
];

function toWord(entry: RawWord, level: LevelCode): VocabWord {
  return {
    id: entry.id,
    level,
    en: entry.front,
    fa: entry.back,
    ...(entry.example ? { example: entry.example } : {}),
    ...(entry.examples && entry.examples.length > 0 ? { examples: entry.examples } : {}),
  };
}

function buildLevel(code: LevelCode, rawWords: RawWord[]): Level {
  const meta = LEVEL_META[code];
  const words = rawWords.map((entry) => toWord(entry, code));
  const lessons: Lesson[] = [];

  for (let start = 0; start < words.length; start += WORDS_PER_LESSON) {
    const slice = words.slice(start, start + WORDS_PER_LESSON);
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

export const LEVELS: Level[] = rawToLevels();

function rawToLevels(): Level[] {
  return LEVEL_ORDER.map((code) => {
    const entry = RAW.find((level) => level.code === code);
    if (!entry) throw new Error(`Curriculum pack is missing level ${code}`);
    return buildLevel(code, entry.words);
  });
}

export const ALL_WORDS: VocabWord[] = LEVELS.flatMap((level) => level.words);
export const ALL_LESSONS: Lesson[] = LEVELS.flatMap((level) => level.lessons);

export const CURRICULUM_TOTALS = {
  fixture: ALL_WORDS.length,
  full: ALL_WORDS.length,
  levels: LEVELS.length,
  lessons: ALL_LESSONS.length,
  units: LEVELS.reduce((sum, level) => sum + level.units.length, 0),
};

const WORD_INDEX = new Map<string, VocabWord>();
const WORD_LEVEL = new Map<string, LevelCode>();
for (const level of LEVELS) {
  for (const word of level.words) {
    WORD_INDEX.set(word.id, word);
    WORD_LEVEL.set(word.id, level.code);
  }
}

const LESSON_INDEX = new Map<string, Lesson>();
for (const lesson of ALL_LESSONS) LESSON_INDEX.set(lesson.id, lesson);

export function getWord(id: string): VocabWord | undefined {
  return WORD_INDEX.get(id);
}

export function wordsByIds(ids: readonly string[]): VocabWord[] {
  return ids
    .map((id) => WORD_INDEX.get(id))
    .filter((word): word is VocabWord => Boolean(word));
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

/** The palette role a level tone uses; every level reuses an existing colour. */
export function toneForLevel(code: string): Level['tone'] {
  return LEVEL_META[code as LevelCode]?.tone ?? 'primary';
}
