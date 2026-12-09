/**
 * The European spelling layer's own contract.
 *
 * The rule is British-based European English, in the European Commission's house
 * style: `-our`, `-re`, `-ise`, `-yse`, doubled `l`, `licence` the noun. The
 * American form is allowed to exist in the data as a recorded variant, but it
 * may not appear on a card.
 *
 * These checks hold for all 6,080 cards, not for the ones the layer mentions, so
 * a new sentence that slips into American spelling fails here before it ships.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ENGLISH_CARD_COUNT, ENGLISH_LEVELS } from './index';
import { SPELLING_PATCHES } from './spelling/patch';
import { ALLOWED_AMERICAN, findAmericanForms, isEuropeanSpelling } from './spelling/rules';

type Entry = {
  id: string;
  level: string;
  front: string;
  back: string;
  example?: string;
  examples?: string[];
  variants?: string[];
};

const ALL: Entry[] = ENGLISH_LEVELS.flatMap((level) => level.words as Entry[]);
const sentencesOf = (entry: Entry): string[] =>
  [entry.example, ...(entry.examples ?? [])].filter(
    (text): text is string => typeof text === 'string' && text.trim().length > 0
  );

test('no card carries an American spelling in its headword or sentences', () => {
  const bad: string[] = [];
  for (const entry of ALL) {
    if (!isEuropeanSpelling(entry.front)) {
      bad.push(`${entry.id} front: ${findAmericanForms(entry.front).join(', ')}`);
    }
    for (const sentence of sentencesOf(entry)) {
      const forms = findAmericanForms(sentence);
      if (forms.length > 0) bad.push(`${entry.id} sentence: ${forms.join(', ')} — ${sentence}`);
    }
  }
  assert.deepEqual(bad, []);
});

test('the only American forms left are the computing exceptions the guide allows', () => {
  const text = ALL.flatMap((entry) => [entry.front, ...sentencesOf(entry)]).join('\n');
  for (const allowed of ALLOWED_AMERICAN) {
    if (!new RegExp(`\\b${allowed}\\b`, 'i').test(text)) continue;
    // `program` and `disk` are normal British usage in IT, so they stay.
    assert.equal(isEuropeanSpelling(allowed), true, `${allowed} must not be in the rule table`);
  }
  assert.deepEqual(ALLOWED_AMERICAN, ['program', 'disk']);
});

test('every patch is applied, changes the headword, and records its variant', () => {
  const byId = new Map(ALL.map((entry) => [entry.id, entry]));
  const problems: string[] = [];
  for (const [id, patch] of Object.entries(SPELLING_PATCHES)) {
    const entry = byId.get(id);
    if (!entry) {
      problems.push(`${id} patches a card that is not in the pack`);
      continue;
    }
    if (patch.headword) {
      assert.equal(entry.front, patch.headword, `${id} front was not applied`);
      assert.ok(patch.variants && patch.variants.length > 0, `${id} changes the front but records no variant`);
      for (const variant of patch.variants ?? []) {
        const asWord = new RegExp(`(?<![A-Za-z])${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i');
        assert.ok(!asWord.test(entry.front), `${id} still carries ${variant} in its front`);
        for (const sentence of sentencesOf(entry)) {
          assert.ok(
            !new RegExp(`(?<![A-Za-z])${variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![A-Za-z])`, 'i').test(sentence),
            `${id} still carries ${variant} in a sentence`
          );
        }
      }
    }
    if (patch.examples) {
      assert.equal(patch.examples.length, 2, `${id} must supply both sentences`);
      assert.deepEqual(sentencesOf(entry), patch.examples, `${id} sentences were not applied`);
    }
  }
  assert.deepEqual(problems, []);
});

test('every card still carries its level and exactly two sentences', () => {
  assert.equal(ALL.length, ENGLISH_CARD_COUNT);
  for (const entry of ALL) {
    assert.ok(['a1', 'a2', 'b1', 'b2', 'c1'].includes(entry.level), `${entry.id} has a level`);
    assert.equal(sentencesOf(entry).length, 2, `${entry.id} does not carry two sentences`);
  }
});
