import test from 'node:test';
import assert from 'node:assert/strict';

import { answerMatches, normalizeFa } from './persian';

const EQUAL_PAIRS: [string, string, string][] = [
  ['Arabic yeh', 'علي', 'علی'],
  ['Alef maksura', 'مصطفى', 'مصطفی'],
  ['Arabic kaf', 'كتاب', 'کتاب'],
  ['Alef with hamza above', 'أب', 'اب'],
  ['Alef with hamza below', 'إسلام', 'اسلام'],
  ['Alef with madda', 'آب', 'اب'],
  ['Ta marbuta', 'مدرسة', 'مدرسه'],
  ['Heh with yeh', 'خانۀ', 'خانه'],
  ['ZWNJ before plural', 'کارت‌ها', 'کارتها'],
  ['ZWNJ inside verb', 'می‌روم', 'میروم'],
  ['Tatweel', 'كــتاب', 'کتاب'],
  ['Arabic-Indic digits', '١٢٣', '123'],
  ['Persian digits', '۱۲۳', '123'],
  ['Harakat and shadda', 'كَتَبَ', 'کتب'],
  ['Superscript alef', 'هٰذا', 'هذا'],
];

test('Persian comparison folds every Arabic-keyboard variant to one key', () => {
  for (const [label, arabic, persian] of EQUAL_PAIRS) {
    assert.equal(normalizeFa(arabic), normalizeFa(persian), label);
    assert.equal(answerMatches(arabic, persian), true, label);
    assert.equal(answerMatches(persian, arabic), true, label);
  }
});

test('Persian comparison keeps genuinely different words different', () => {
  const DIFFERENT: [string, string, string][] = [
    ['different vowels', 'کتاب', 'کتب'],
    ['gaf versus kaf', 'گل', 'کل'],
    ['pe versus be', 'پدر', 'بدر'],
    ['zhe versus ze', 'ژاله', 'زاله'],
    ['different word', 'سلام', 'سلیم'],
    ['ayn versus ghayn', 'علی', 'غلی'],
    ['heh versus hah', 'مهر', 'محر'],
    ['different digits', '123', '124'],
    ['singular versus plural', 'کارت', 'کارتها'],
    ['English words', 'cat', 'cut'],
  ];
  for (const [label, left, right] of DIFFERENT) {
    assert.notEqual(normalizeFa(left), normalizeFa(right), label);
    assert.equal(answerMatches(left, right), false, label);
  }
});

test('an Arabic-keyboard answer is marked correct against Persian curriculum text', () => {
  assert.equal(answerMatches('كتاب', 'کتاب'), true);
  assert.equal(answerMatches('علي', 'علی'), true);
  assert.equal(answerMatches('مصطفى', 'مصطفی'), true);
  assert.equal(answerMatches('مدرسة', 'مدرسه'), true);
  assert.equal(answerMatches('كــتاب', 'کتاب'), true);
  assert.equal(answerMatches('كتاب', 'کتب'), false);
});
