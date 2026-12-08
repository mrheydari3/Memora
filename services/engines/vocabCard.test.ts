import assert from 'node:assert/strict';
import { test } from 'node:test';

import { examplesOf, grammarRoleOf } from './vocabCard';
import type { VocabWord } from './types';

/**
 * The adapter between the bundled entry and the card.
 *
 * It must never invent an example, never show more than two, and never hand the
 * renderer a span that does not belong to the sentence it is drawing.
 */

const hello: VocabWord = {
  id: 'en-a1-0003',
  level: 'A1',
  en: 'hello',
  fa: 'سلام',
  example: "Hello, Paul. I haven't seen you for a while!",
};

test('a bundled entry yields one validated example with its own span', () => {
  const examples = examplesOf(hello);
  assert.equal(examples.length, 1);
  assert.equal(examples[0].label, 'Example 01');
  assert.equal(examples[0].text, hello.example);
  assert.deepEqual(examples[0].span, { start: 0, end: 5, role: 'interjection' });
});

test('the badge role comes from the stored metadata', () => {
  assert.equal(grammarRoleOf(hello), 'interjection');
  assert.equal(
    grammarRoleOf({ id: 'en-a1-0031', level: 'A1', en: 'work', fa: 'شغل' }),
    'noun'
  );
});

test('a curated second example is shown, up to two, and duplicates are dropped', () => {
  const word: VocabWord = {
    id: 'en-a1-0031',
    level: 'A1',
    en: 'work',
    fa: 'شغل',
    example: 'What time do you finish work?',
    examples: [
      'What time do you finish work?',
      'They work in a bank.',
      'A third sentence is never shown.',
    ],
  };
  const examples = examplesOf(word);
  assert.equal(examples.length, 2);
  assert.equal(examples[1].label, 'Example 02');
  assert.equal(examples[1].text, 'They work in a bank.');
  // The same headword, two roles: the sentence decides the colour.
  assert.equal(examples[0].span?.role, 'noun');
  assert.equal(examples[1].span?.role, 'verb');
});

test('a word with no example yields no card examples', () => {
  assert.deepEqual(
    examplesOf({ id: 'en-a1-0058', level: 'A1', en: 'brother', fa: 'برادر' }),
    []
  );
});

test('an unrelated word inside another word is never highlighted', () => {
  const examples = examplesOf({
    id: 'x',
    level: 'A1',
    en: 'art',
    fa: 'هنر',
    example: 'We start the engine.',
  });
  assert.equal(examples[0].span, null);
});
