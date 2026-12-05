/**
 * The fixed curriculum, built from the extracted production vocabulary.
 *
 * Structure (see docs/architecture.md §Curriculum Engine):
 *   Level → Unit → Lesson → VocabWord
 *
 * The bundled dataset carries no verified topic metadata, so lessons are
 * transparently sequential — "Lesson 3 · words 25–36" — instead of inventing
 * categories like "Travel" that the data cannot support. The full curriculum is
 * 6,080 words; the prototype fixture carries a deterministic 720-word slice.
 */

import raw from '../data/vocabulary.json';
import type { LevelCode, VocabWord } from './types';

export const WORDS_PER_LESSON = 12;
export const LESSONS_PER_UNIT = 4;

type RawLevel = {
  code: LevelCode;
  source: string;
  totalAvailable: number;
  fixtureCount: number;
  words: VocabWord[];
};

export type Level = {
  code: LevelCode;
  /** CEFR descriptor shown under the level code. */
  name: string;
  /** Short line for the level card. */
  blurb: string;
  /** CSS token name for the level tone; every level reuses a palette colour. */
  tone: 'success' | 'info' | 'primary' | 'secondary' | 'warning';
  words: VocabWord[];
  totalAvailable: number;
  lessons: Lesson[];
  units: Unit[];
  fixtureCount: number;
  totalWords: number;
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
  A1: {
    name: 'Beginner',
    blurb: 'Everyday words and the first things you say.',
    tone: 'success',
  },
  A2: {
    name: 'Elementary',
    blurb: 'Daily life, travel, work and simple opinions.',
    tone: 'info',
  },
  B1: {
    name: 'Intermediate',
    blurb: 'Longer conversations and familiar topics in depth.',
    tone: 'primary',
  },
  B2: {
    name: 'Upper Intermediate',
    blurb: 'Abstract ideas, argument and precise wording.',
    tone: 'secondary',
  },
  C1: {
    name: 'Advanced',
    blurb: 'Nuanced, idiomatic and academic English.',
    tone: 'warning',
  },
};

const LEVEL_ORDER: LevelCode[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

function buildLevel(entry: RawLevel): Level {
  const meta = LEVEL_META[entry.code];
  const words = entry.words;
  const lessons: Lesson[] = [];

  for (let start = 0; start < words.length; start += WORDS_PER_LESSON) {
    const slice = words.slice(start, start + WORDS_PER_LESSON);
    const index = lessons.length + 1;
    const unitIndex = Math.floor((index - 1) / LESSONS_PER_UNIT) + 1;
    const pad = String(index).padStart(2, '0');
    lessons.push({
      id: `l-${entry.code.toLowerCase()}-${pad}`,
      level: entry.code,
      unitId: `u-${entry.code.toLowerCase()}-${unitIndex}`,
      index,
      name: `Lesson ${index}`,
      range: `${start + 1}–${start + slice.length}`,
      wordIds: slice.map((word) => word.id),
    });
  }

  const units: Unit[] = [];
  for (let i = 0; i < lessons.length; i += LESSONS_PER_UNIT) {
    const group = lessons.slice(i, i + LESSONS_PER_UNIT);
    const unitIndex = units.length + 1;
    units.push({
      id: `u-${entry.code.toLowerCase()}-${unitIndex}`,
      level: entry.code,
      index: unitIndex,
      name: `Unit ${unitIndex}`,
      range: `Lessons ${group[0].index}–${group[group.length - 1].index}`,
      lessons: group,
    });
  }

  return {
    code: entry.code,
    name: meta.name,
    blurb: meta.blurb,
    tone: meta.tone,
    words,
    totalAvailable: entry.totalAvailable,
    fixtureCount: entry.fixtureCount,
    totalWords: words.length,
    lessons,
    units,
  };
}

export const LEVELS: Level[] = LEVEL_ORDER.map((code) => {
  const entry = (raw.levels as RawLevel[]).find((level) => level.code === code);
  if (!entry) throw new Error(`Curriculum fixture is missing level ${code}`);
  return buildLevel(entry);
});

export const CURRICULUM_TOTALS = {
  /** Words actually bundled in the prototype fixture. */
  fixture: raw.fixtureTotal,
  /** Words in the full bundled curriculum (verified from data/englishVocab). */
  full: raw.totalAvailable,
  levels: LEVELS.length,
  lessons: LEVELS.reduce((sum, level) => sum + level.lessons.length, 0),
  generatedAt: raw.generatedAt,
  source: raw.source,
};

export const ALL_LESSONS: Lesson[] = LEVELS.flatMap((level) => level.lessons);

const WORD_INDEX = new Map<string, VocabWord>();
for (const level of LEVELS) {
  for (const word of level.words) WORD_INDEX.set(word.id, word);
}

const WORD_LEVEL = new Map<string, LevelCode>();
for (const level of LEVELS) {
  for (const word of level.words) WORD_LEVEL.set(word.id, level.code);
}

const LESSON_INDEX = new Map<string, Lesson>();
for (const lesson of ALL_LESSONS) LESSON_INDEX.set(lesson.id, lesson);

export function getWord(id: string): VocabWord | undefined {
  return WORD_INDEX.get(id);
}

export function wordsByIds(ids: readonly string[]): VocabWord[] {
  return ids.map((id) => WORD_INDEX.get(id)).filter((word): word is VocabWord => Boolean(word));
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

/** Every word in the fixture, for the dictionary and distractor pools. */
export const ALL_WORDS: VocabWord[] = LEVELS.flatMap((level) => level.words);
