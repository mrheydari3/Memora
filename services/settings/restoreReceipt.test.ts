import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatReceiptDate,
  readBackupExportedAt,
  readRestoreReceipt,
  receiptLines,
  restoreReceiptQuery,
} from './restoreReceipt';

/**
 * A3 — the receipt has to survive the reload it is printed after. These are the
 * three pure steps that make that possible: build the query, read it back, and
 * say it in words.
 */

test('a receipt round-trips through the query string', () => {
  const query = restoreReceiptQuery({
    source: 'backup',
    words: 3102,
    reviews: 4880,
    at: '2026-12-02T18:40:00.000Z',
  });
  assert.match(query, /^restored=backup&/);
  const receipt = readRestoreReceipt(`?${query}`);
  assert.deepEqual(receipt, {
    source: 'backup',
    words: 3102,
    reviews: 4880,
    at: '2026-12-02T18:40:00.000Z',
  });
});

test('no marker and unknown markers draw no receipt', () => {
  assert.equal(readRestoreReceipt(''), null);
  assert.equal(readRestoreReceipt('?tab=data'), null);
  assert.equal(readRestoreReceipt('?restored=maybe'), null);
});

test('counts fall back to zero and a broken date is dropped, not printed', () => {
  const receipt = readRestoreReceipt('?restored=snapshot&words=nine&reviews=-4&at=yesterday');
  assert.deepEqual(receipt, { source: 'snapshot', words: 0, reviews: 0, at: null });
});

test('the letter reads the counts and the backup date', () => {
  const lines = receiptLines({
    source: 'backup',
    words: 1,
    reviews: 2,
    at: '2026-12-02T18:40:00.000Z',
  });
  assert.equal(lines.counts, '1 word · 2 reviews');
  assert.equal(lines.date, `Backup made ${formatReceiptDate('2026-12-02T18:40:00.000Z')}.`);
  assert.match(lines.date ?? '', /^Backup made 2 Dec 2026, \d{2}:\d{2}\.$/);
});

test('a snapshot with no file date says what it is instead of inventing one', () => {
  const lines = receiptLines({ source: 'snapshot', words: 3, reviews: 0, at: null });
  assert.equal(lines.counts, '3 words · 0 reviews');
  assert.equal(lines.date, 'This device’s own snapshot.');
});

test('the backup date comes from the file, and a v3 file has none', () => {
  const v4 = JSON.stringify({ format: 'memora-backup', version: 2, exportedAt: '2026-12-02T18:40:00.000Z' });
  assert.equal(readBackupExportedAt(v4), '2026-12-02T18:40:00.000Z');
  assert.equal(readBackupExportedAt('{"decks":[]}'), null);
  assert.equal(readBackupExportedAt('not json'), null);
  assert.equal(readBackupExportedAt('{"exportedAt":"not a date"}'), null);
});
