/**
 * Backup consistency regression for D-1.4.
 *
 * The export reads the root once and then hydrates its chunks with no revision
 * re-check and no flush. This test pauses the export between two chunk reads,
 * lets another tab complete a chunked save (which deletes the generation the
 * export is holding), then releases it. Against `e71ae3b` the export rejects
 * with a missing-chunk error instead of producing a consistent file or retrying.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { createV4Backup } from './backup';
import { createInterleavingStorage } from './testSupport/interleaving';
import { NOW, foreignChunkedSave, seedChunkedRoot, stateWith } from './testSupport/fixtures';

test('D-1.4 an export taken while another tab saves must not be torn', async () => {
  const base = stateWith(150, 120, { bookmarks: ['base'] });
  const storage = createInterleavingStorage();
  seedChunkedRoot(storage, base, { revision: 4, generation: 'g1' });

  // Pause on the second memory chunk: the root has already been read, so the
  // export is now holding a generation that another tab is about to replace.
  const gate = storage.pauseAtGet((key) => key.endsWith(':m:1'));
  const exporting = createV4Backup({ storage, now: NOW });
  await gate.reached;

  foreignChunkedSave(storage, stateWith(155, 125, { bookmarks: ['other-tab'] }), 5);
  gate.release();

  const backup = await exporting;
  assert.equal(backup.format, 'memora-backup');
  assert.equal(
    backup.root.revision,
    4,
    'an export must describe one consistent revision, not a mixture of two'
  );
  assert.equal(backup.root.learning.reviews.length, 120);
  assert.equal(Object.keys(backup.root.learning.memory).length, 150);
  assert.deepEqual(backup.root.learning.bookmarks, ['base']);
});
