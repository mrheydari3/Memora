/**
 * Bytes one answer writes at full curriculum size.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/measure-answer-bytes.mjs
 *
 * Seeds the 6,080-word, 18,250-review history the batch 9 report is measured
 * on, saves one answer, and reports what the storage layer actually wrote:
 * total bytes, chunk bytes, root bytes and how many chunk values were written.
 * The same script runs against an older commit's worktree to give the "before".
 */
import { ALL_WORDS } from '../services/engines/curriculum';
import { saveLearningStateToStorage } from '../services/storage/persistence';
import { V4_ROOT_KEY } from '../services/storage/migrate';
import { stateWith } from '../services/storage/testSupport/fixtures';
import { createInterleavingStorage } from '../services/storage/testSupport/interleaving';

const storage = createInterleavingStorage();
const state = stateWith(ALL_WORDS.length, 18_250);
const seeded = await saveLearningStateToStorage(state, storage);
if (!seeded.ok) {
  console.error('seed failed', seeded.error);
  process.exit(1);
}
const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}');

const word = ALL_WORDS[3];
const due = new Date('2026-12-06T09:00:00.000Z').toISOString();
const answer = {
  ...state,
  memory: {
    ...state.memory,
    [word.id]: { ...state.memory[word.id], due, lastReview: due, reps: state.memory[word.id].reps + 1 },
  },
  reviews: [
    ...state.reviews,
    { id: 'answer-measured', wordId: word.id, at: due, rating: 3, correct: true, source: 'review' },
  ],
};

const from = storage.ops.length;
const saved = await saveLearningStateToStorage(answer, storage, root.revision);
const ops = storage.ops.slice(from).filter((op) => op.op === 'set');
const bytes = ops.reduce((sum, op) => sum + (op.value?.length ?? 0), 0);

console.log(
  JSON.stringify(
    {
      ok: saved.ok,
      mode: saved.ok ? saved.mode : seeded.mode,
      historyBytes: JSON.stringify(state).length,
      totalBytesWritten: bytes,
      chunkBytes: saved.ok ? (saved.chunkBytes ?? 0) : 0,
      chunksWritten: saved.ok ? (saved.chunksWritten ?? 0) : ops.length,
      rootPayloadBytes: saved.payloadBytes,
      writes: ops.map((op) => `${op.key.replace(/[a-z0-9]{6}\.[a-z0-9]{6}$/, '<hash>')} ${op.value.length}`),
    },
    null,
    2
  )
);
