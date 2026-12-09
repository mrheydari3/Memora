/**
 * R5 — the vocabulary freeze.
 *
 * Two fingerprints, both computed from the composed pack at import time:
 *
 * - the id fingerprint pins every `id:level` pair in curriculum order, so a
 *   changed id, a swapped id or a card that moves level fails here;
 * - the pack hash is the same SHA-256 the resource build writes into
 *   `/content/v2/manifest.json`, so the composed cards equal the shipped pack
 *   byte-for-byte.
 *
 * Update a constant only with a new, deliberate content release, never to make a
 * failing change pass. The id rule itself is in `docs/vocab/07-final-record.md`.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { ALL_ENTRIES, LEVEL_CODES, grammarFor } from '../../services/content/vocabulary';
import { CURRICULUM_TOTALS } from '../../services/engines/curriculum';
import { CARDS_PER_RESOURCE, buildContentPlan, deliveredCard } from '../../scripts/ace-content.mjs';

/** SHA-256 of `id:level` for every entry, in curriculum order, joined by `\n`. */
const FROZEN_ID_DIGEST = '7b64c35e51f1c22aa6f92b24857914e56049e30cf837964db0f80ec6823b33ab';

/** The pack hash shipped in `/content/v2/manifest.json` at the R5 freeze. */
const FROZEN_PACK_HASH = 'c46a69e23924663df09edaa70b8ad9873d190b271c77996980003e3d97fa7203';

const FROZEN_COUNTS: Record<string, number> = {
  A1: 929,
  A2: 884,
  B1: 856,
  B2: 1536,
  C1: 1541,
};

test('the frozen id space is exactly the one shipped at R5', () => {
  assert.equal(ALL_ENTRIES.length, 5746);
  assert.deepEqual(
    LEVEL_CODES.map((code) => [code, ALL_ENTRIES.filter((entry) => entry.level === code).length]),
    Object.entries(FROZEN_COUNTS)
  );
  assert.equal(ALL_ENTRIES[0].id, 'en-a1-0001');
  assert.equal(ALL_ENTRIES.at(-1)?.id, 'en-c1-1541');
  for (const entry of ALL_ENTRIES) {
    assert.match(entry.id, /^en-(a1|a2|b1|b2|c1)-\d{4}$/, `${entry.id} is not an id`);
    assert.equal(entry.id.split('-')[1].toUpperCase(), entry.level, `${entry.id} moved level`);
  }
  const digest = createHash('sha256')
    .update(ALL_ENTRIES.map((entry) => `${entry.id}:${entry.level}`).join('\n'))
    .digest('hex');
  assert.equal(digest, FROZEN_ID_DIGEST, 'an id changed or a card moved level');
  assert.equal(CURRICULUM_TOTALS.lessons, 481);
  assert.equal(CURRICULUM_TOTALS.units, 122);
});

test('the composed pack is byte-for-byte the shipped pack', () => {
  const cards = ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id)));
  const plan = buildContentPlan(cards, { cardSize: CARDS_PER_RESOURCE });
  assert.equal(plan.manifest.pack, FROZEN_PACK_HASH);
  assert.equal(plan.manifest.schema, 2);
  assert.deepEqual(
    plan.manifest.levels.map((level) => [level.code.toUpperCase(), level.cards]),
    Object.entries(FROZEN_COUNTS)
  );
});
