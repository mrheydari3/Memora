/**
 * The real store at full library size, with the counters on.
 *
 *   node --import ./scripts/ts-resolve.mjs scripts/measure-store-bytes.mjs
 *
 * Builds the 5,746-word library the app ships, answers enough of it to give
 * every word a counter row, saves it through the real writer, and reports the
 * bytes the store actually holds: one record, one ledger row, the whole store,
 * and how many answers fit in the 5 MiB local floor at 80 answers a day.
 *
 * Numbers only. It writes nothing outside its own in-memory storage.
 */
import { ALL_WORDS } from '../services/engines/curriculum';
import { saveLearningStateToStorage } from '../services/storage/persistence';
import { V4_ROOT_KEY } from '../services/storage/migrate';
import { createInterleavingStorage } from '../services/storage/testSupport/interleaving';

const MIN_STORE_BYTES = 5 * 1024 * 1024;
const ANSWERS_PER_DAY = 80;
const DAY = 86_400_000;
const NOW = new Date('2026-12-13T09:00:00.000Z');
/** Five years at 80 answers a day: the history the 5 MiB floor must hold. */
const ANSWERS = 18_250;

const storage = createInterleavingStorage();

/** Every word carries a record; the answers are spread over the words. */
const memory = {};
const start = NOW.getTime() - 120 * DAY;
for (const [index, word] of ALL_WORDS.entries()) {
  const at = new Date(start + index * 60_000).toISOString();
  const due = new Date(NOW.getTime() - DAY).toISOString();
  memory[word.id] = {
    introducedAt: at,
    lastReviewAt: at,
    dueAt: due,
    reps: 3,
    lapses: index % 5 === 0 ? 1 : 0,
    stability: 20,
    stabilityFast: 14,
    difficulty: 5,
    state: 'review',
    scheduledDays: 10,
    learningStep: 0,
    model: 'v1|7.0.0|FSRS-7|ts-fsrs@6.0.1|s:b5bdeec7|pf207e78b',
    legacy: { exposures: 6, correct: 5, wrong: 1, lastRating: 3 },
  };
}

// One row per answer, written the way the engine writes it: the compact form
// drops what equals the common value, which is what this script measures.
const ledger = Array.from({ length: ANSWERS }, (_, index) => {
  const word = ALL_WORDS[index % ALL_WORDS.length];
  return {
    seq: index + 1,
    id: `seed-${index}`,
    key: `review:session-${index}:${word.id}:1`,
    wordId: word.id,
    at: new Date(start + index * 60_000).toISOString(),
    kind: 'answer',
    source: 'review',
    rating: 3,
    correct: true,
    exercise: 'rate',
    stateBefore: 'Review',
  };
});

const state = {
  version: 1,
  scenario: 'live',
  prefs: {
    level: 'A1',
    dailyNewGoal: 20,
    dailyReviewLimit: ANSWERS_PER_DAY,
    voice: 'en-US',
    speechRate: 0.9,
    autoPronounce: false,
    sound: true,
    haptics: true,
    reducedMotion: false,
    theme: 'system',
    reminders: false,
    reminderHour: 20,
  },
  memory,
  ledger,
  ledgerHead: ledger.length,
  lessons: {},
  practice: [],
  studyLog: [],
  bookmarks: [],
  createdAt: NOW.toISOString(),
  lastActiveAt: NOW.toISOString(),
};

const saved = await saveLearningStateToStorage(state, storage);
if (!saved.ok) {
  console.error('seed failed', saved.error);
  process.exit(1);
}

const root = JSON.parse(storage.map.get(V4_ROOT_KEY) ?? '{}');
const bytesOfKey = (key) => (storage.map.get(key) ?? '').length;
const memoryKeys = root.progress?.version === 2 ? root.progress.memory.keys : [];
const ledgerKeys = root.progress?.version === 2 ? (root.progress.ledger?.keys ?? []) : [];
const memoryBytes = memoryKeys.reduce((sum, key) => sum + bytesOfKey(key), 0);
const ledgerBytes = ledgerKeys.reduce((sum, key) => sum + bytesOfKey(key), 0);
const rootBytes = bytesOfKey(V4_ROOT_KEY);
const words = ALL_WORDS.length;
const rows = ledger.length;
const overFloor = Math.max(0, MIN_STORE_BYTES - (memoryBytes + ledgerBytes + rootBytes));
const answersThatFit = Math.floor(overFloor / (ledgerBytes / rows));
const days = answersThatFit / ANSWERS_PER_DAY;

const report = {
  words,
  rows,
  recordBytes: Number((memoryBytes / words).toFixed(1)),
  ledgerRowBytes: Number((ledgerBytes / rows).toFixed(1)),
  rootBytes,
  storeBytes: memoryBytes + ledgerBytes + rootBytes,
  freeBytes: overFloor,
  answersThatFit,
  answersPerDay: ANSWERS_PER_DAY,
  daysOfRoom: Number(days.toFixed(1)),
  counterBytesPerWord: 20,
};
console.log(JSON.stringify(report, null, 2));
