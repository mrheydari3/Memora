import test from 'node:test';
import assert from 'node:assert/strict';

import { createSerialQueue } from './serialQueue';

test('a later settings write starts only after the previous write settles', async () => {
  const queue = createSerialQueue();
  const events: string[] = [];
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const first = queue(async () => {
    events.push('start-1');
    await gate;
    events.push('end-1');
  });
  const second = queue(async () => {
    events.push('start-2');
    events.push('end-2');
  });

  await Promise.resolve();
  assert.deepEqual(events, ['start-1']);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['start-1', 'end-1', 'start-2', 'end-2']);
});

test('a failed write does not prevent the next snapshot from being attempted', async () => {
  const queue = createSerialQueue();
  const attempted: number[] = [];
  const failed = queue(async () => {
    attempted.push(1);
    throw new Error('quota');
  });
  const next = queue(async () => {
    attempted.push(2);
  });

  await assert.rejects(() => failed, /quota/);
  await next;
  assert.deepEqual(attempted, [1, 2]);
});
