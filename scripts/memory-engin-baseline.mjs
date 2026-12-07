/**
 * Memory Engin 7.0 — Phase 0 storage baseline.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/memory-engin-baseline.mjs
 *   node --import ./scripts/ts-resolve.mjs scripts/memory-engin-baseline.mjs --out=docs/memory-engin/phase-0/baselines/storage-baseline.json
 *
 * Measures the storage root the app writes today, at sizes the programme cares
 * about, through the real save path (`saveLearningStateToStorage`) rather than
 * a hand-built approximation of it:
 *
 *   worst   6,080 words, 18,250 reviews over five years, 1,825 study days,
 *           2,000 practice results, all 508 lessons completed
 *   scale   the same shape at 500 / 1,000 / 2,000 / 4,000 / 6,080 words, so the
 *           growth curve of a save is visible instead of guessed
 *
 * For each size it reports the total stored bytes (UTF-8 key + value, which is
 * what the quota counts), the key and chunk counts, the root payload, and what
 * one answer writes. Nothing here asserts: it records.
 *
 * The clock is fixed, so two runs of the same commit produce the same record
 * bytes; only `updatedAt`/`writerId` inside the root move, and those are
 * reported separately rather than folded into the totals.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { ALL_LESSONS, ALL_WORDS } from '../services/engines/curriculum';
import {
  PROGRESS_CHUNK_SIZE,
  ROOT_MONOLITH_LIMIT_BYTES,
  hydrateLearningState,
  resetLearningSaveBackoff,
  rootToken,
  saveLearningStateToStorage,
} from '../services/storage/persistence';
import { V4_ROOT_KEY } from '../services/storage/migrate';

const args = process.argv.slice(2);
const arg = (name, fallback) =>
  args.find((entry) => entry.startsWith(`--${name}=`))?.split('=').slice(1).join('=') ?? fallback;

const OUT = arg('out', 'docs/memory-engin/phase-0/baselines/storage-baseline.json');
const NOW = new Date(arg('now', '2026-12-06T12:00:00.000Z'));
const DAY = 86_400_000;
const WRITER = 'phase0-baseline';

/* --------------------------------------------------------------- the state */

function memoryRecord(index, now, overrides = {}) {
  const introduced = now - ((index * 37) % 900) * DAY;
  const due = now + (((index % 41) - 10) * DAY);
  return {
    due: new Date(due).toISOString(),
    stability: 4.2 + (index % 300) / 10,
    difficulty: 4 + (index % 60) / 10,
    elapsedDays: 1 + (index % 30),
    scheduledDays: 1 + (index % 120),
    reps: 3 + (index % 9),
    lapses: index % 3,
    state: overrides.state ?? ['Learning', 'Review', 'Relearning', 'Review'][index % 4],
    lastReview: new Date(introduced).toISOString(),
    learningSteps: index % 2,
    exposures: 6 + (index % 11),
    correct: 4 + (index % 7),
    wrong: index % 4,
    introducedAt: new Date(introduced).toISOString(),
    lastRating: 1 + (index % 4),
  };
}

function reviewEvent(index, wordId, at) {
  return {
    id: `review-${index}`,
    wordId,
    at: new Date(at).toISOString(),
    rating: 1 + (index % 4),
    // A realistic accuracy, not a perfect one: `correct` is stored per row.
    correct: index % 11 !== 0,
    source: 'review',
  };
}

function studyEntry(at, items) {
  return { at: new Date(at).toISOString(), kind: 'review', ms: 240_000, items };
}

function practiceResult(index, at) {
  return {
    id: `practice-${index}`,
    mode: 'quick',
    at: new Date(at).toISOString(),
    total: 10,
    correct: 8,
    durationMs: 90_000,
  };
}

/**
 * A learner who has finished the whole course and kept reviewing it.
 *
 * `reviewDays` and `reviewsPerDay` define the history; `words` defines how much
 * of the curriculum is introduced. The two are independent so the scale table
 * can vary one without the other.
 */
function buildState({ words, reviewDays, reviewsPerDay, now }) {
  const ids = ALL_WORDS.slice(0, words).map((word) => word.id);
  const memory = Object.fromEntries(ids.map((id, index) => [id, memoryRecord(index, now)]));

  const reviews = [];
  let counter = 0;
  for (let day = reviewDays; day >= 1; day -= 1) {
    const at = now - day * DAY;
    for (let n = 0; n < reviewsPerDay; n += 1) {
      reviews.push(reviewEvent(counter, ids[counter % ids.length], at));
      counter += 1;
    }
  }

  const studyLog = Array.from({ length: Math.min(reviewDays, 1_825) }, (_, index) =>
    studyEntry(now - (reviewDays - index) * DAY + 18 * 3_600_000, reviewsPerDay)
  );

  const practice = Array.from({ length: 2_000 }, (_, index) =>
    practiceResult(index, now - (index % reviewDays) * DAY)
  );

  const lessons = Object.fromEntries(
    ALL_LESSONS.slice(0, Math.ceil(words / 12)).map((lesson, index) => [
      lesson.id,
      {
        lessonId: lesson.id,
        startedAt: new Date(now - (index + 2) * DAY).toISOString(),
        completedAt: new Date(now - (index + 1) * DAY).toISOString(),
        introduced: lesson.wordIds,
      },
    ])
  );

  const newByDay = Object.fromEntries(
    Array.from({ length: Math.min(reviewDays, 400) }, (_, index) => [
      new Date(now - (index + 1) * DAY).toISOString().slice(0, 10),
      index % 7 === 0 ? 6 : 0,
    ])
  );

  return {
    version: 1,
    scenario: 'live',
    prefs: {
      level: 'C1',
      dailyNewGoal: 20,
      dailyReviewLimit: 80,
      voice: 'en-US',
      speechRate: 0.9,
      autoPronounce: false,
      sound: true,
      haptics: true,
      reducedMotion: false,
      offlineCache: true,
      onboardingComplete: true,
    },
    memory,
    reviews,
    mistakes: Array.from({ length: 40 }, (_, index) => ({
      id: `mistake-${index}`,
      wordId: ids[index % ids.length],
      at: new Date(now - (index % 90) * DAY).toISOString(),
      exercise: 'choice',
      chosen: 'wrong',
      expected: 'right',
    })),
    bookmarks: ids.slice(0, 40),
    lessons,
    practice,
    session: null,
    newByDay,
    simulatedOffline: false,
    studyLog,
    lastResult: null,
    createdAt: new Date(now - reviewDays * DAY).toISOString(),
  };
}

/* --------------------------------------------------------------- the store */

/** In-memory storage that records every write, so bytes are measured not modelled. */
class CountingStorage {
  map = new Map();
  ops = [];

  async getItem(key) {
    return this.map.get(key) ?? null;
  }

  async setItem(key, value) {
    this.ops.push({ op: 'set', key, bytes: Buffer.byteLength(value, 'utf8') });
    this.map.set(key, value);
  }

  async removeItem(key) {
    this.ops.push({ op: 'remove', key, bytes: 0 });
    this.map.delete(key);
  }

  async getAllKeys() {
    return [...this.map.keys()];
  }

  async multiRemove(keys) {
    for (const key of keys) this.map.delete(key);
  }
}

function storedBytes(storage) {
  let total = 0;
  for (const [key, value] of storage.map) {
    total += Buffer.byteLength(key, 'utf8') + Buffer.byteLength(value, 'utf8');
  }
  return total;
}

function chunkCounts(storage) {
  const keys = [...storage.map.keys()];
  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}');
  const progress = root.progress;
  let memoryChunks = 0;
  let reviewChunks = 0;
  if (progress?.version === 2) {
    memoryChunks = progress.memory.keys.length;
    reviewChunks = progress.reviews.keys.length;
  } else if (progress?.version === 1) {
    memoryChunks = progress.memory.chunks;
    reviewChunks = progress.reviews.chunks;
  }
  return {
    keys: keys.length,
    chunkKeys: keys.filter((key) => key.startsWith('memory:v4:c:')).length,
    memoryChunks,
    reviewChunks,
    rootKeys: keys.filter((key) => key === V4_ROOT_KEY).length,
  };
}

/** One answer: advance a due word and append the ledger row it writes. */
function answered(state, now) {
  const word = Object.values(state.memory)[0];
  if (!word) return state;
  const wordId = Object.keys(state.memory)[0];
  const due = new Date(now + DAY).toISOString();
  return {
    ...state,
    memory: {
      ...state.memory,
      [wordId]: { ...word, due, lastReview: new Date(now).toISOString(), reps: word.reps + 1 },
    },
    reviews: [
      ...state.reviews,
      {
        id: 'answer-measured',
        wordId,
        at: new Date(now).toISOString(),
        rating: 3,
        correct: true,
        source: 'review',
      },
    ],
  };
}

/* --------------------------------------------------------------- the runs */

async function measure(name, options) {
  resetLearningSaveBackoff();
  const state = buildState(options);
  const storage = new CountingStorage();

  const seedFrom = storage.ops.length;
  const seeded = await saveLearningStateToStorage(state, storage, undefined, { writerId: WRITER });
  if (!seeded.ok) throw new Error(`${name}: seed save failed (${seeded.error.message})`);
  const seedOps = storage.ops.slice(seedFrom).filter((op) => op.op === 'set');

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}');
  const chunks = chunkCounts(storage);
  const storedState = await hydrateLearningState(root, storage);

  const answer = answered(state, options.now);
  const answerFrom = storage.ops.length;
  const saved = await saveLearningStateToStorage(answer, storage, rootToken(root), {
    writerId: WRITER,
  });
  if (!saved.ok) throw new Error(`${name}: answer save failed (${saved.error.message})`);
  const answerOps = storage.ops
    .slice(answerFrom)
    .filter((op) => op.op === 'set' && !op.key.startsWith('memory:v4:lease:'));

  const verified = await hydrateLearningState(
    JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}'),
    storage
  );

  return {
    name,
    words: Object.keys(state.memory).length,
    reviews: state.reviews.length,
    studyLog: state.studyLog.length,
    practiceResults: state.practice.length,
    lessons: Object.keys(state.lessons).length,
    layout: root.progress ? `chunked-v${root.progress.version}` : 'monolith',
    stateJsonBytes: Buffer.byteLength(JSON.stringify(state), 'utf8'),
    seed: {
      mode: seeded.mode,
      operations: seedOps.length,
      bytesWritten: seedOps.reduce((sum, op) => sum + op.bytes, 0),
      chunkBytes: seeded.chunkBytes ?? 0,
      chunksWritten: seeded.chunksWritten ?? 0,
      rootPayloadBytes: seeded.payloadBytes,
    },
    stored: {
      totalBytes: storedBytes(storage),
      rootBytes: Buffer.byteLength(storage.map.get(V4_ROOT_KEY) ?? '', 'utf8'),
      maxValueBytes: Math.max(
        0,
        ...[...storage.map.values()].map((value) => Buffer.byteLength(value, 'utf8'))
      ),
      ...chunks,
    },
    hydrated: {
      words: Object.keys(storedState.memory).length,
      reviews: storedState.reviews.length,
      lessons: Object.keys(storedState.lessons).length,
      practiceResults: storedState.practice.length,
      studyLog: storedState.studyLog.length,
    },
    answer: {
      bytesWritten: answerOps.reduce((sum, op) => sum + op.bytes, 0),
      chunkBytes: saved.chunkBytes ?? 0,
      chunksWritten: saved.chunksWritten ?? 0,
      rootPayloadBytes: saved.payloadBytes,
      // Per-key bytes, so a root written twice is visible as two values rather
      // than folded into one number that looks like chunk growth.
      keysWritten: (() => {
        const rows = [];
        for (const op of answerOps) {
          const key = op.key.replace(/(memory:v4:c:)[0-9a-z]+\.[0-9a-z]+$/, '$1<hash>');
          const existing = rows.find((row) => row.key === key);
          if (existing) {
            existing.writes += 1;
            existing.bytes += op.bytes;
          } else {
            rows.push({ key, writes: 1, bytes: op.bytes });
          }
        }
        return rows;
      })(),
      revisionsAdvanced: saved.token.revision - rootToken(root).revision,
    },
    verifiedAfterAnswer: {
      words: Object.keys(verified.memory).length,
      reviews: verified.reviews.length,
      newestReview: verified.reviews.at(-1)?.id ?? null,
    },
  };
}

const scaleSizes = [500, 1_000, 2_000, 4_000, 6_080];

const results = {
  measuredAt: new Date().toISOString(),
  clock: NOW.toISOString(),
  machine: {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
  },
  constants: {
    progressChunkSize: PROGRESS_CHUNK_SIZE,
    rootMonolithLimitBytes: ROOT_MONOLITH_LIMIT_BYTES,
  },
  worst: await measure('worst-case', {
    words: ALL_WORDS.length,
    reviewDays: 5 * 365,
    reviewsPerDay: 10,
    now: NOW.getTime(),
  }),
  scale: [],
};

for (const words of scaleSizes) {
  results.scale.push(
    await measure(`scale-${words}`, {
      words,
      reviewDays: 5 * 365,
      reviewsPerDay: Math.max(1, Math.round((words * 3) / (5 * 365))),
      now: NOW.getTime(),
    })
  );
}

mkdirSync(dirname(resolve(OUT)), { recursive: true });
writeFileSync(resolve(OUT), `${JSON.stringify(results, null, 2)}\n`);

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;
console.log(`storage baseline written to ${OUT}`);
console.log(
  'name              words  reviews   layout      stored     root   chunks  answer-bytes  chunks/answer'
);
for (const row of [results.worst, ...results.scale]) {
  console.log(
    [
      row.name.padEnd(17),
      String(row.words).padStart(5),
      String(row.reviews).padStart(8),
      row.layout.padEnd(11),
      kb(row.stored.totalBytes).padStart(9),
      kb(row.stored.rootBytes).padStart(7),
      String(row.stored.memoryChunks + row.stored.reviewChunks).padStart(7),
      kb(row.answer.bytesWritten).padStart(13),
      String(row.answer.chunksWritten).padStart(14),
    ].join('  ')
  );
}
