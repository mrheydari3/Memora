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

test('the full pack is five CEFR levels and 6,080 words', () => {
  assert.equal(LEVELS.length, 5);
  assert.deepEqual(
    LEVELS.map((level) => level.code),
    ['A1', 'A2', 'B1', 'B2', 'C1']
  );
  assert.deepEqual(
    LEVELS.map((level) => level.words.length),
    [586, 884, 1452, 1903, 1255]
  );
  assert.equal(ALL_WORDS.length, 6080);
  assert.equal(CURRICULUM_TOTALS.full, 6080);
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
  assert.equal(ids.size, 6080);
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

test('the 6,080-word pack is 508 lessons and 130 units of four', () => {
  assert.equal(ALL_LESSONS.length, 508);
  assert.equal(CURRICULUM_TOTALS.lessons, 508);
  assert.equal(CURRICULUM_TOTALS.units, 130);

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
