/**
 * The span codec's own contract.
 *
 * `data/englishVocab/grammar.ts` ships the spans in a packed string form, so the
 * exact row the card reads is now produced by `decodeGrammar` rather than typed
 * out by the generator. This file guards the codec itself:
 *
 *   - every role the grammar engine can return has exactly one letter, and no
 *     two roles share one;
 *   - a packed string unpacks to the row its parts name, and packing it again
 *     gives the same string — for the whole shipped pack, not a sample;
 *   - a corrupt token throws instead of shipping a silent default colour;
 *   - a card with no span decodes to no spans, not to a made-up one;
 *   - a row carries its spans and nothing else: there is no mirrored copy of
 *     `spans[0]` for a reader to disagree with.
 *
 * The spans themselves are still checked against the sentences by
 * `grammar.test.ts`; this file only proves the format carries them without loss.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ENGLISH_GRAMMAR } from './grammar';
import { ROLE_CODES, decodeGrammar, encodeGrammar, encodeLevel } from './grammarPack';
import { GRAMMAR_ROLES } from '../../services/engines/grammar';

test('every grammar role has one letter and no letter is shared', () => {
  assert.deepEqual(
    Object.keys(ROLE_CODES).sort(),
    [...GRAMMAR_ROLES].sort(),
    'the code table must cover exactly the roles the engine can return'
  );
  const codes = Object.values(ROLE_CODES);
  assert.equal(new Set(codes).size, codes.length, 'two roles share a code');
  for (const code of codes) assert.match(code, /^[a-z]$/);
});

test('a packed string unpacks to the spans it names', () => {
  assert.deepEqual(decodeGrammar('n46,49 v0,3'), {
    spans: [
      { pos: 'noun', start: 46, end: 49 },
      { pos: 'verb', start: 0, end: 3 },
    ],
  });
  assert.deepEqual(decodeGrammar('e6,7'), {
    spans: [{ pos: 'determiner', start: 6, end: 7 }],
  });
});

test('a card with no span decodes to no spans', () => {
  assert.deepEqual(decodeGrammar(''), { spans: [] });
  assert.deepEqual(decodeGrammar('   '), { spans: [] });
});

test('a corrupt token throws instead of defaulting a colour', () => {
  assert.throws(() => decodeGrammar('z1,2'), /unknown role code/);
  assert.throws(() => decodeGrammar('n1'), /bad range/);
  assert.throws(() => decodeGrammar('n5,5'), /bad range/);
  assert.throws(() => decodeGrammar('n2,1'), /bad range/);
});

test('every shipped entry survives pack, unpack and pack again', () => {
  const rows = Object.values(ENGLISH_GRAMMAR);
  assert.equal(rows.length, 5746);
  for (const row of rows) {
    assert.deepEqual(Object.keys(row), ['spans'], 'a row is its spans, and nothing else');
    const packed = encodeGrammar(row);
    assert.equal(decodeGrammar(packed).spans.length, 2, packed);
    assert.deepEqual(decodeGrammar(packed), row, packed);
    assert.equal(encodeGrammar(decodeGrammar(packed)), packed, packed);
  }
});

test('a packed level keeps its order and its boundaries', () => {
  const level = Object.keys(ENGLISH_GRAMMAR)
    .filter((id) => id.startsWith('en-a1-'))
    .map((id) => ENGLISH_GRAMMAR[id]);
  const packed = encodeLevel(level);
  const tokens = packed.split('|');
  assert.equal(tokens.length, 929);
  assert.equal(tokens[0], 'e6,7 e7,8');
  assert.deepEqual(decodeGrammar(tokens[0]), ENGLISH_GRAMMAR['en-a1-0001']);
  const last = tokens.at(-1);
  assert.ok(last);
  assert.deepEqual(decodeGrammar(last), ENGLISH_GRAMMAR['en-a1-0929']);
});
