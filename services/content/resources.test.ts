/**
 * The generated content: shape, ids, bytes and hashes.
 *
 * These tests are the gate on the build, not on the app: they build the plan
 * from the real pack and assert what will be served. The id contract is the
 * important one — `en-<level>-<nnnn>`, dense, unique, never renumbered — because
 * those ids are the keys of every learning record in every install.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_ENTRIES, grammarFor } from '../content/vocabulary';
import {
  CARDS_PER_RESOURCE,
  CONTENT_SCHEMA,
  MANIFEST_PATH,
  buildContentPlan,
  deliveredCard,
  sha256Hex,
} from '../../scripts/ace-content.mjs';

function cards() {
  return ALL_ENTRIES.map((entry) => deliveredCard(entry, grammarFor(entry.id)));
}

function plan() {
  return buildContentPlan(cards(), { cardSize: CARDS_PER_RESOURCE });
}

test('every card carries the entry, both examples and the stored spans', () => {
  const built = cards();
  assert.equal(built.length, ALL_ENTRIES.length);
  built.forEach((card, index) => {
    const entry = ALL_ENTRIES[index];
    assert.equal(card.id, entry.id);
    assert.equal(card.en, entry.en);
    assert.equal(card.fa, entry.fa);
    assert.equal(card.examples[0], entry.example, `${card.id} keeps its primary sentence`);
    assert.deepEqual(card.examples.slice(1), entry.examples ?? [], `${card.id} keeps its further sentences`);
    const stored = grammarFor(entry.id)?.spans ?? [];
    assert.deepEqual(
      card.spans,
      card.examples.map((_, spanIndex) => {
        const span = stored[spanIndex];
        return span ? { pos: span.pos, start: span.start, end: span.end } : null;
      }),
      `${card.id} copies its spans, never recomputes them`
    );
  });
});

test('ids are frozen: dense, unique, level-matched, in bundle order', () => {
  const { manifest } = plan();
  assert.deepEqual(
    manifest.levels.map((level) => level.code),
    ['a1', 'a2', 'b1', 'b2', 'c1']
  );
  const all = [];
  for (const level of manifest.levels) {
    const expected = ALL_ENTRIES.filter((entry) => entry.level.toLowerCase() === level.code);
    assert.equal(level.cards, expected.length, `level ${level.code} count`);
    const ids = [];
    for (const resource of level.resources) {
      assert.equal(resource.to - resource.from + 1, resource.cards);
      for (let number = resource.from; number <= resource.to; number += 1) {
        ids.push(`en-${level.code}-${String(number).padStart(4, '0')}`);
      }
    }
    assert.deepEqual(ids, expected.map((entry) => entry.id), `level ${level.code} ids are dense and ordered`);
    assert.equal(level.pack.from, 1);
    assert.equal(level.pack.to, expected.length);
    all.push(...ids);
  }
  assert.equal(new Set(all).size, all.length, 'no id appears twice');
  assert.equal(all.length, ALL_ENTRIES.length);
});

test('the manifest names every file with its real bytes and hash', () => {
  const { manifest, files } = plan();
  assert.equal(manifest.schema, CONTENT_SCHEMA);
  assert.equal(manifest.cardSize, CARDS_PER_RESOURCE);
  assert.match(manifest.pack, /^[a-f0-9]{64}$/);
  const byPath = new Map(files.map((file) => [file.path, file]));
  for (const level of manifest.levels) {
    for (const resource of [...level.resources, level.pack]) {
      const file = byPath.get(resource.path);
      assert.ok(file, `${resource.path} exists in the plan`);
      if (!file) continue;
      assert.equal(resource.bytes, file.bytes);
      assert.equal(resource.sha256, sha256Hex(file.body));
      assert.ok(
        resource.path.endsWith(`${resource.sha256.slice(0, 12)}.json`),
        `${resource.path} is content-addressed`
      );
    }
    assert.equal(level.pack.cards, level.cards);
    assert.equal(
      level.resources.reduce((sum, resource) => sum + resource.cards, 0),
      level.cards
    );
    const largest = Math.max(...level.resources.map((resource) => resource.cards));
    assert.ok(largest <= CARDS_PER_RESOURCE);
  }
  assert.ok(byPath.has(MANIFEST_PATH));
});

test('a resource stays inside the requested cart size and is lesson aligned', () => {
  const { manifest } = plan();
  for (const level of manifest.levels) {
    for (const resource of level.resources) {
      assert.ok(resource.cards <= CARDS_PER_RESOURCE);
      // Two lessons of twelve: the start of a resource is a lesson boundary.
      assert.equal((resource.from - 1) % 12, 0, `${resource.path} starts on a lesson boundary`);
    }
  }
});

test('the same content always produces the same bytes and paths', () => {
  const first = plan();
  const second = plan();
  assert.equal(first.manifest.pack, second.manifest.pack);
  assert.deepEqual(
    first.files.map((file) => `${file.path}:${file.sha256}`),
    second.files.map((file) => `${file.path}:${file.sha256}`)
  );
});

test('a content change moves the path, so an old file cannot collide', () => {
  const base = plan();
  const edited = cards();
  edited[0] = { ...edited[0], examples: ['A different first sentence.', ...edited[0].examples.slice(1)] };
  const changed = buildContentPlan(edited, { cardSize: CARDS_PER_RESOURCE });
  const baseFirst = base.manifest.levels[0].resources[0];
  const changedFirst = changed.manifest.levels[0].resources[0];
  assert.notEqual(baseFirst.path, changedFirst.path, 'the file name changes with the content');
  assert.notEqual(baseFirst.sha256, changedFirst.sha256);
  assert.notEqual(base.manifest.pack, changed.manifest.pack);
  // The other levels are untouched, so their files keep their hashes.
  assert.deepEqual(changed.manifest.levels[1].resources, base.manifest.levels[1].resources);
});

test('a gap or a duplicate in the id space stops the build', () => {
  const withGap = cards().filter((card) => card.id !== 'en-a1-0003');
  assert.throws(() => buildContentPlan(withGap), /not dense/);

  const duplicated = cards();
  duplicated[1] = { ...duplicated[1], id: duplicated[0].id };
  assert.throws(() => buildContentPlan(duplicated), /not dense|duplicate/);

  const foreign = cards();
  foreign[0] = { ...foreign[0], id: 'card-1' };
  assert.throws(() => buildContentPlan(foreign), /does not match/);
});
