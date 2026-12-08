import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  analyzeExample,
  candidateRoles,
  findHeadwordSpan,
  headwordRole,
  highlightSegments,
  inflectionsOf,
  tokenize,
} from './grammar';

/**
 * The grammar engine is the only thing allowed to decide which letters in an
 * example are the headword. These tests lock the two ways that decision can go
 * wrong: a mention it fails to find, and a false mention it invents.
 */

test('a regular verb matches every form the sentence may use', () => {
  for (const form of ['work', 'works', 'worked', 'working']) {
    const found = findHeadwordSpan(`They ${form} at the shop.`, 'work');
    assert.ok(found, `"${form}" is a mention of work`);
    assert.equal(found.form, form);
  }
});

test('irregular verbs and participles are not guessed from spelling', () => {
  assert.equal(findHeadwordSpan('She went home early.', 'go')?.form, 'went');
  assert.equal(findHeadwordSpan('He has eaten already.', 'eat')?.form, 'eaten');
  assert.equal(findHeadwordSpan('They bought a car.', 'buy')?.form, 'bought');
  assert.equal(findHeadwordSpan('She is writing a letter.', 'write')?.form, 'writing');
  assert.equal(findHeadwordSpan('I was thinking about it.', 'think')?.form, 'thinking');
});

test('singular and plural nouns, including irregular plurals', () => {
  assert.equal(findHeadwordSpan('One child is here.', 'child')?.form, 'child');
  assert.equal(findHeadwordSpan('Three children are here.', 'child')?.form, 'children');
  assert.equal(findHeadwordSpan('Many people came.', 'people')?.form, 'people');
  assert.equal(findHeadwordSpan('Two knives, please.', 'knife')?.form, 'knives');
});

test('comparative and superlative adjectives', () => {
  assert.equal(findHeadwordSpan('She is younger than me.', 'young')?.form, 'younger');
  assert.equal(findHeadwordSpan('This is the best one.', 'good')?.form, 'best');
  assert.equal(findHeadwordSpan('It is bigger now.', 'big')?.form, 'bigger');
});

test('phrasal and multi-word entries inflect their head, not their tail', () => {
  assert.equal(findHeadwordSpan('Where do you come from?', 'come from')?.form, 'come from');
  assert.equal(findHeadwordSpan('She came from Spain.', 'come from')?.form, 'came from');
  assert.equal(findHeadwordSpan('He looks after his brother.', 'look after')?.form, 'looks after');
});

test('a word that merely contains the letters is never highlighted', () => {
  assert.equal(findHeadwordSpan('We start the engine.', 'art'), null);
  assert.equal(findHeadwordSpan('The class begins.', 'ass'), null);
  assert.equal(findHeadwordSpan('A catalogue of errors.', 'log'), null);
  assert.equal(findHeadwordSpan('He is a teacher.', 'each'), null);
});

test('possessives and contractions still count as the headword', () => {
  assert.equal(findHeadwordSpan("Life's too short.", 'life')?.form, "Life's");
  assert.equal(findHeadwordSpan("He's a friendly dog.", 'he')?.form, "He's");
});

test('capitalisation never matters, but the span keeps the original casing', () => {
  const found = findHeadwordSpan('Work starts at nine.', 'work');
  assert.equal(found?.form, 'Work');
  assert.equal(found?.start, 0);
});

test('tokenizer keeps apostrophes and hyphens inside a word', () => {
  const tokens = tokenize("Don't stop the well-known train.");
  assert.deepEqual(
    tokens.map((token) => token.text),
    ["Don't", 'stop', 'the', 'well-known', 'train']
  );
});

test('the badge names the headword role, and a sentence can change it', () => {
  assert.equal(headwordRole('beautiful'), 'adjective');
  assert.equal(headwordRole('quickly'), 'adverb');
  assert.equal(headwordRole('government'), 'noun');
  assert.equal(headwordRole('she'), 'pronoun');
  assert.equal(headwordRole('under'), 'preposition');
  assert.equal(headwordRole('come from'), 'phrase');

  // Noun in one sentence, verb in the other: each example is coloured by its
  // own role, which is exactly what the card promises.
  const asNoun = analyzeExample('The work is hard.', 'work');
  const asVerb = analyzeExample('They work every day.', 'work');
  assert.equal(asNoun?.role, 'noun');
  assert.equal(asVerb?.role, 'verb');
});

test('candidate roles always include an open class reading', () => {
  const roles = candidateRoles('work');
  assert.ok(roles.includes('noun'));
  assert.ok(roles.includes('verb'));
});

test('inflections never include a form that is another word', () => {
  assert.deepEqual(inflectionsOf('good', 'adjective').slice(0, 1), ['good']);
  assert.ok(inflectionsOf('go', 'verb').includes('went'));
  assert.ok(!inflectionsOf('go', 'verb').includes('gonee'));
});

test('highlight segments add up to the original sentence', () => {
  const text = 'They work at the shop.';
  const analysis = analyzeExample(text, 'work');
  const segments = highlightSegments(text, analysis);
  assert.equal(segments.map((segment) => segment.text).join(''), text);
  assert.equal(segments.filter((segment) => segment.role === 'verb').length, 1);
});

test('an example that never mentions the headword yields no analysis', () => {
  assert.equal(analyzeExample('Good afternoon, Mr. Dawson.', 'evening'), null);
});
