import test from 'node:test';
import assert from 'node:assert/strict';

import {
  ALL_LESSONS,
  ALL_WORDS,
  CURRICULUM_TOTALS,
  LEVELS,
  WORDS_PER_LESSON,
  getLesson,
  getWord,
  levelOfWord,
} from './curriculum';

test('the full pack is five CEFR levels and 5,746 words', () => {
  assert.equal(LEVELS.length, 5);
  assert.deepEqual(
    LEVELS.map((level) => level.code),
    ['A1', 'A2', 'B1', 'B2', 'C1']
  );
  assert.deepEqual(
    LEVELS.map((level) => level.words.length),
    [929, 884, 856, 1536, 1541]
  );
  assert.equal(ALL_WORDS.length, 5746);
  assert.equal(CURRICULUM_TOTALS.full, 5746);
  assert.equal(CURRICULUM_TOTALS.levels, 5);
});

test('word ids are unique and every word is reachable', () => {
  const ids = new Set<string>();
  for (const word of ALL_WORDS) {
    assert.equal(ids.has(word.id), false, `duplicate word id ${word.id}`);
    ids.add(word.id);
    assert.ok(word.en.length > 0, `empty headword ${word.id}`);
    assert.ok(word.fa.length > 0, `empty gloss ${word.id}`);
    assert.equal(getWord(word.id)?.id, word.id);
    assert.ok(levelOfWord(word.id), `${word.id} has no level`);
  }
  assert.equal(ids.size, 5746);
});

test('lessons hold at most 12 words and every word sits in exactly one lesson', () => {
  const seen = new Map<string, string>();
  for (const lesson of ALL_LESSONS) {
    assert.ok(lesson.wordIds.length > 0);
    assert.ok(lesson.wordIds.length <= WORDS_PER_LESSON, `${lesson.id} is oversized`);
    for (const wordId of lesson.wordIds) {
      assert.equal(seen.has(wordId), false, `${wordId} appears in two lessons`);
      assert.ok(getWord(wordId), `${lesson.id} references an unknown word`);
      seen.set(wordId, lesson.id);
    }
    assert.equal(getLesson(lesson.id)?.id, lesson.id);
  }
  assert.equal(seen.size, ALL_WORDS.length);
});

test('the 5,746-word pack is 481 lessons and 122 units of four', () => {
  assert.equal(ALL_LESSONS.length, 481);
  assert.equal(CURRICULUM_TOTALS.lessons, 481);
  assert.equal(CURRICULUM_TOTALS.units, 122);

  for (const level of LEVELS) {
    for (const unit of level.units) {
      assert.ok(unit.lessons.length >= 1 && unit.lessons.length <= 4);
      for (const lesson of unit.lessons) assert.equal(lesson.unitId, unit.id);
    }
  }
});

test('every word carries its own level and stable id', () => {
  for (const level of LEVELS) {
    for (const word of level.words) {
      assert.equal(word.level, level.code, `${word.id} has the wrong level`);
      assert.match(word.id, new RegExp(`^en-${level.code.toLowerCase()}-\\d{4}$`));
    }
  }
});

test('only a level tail may hold fewer than twelve words', () => {
  for (const level of LEVELS) {
    const short = level.lessons.filter((lesson) => lesson.wordIds.length < WORDS_PER_LESSON);
    assert.ok(short.length <= 1, `${level.code} has more than one short lesson`);
    if (short.length === 1) {
      assert.equal(level.lessons[level.lessons.length - 1].id, short[0].id);
    }
  }
});

test('a level opens with a spread of starting letters, not one letter twelve times', () => {
  // The pack is filed alphabetically and its ids were minted from the text, so a
  // lesson cut straight from the pack was twelve words on the same letter: a
  // fresh device met 51 A1 words beginning with "a" before its first "b".
  for (const level of LEVELS) {
    const first = level.lessons[0];
    assert.ok(first, `${level.code} has a first lesson`);
    const letters = new Set(first.wordIds.map((id) => (getWord(id)?.en ?? ' ').charAt(0).toLowerCase()));
    assert.ok(letters.size >= 6, `${level.code} lesson 1 holds ${letters.size} starting letters`);
  }
  const a1First = new Set(
    LEVELS[0].lessons[0].wordIds.map((id) => (getWord(id)?.en ?? ' ').charAt(0).toLowerCase())
  );
  assert.ok(a1First.size > 1, 'A1 lesson 1 is not only "a"');
});

test('the teaching order changes the lessons only: every word keeps its id and its place in the pack', () => {
  // The fix is an order, not a rewrite: the same 5,746 words, the same ids, the
  // same one-lesson-per-word rule, and `level.words` still the pack order the
  // dictionary and every stored record read.
  for (const level of LEVELS) {
    const packIds = level.words.map((word) => word.id);
    const lessonIds = level.lessons.flatMap((lesson) => lesson.wordIds);
    assert.deepEqual([...lessonIds].sort(), [...packIds].sort(), `${level.code} keeps every word`);
    assert.equal(new Set(lessonIds).size, packIds.length, `${level.code} has no duplicate word`);
    assert.deepEqual(
      packIds,
      [...packIds].sort(),
      `${level.code} pack order is unchanged, so the dictionary reads as before`
    );
  }
  // And the lessons are no longer alphabetical slices: A1's first lesson is not
  // the pack's first twelve words, which is the whole point.
  const a1 = LEVELS[0];
  const packFirstLesson = a1.words.slice(0, WORDS_PER_LESSON).map((word) => word.id);
  assert.notDeepEqual(a1.lessons[0].wordIds, packFirstLesson);
});
