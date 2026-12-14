/**
 * Phase 3 — the learning event ledger.
 *
 * These tests answer the questions the phase's exit criteria ask:
 *
 *   - does every answer path write exactly one row, and does a retry write none?
 *   - does an undo stay visible instead of making a row disappear?
 *   - do the ledger and the review rows agree, row for row, on every fixture?
 *   - is the history from before the ledger named as history rather than
 *     silently tolerated?
 *   - does the ledger survive the real save path, monolith and chunked?
 *   - what does one answer cost, in rows and in bytes?
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { ALL_WORDS } from '../../services/engines/curriculum';
import {
  attemptAnswer,
  attemptMatch,
  attemptRating,
  attemptUndo,
  prepareSession,
  revealAnswer,
} from '../../services/engines/session';
import { appendLedger, auditEventLedger, ledgerHead, undoLedger } from '../../services/engines/ledger';
import { bootEngine } from '../../services/memory/model/bootstrap';
import { installSchedulingEngine } from '../../services/memory/model/live';
import { mergeLearningStates } from '../../services/storage/merge';
import {
  hydrateLearningState,
  rootToken,
  saveLearningStateToStorage,
} from '../../services/storage/persistence';
import { readAppState } from '../../services/storage/schema';
import { V4_ROOT_KEY } from '../../services/storage/migrate';
import type { ActiveSession, AppState, Step } from '../../services/engines/types';
import { asFsrs7Card, buildFixture, emptyState, FixtureStorage, recordOf, type FixtureId } from './fixtures';

const NOW = new Date('2026-12-06T12:00:00.000Z');

/**
 * The ledger's answer rows for a state.
 *
 * WP-07 deletes the review rows, so the statement these tests make is read from
 * the ledger, which is where it lives now: one row per answer, carrying the
 * grade, the instant, the word and the source.
 */
const answerRows = (state: AppState) =>
  (state.ledger ?? []).filter((row) => row.kind === 'answer');

// These scenarios start from a new library, which schedules on FSRS-7. Without
// an installed engine the answer is kept but not scheduled (STAB-015), so the
// ledger would have no review row to mirror.
test.before(async () => {
  const boot = await bootEngine();
  assert.ok(boot.ok, 'the shipped scheduler boots for the ledger tests');
  installSchedulingEngine(boot.ok ? boot.engine : null);
});
const WORD = ALL_WORDS[0];
const OTHER = ALL_WORDS[1];

function sessionOf(kind: ActiveSession['kind'], steps: Step[], id = `session-${kind}`): ActiveSession {
  return {
    id,
    kind,
    label: 'test',
    steps,
    index: 0,
    answers: [],
    total: steps.reduce((sum, step) => sum + (step.kind === 'match' ? step.pairs.length : 1), 0),
    startedAt: NOW.toISOString(),
    activeMs: 0,
    activeSince: null,
    activeIntervals: [],
    revealed: false,
    feedback: null,
    done: 0,
    finished: false,
    undo: [],
    newlyIntroduced: 0,
  };
}

function choiceStep(wordId = WORD.id): Step {
  return {
    kind: 'choice',
    wordId,
    direction: 'en-fa',
    prompt: WORD.en,
    options: [
      { id: wordId, text: WORD.fa, correct: true },
      { id: OTHER.id, text: OTHER.fa, correct: false },
      { id: ALL_WORDS[2].id, text: ALL_WORDS[2].fa, correct: false },
      { id: ALL_WORDS[3].id, text: ALL_WORDS[3].fa, correct: false },
    ],
  };
}

function reviewMemory(): AppState['memory'][string] {
  return recordOf({
    wordId: ALL_WORDS[0].id,
    state: 'Review',
    stability: 12,
    stabilityFast: 7,
    difficulty: 5,
    reps: 3,
    introducedAt: NOW.toISOString(),
    lastReview: new Date(NOW.getTime() - 3 * 86_400_000).toISOString(),
    due: NOW.toISOString(),
    model: {
      engine: '7.0.0',
      model: 'FSRS-7',
      library: 'ts-fsrs@6.0.1',
      weights: 's:fixture',
      policy: 'pfixture',
    },
  });
}

function baseState(overrides: Partial<AppState> = {}): AppState {
  return { ...emptyState(NOW), ...overrides };
}

/**
 * The card as launch leaves it.
 *
 * The fixtures are pre-5.1.0 libraries, which the activation tests need them to
 * be; in the app, launch has already moved the store to FSRS-7 by the time a
 * learner answers. Stamping the answered word the way that launch does keeps
 * these tests about the ledger and the save path, not about a refusal.
 */
function activated(state: AppState, wordId: string): AppState {
  const memory = state.memory[wordId];
  if (!memory) return state;
  return { ...state, memory: { ...state.memory, [wordId]: asFsrs7Card(memory) } };
}

/** Answer a lesson's first choice step correctly. */
function lessonAnswer(state: AppState, now = NOW): AppState {
  const result = attemptAnswer(activated(state, WORD.id), { kind: 'option', optionId: WORD.id }, now);
  assert.equal(result.ok, true, 'the answer must be accepted');
  return result.state;
}

function rateReview(state: AppState, rating: 1 | 2 | 3 | 4, now = NOW): AppState {
  const result = attemptRating(revealAnswer(state), rating, now);
  assert.equal(result.ok, true, 'the rating must be accepted');
  return result.state;
}

async function load(id: FixtureId): Promise<{ spec: Awaited<ReturnType<typeof buildFixture>>; storage: FixtureStorage }> {
  const spec = await buildFixture(id, NOW);
  const storage = new FixtureStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  return { spec, storage };
}

async function hydrate(spec: { entries: Record<string, string> }, storage = new FixtureStorage()): Promise<AppState> {
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);
  return hydrateLearningState(JSON.parse(spec.entries[V4_ROOT_KEY]) as never, storage);
}

function tokenOf(spec: { entries: Record<string, string> }) {
  return rootToken(JSON.parse(spec.entries[V4_ROOT_KEY]) as never);
}

/**
 * Rate one due word of a hydrated fixture.
 *
 * The fixtures are pre-5.1.0 libraries, which is what the activation tests need
 * them for; in the app, launch has already moved the store to FSRS-7 by the time
 * a learner rates a card. This stamps the rated word the way that launch leaves
 * it, so the test measures the ledger, not a refusal.
 */
function rateOneWord(state: AppState, now = NOW): AppState {
  const wordId = Object.keys(state.memory).find((word) => state.memory[word]?.introducedAt);
  assert.ok(wordId, 'the fixture has an introduced word to rate');
  return rateReview(
    { ...activated(state, wordId), session: sessionOf('review', [{ kind: 'rate', wordId }]) },
    3,
    now
  );
}

// ---- One row per answer ------------------------------------------------------

test('a lesson answer writes one review row and one ledger row that mirror it', () => {
  const state = baseState({ session: sessionOf('lesson', [choiceStep()]) });
  const after = lessonAnswer(state);

  assert.equal(answerRows(after).length, 1);
  assert.equal(after.ledger?.length, 1, 'exactly one row');
  const row = after.ledger![0];
  assert.equal(row.kind, 'answer');
  assert.equal(row.seq, 1);
  assert.equal(row.id, answerRows(after)[0].id, 'the two collections share one id');
  assert.equal(row.wordId, answerRows(after)[0].wordId);
  assert.equal(row.at, answerRows(after)[0].at);
  assert.equal(row.rating, 3);
  assert.equal(row.correct, true);
  assert.equal(row.source, 'lesson');
  assert.equal(row.exercise, 'choice', 'the row records how the word was tested');
  assert.equal(after.ledgerHead, 1);
  assert.match(row.key, /^session-lesson:0:/, 'the key is session + step + word');
});

test('a scheduled review writes one row carrying the grade the learner gave', () => {
  const state = baseState({
    memory: { [WORD.id]: reviewMemory() },
    session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
  });
  const after = rateReview(state, 2);

  assert.equal(answerRows(after).length, 1);
  assert.equal(after.ledger?.length, 1);
  const row = after.ledger![0];
  assert.equal(row.source, 'review');
  assert.equal(row.rating, 2, 'Hard is a grade, and the row says which one');
  // Hard is a successful recall (both schedulers already counted it as one);
  // `correct` used to say false here, which made accuracy disagree with the
  // counters for the same event. The grade itself is never lost: rating is 2.
  assert.equal(row.correct, true);
  assert.equal(answerRows(after)[0].correct, true);
  assert.equal(row.exercise, 'rate');
  assert.equal(row.id, answerRows(after)[0].id);
});

test('practice writes evidence and no review row', () => {
  const state = baseState({ session: sessionOf('practice', [choiceStep()]) });
  const after = lessonAnswer(state);

  // A practice answer is evidence with no schedule change, so it is a row whose
  // source is practice and which spends no part of the day's allowance.
  assert.equal(
    answerRows(after).filter((row) => row.source === 'review').length,
    0,
    'practice never reschedules a word'
  );
  assert.equal(after.ledger?.length, 1, 'but it is still evidence');
  assert.equal(after.ledger![0].source, 'practice');
  assert.equal(after.ledger![0].rating, null, 'no grade was given, so none is invented');
  assert.equal(after.ledger![0].correct, true);
});

test('a matching round writes one row per pair, not one per round', () => {
  const match: Step = {
    kind: 'match',
    wordId: WORD.id,
    pairs: [
      { id: WORD.id, en: WORD.en, fa: WORD.fa },
      { id: OTHER.id, en: OTHER.en, fa: OTHER.fa },
    ],
  };
  const state = baseState({ session: sessionOf('lesson', [match]) });
  // OTHER's English is joined to WORD's Persian first, so the miss exists before
  // either pair is matched; both pairs are then joined properly.
  const result = attemptMatch(
    state,
    [
      { side: 'en', pairId: OTHER.id },
      { side: 'fa', pairId: WORD.id },
      { side: 'en', pairId: WORD.id },
      { side: 'fa', pairId: WORD.id },
      { side: 'en', pairId: OTHER.id },
      { side: 'fa', pairId: OTHER.id },
    ],
    NOW
  );

  assert.equal(result.ok, true);
  const after = result.state;
  assert.equal(answerRows(after).length, 2);
  assert.equal(after.ledger?.length, 2);
  assert.deepEqual(after.ledger!.map((row) => row.seq), [1, 2]);
  assert.deepEqual(after.ledger!.map((row) => row.exercise), ['match', 'match']);
  assert.equal(new Set(after.ledger!.map((row) => row.key)).size, 2, 'each pair has its own key');
  assert.equal(after.ledger![1].correct, false);
});

test('a repeated answer or a double tap appends nothing', () => {
  const state = baseState({ session: sessionOf('lesson', [choiceStep()]) });
  const once = lessonAnswer(state);
  const twice = attemptAnswer(once, { kind: 'option', optionId: WORD.id }, NOW);

  assert.equal(twice.ok, false);
  assert.equal(twice.state.ledger?.length, 1, 'one answer, one row');
  assert.equal(answerRows(twice.state).length, 1);
});

test('the same key appended twice by hand is stored once', () => {
  const state = baseState();
  const row = {
    id: 'answer-1',
    key: 'k-1',
    wordId: WORD.id,
    at: NOW.toISOString(),
    source: 'practice' as const,
    rating: null,
    correct: true,
    exercise: 'choice',
  };
  const first = appendLedger(state, [row]);
  const again = appendLedger({ ...state, ...first }, [row]);

  assert.equal(first.ledger?.length, 1);
  assert.equal(again.ledger?.length, 1);
  assert.equal(again.ledgerHead, 1);
});

// ---- Undo --------------------------------------------------------------------

test('undo removes the answer row and records the sequence it voided', () => {
  const state = baseState({
    memory: { [WORD.id]: reviewMemory(), [OTHER.id]: reviewMemory() },
    // Two cards, so the first rating leaves an open session for the undo.
    session: sessionOf('review', [
      { kind: 'rate', wordId: WORD.id },
      { kind: 'rate', wordId: OTHER.id },
    ]),
  });
  const rated = rateReview(state, 3);
  assert.equal(rated.ledger?.length, 1);

  const undone = attemptUndo(rated, NOW);
  assert.equal(undone.ok, true);
  const after = undone.state;

  assert.equal(answerRows(after).length, 0, 'the review row is removed, as before');
  assert.equal(auditEventLedger(after).answers, 0, 'the answer row is removed too');
  const undoRow = after.ledger!.find((row) => row.kind === 'undo');
  assert.ok(undoRow, 'the undo is explicit evidence, not a disappearance');
  assert.equal(undoRow.voids, 1);
  assert.equal(undoRow.wordId, WORD.id);
  assert.equal(undoRow.rating, null);
  assert.equal(undoRow.correct, null);
  assert.equal(after.ledgerHead, 2, 'the head does not move back');
  assert.equal(auditEventLedger(after).aligned, true, 'removal keeps the two collections aligned');
});

test('a sequence number is never reused after an undo', () => {
  const state = baseState({
    memory: { [WORD.id]: reviewMemory(), [OTHER.id]: reviewMemory() },
    session: sessionOf('review', [
      { kind: 'rate', wordId: WORD.id },
      { kind: 'rate', wordId: OTHER.id },
    ]),
  });
  const first = rateReview(state, 3);
  const undone = attemptUndo(first, NOW).state;
  const second = rateReview(undone, 3, new Date(NOW.getTime() + 60_000));

  const seqs = (second.ledger ?? []).map((row) => row.seq);
  assert.deepEqual(seqs, [2, 3], 'the answer row is gone; its number is not handed out again');
  assert.equal(seqs.includes(1), false, 'sequence 1 is retired, not reused');
  assert.equal(new Set(seqs).size, seqs.length);
  assert.equal(second.ledgerHead, 3);
  assert.equal(auditEventLedger(second).answers, 1);
  assert.equal(auditEventLedger(second).undone, 1);
});

test('a ledger that never existed gains nothing from an undo', () => {
  const state = baseState({
    session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
  });
  const undone = attemptUndo(state, NOW);
  assert.equal(undone.ok, false);
  assert.equal(undone.state.ledger, undefined);
});

// ---- Equivalence with the review rows ----------------------------------------

test('a store that predates the ledger reports its history and nothing else', async () => {
  for (const id of ['F1', 'F2', 'F3', 'F4', 'F5'] as FixtureId[]) {
    const { spec } = await load(id);
    const stored = await hydrate(spec);
    assert.equal(stored.ledger, undefined, `${id} predates the ledger`);

    const audit = auditEventLedger(stored);
    assert.equal(audit.aligned, true, `${id}: ${audit.notes.join(' ')}`);
    assert.equal(audit.answers, 0);
    assert.equal(audit.history, (stored.reviews ?? []).length, `${id} counts every review as history`);
    assert.equal(audit.matched, 0);
    assert.equal(audit.missingFromReviews, 0);
    assert.equal(audit.practice, 0);
    assert.match(audit.notes.join(' '), /the Phase 4 backfill covers them newest first/);
  }
});

test('an answer after history still reconciles on every fixture', async () => {
  for (const id of ['F1', 'F2', 'F3', 'F4', 'F5'] as FixtureId[]) {
    const { spec } = await load(id);
    const stored = await hydrate(spec);
    const next = rateOneWord(stored);

    const audit = auditEventLedger(next);
    assert.equal(audit.aligned, true, `${id}: ${audit.notes.join(' ')}`);
    assert.equal(audit.answers, 1);
    // 5.1.0 writes no review row, so the answer is one ledger row and nothing
    // pairs with it; the history rows stay history.
    assert.equal(audit.matched, 0, `${id} writes no review row to pair with`);
    assert.equal(audit.missingFromReviews, 1, `${id} reports the row as ledger-only`);
    assert.equal(audit.reviews, (stored.reviews ?? []).length);
    assert.equal(audit.history, (stored.reviews ?? []).length, `${id} history did not move`);
    assert.equal(audit.historyIsPrefix, true);
    assert.equal(audit.unledgeredReviews, 0, `${id} writes no review row after the ledger starts`);
    assert.equal(audit.unkeyed, 0);

    const row = next.ledger![0];
    const review = answerRows(next)[answerRows(next).length - 1];
    assert.equal(row.id, review.id);
    assert.equal(row.rating, review.rating);
    assert.equal(row.at, review.at);
    assert.equal(row.source, review.source);
    assert.equal(row.wordId, review.wordId);
    assert.equal(row.correct, review.correct);
  }
});

test('a practice answer on a real store adds evidence without touching the reviews', async () => {
  const { spec } = await load('F2');
  const stored = await hydrate(spec);
  const answered = lessonAnswer({ ...stored, session: sessionOf('practice', [choiceStep()]) });
  const audit = auditEventLedger(answered);

  assert.equal((answered.reviews ?? []).length, (stored.reviews ?? []).length, 'practice schedules nothing');
  assert.equal(audit.aligned, true);
  assert.equal(audit.practice, 1);
  assert.equal(audit.answers, 1);
  assert.equal(audit.history, (stored.reviews ?? []).length);
  assert.equal(audit.notes.length, 1, 'only the history note remains');
});

test('an append missed in the middle of covered rows is reported', () => {
  const state = baseState({
    reviews: [
      { id: 'r1', wordId: WORD.id, at: '2026-12-01T10:00:00.000Z', rating: 3, correct: true, source: 'review' },
      { id: 'r2', wordId: OTHER.id, at: '2026-12-02T10:00:00.000Z', rating: 3, correct: true, source: 'review' },
      { id: 'r3', wordId: WORD.id, at: '2026-12-03T10:00:00.000Z', rating: 4, correct: true, source: 'review' },
    ],
    ledger: [
      {
        seq: 1,
        id: 'r3',
        key: 'k3',
        wordId: WORD.id,
        at: '2026-12-03T10:00:00.000Z',
        kind: 'answer',
        source: 'review',
        rating: 4,
        correct: true,
        exercise: 'rate',
      },
    ],
    ledgerHead: 1,
  });

  const audit = auditEventLedger(state);
  assert.equal(audit.history, 2, 'two unledgered rows precede the covered one');
  assert.equal(audit.historyIsPrefix, true, 'and they do precede it');

  const gapped = {
    ...state,
    ledger: [...state.ledger!, { ...state.ledger![0], seq: 2, id: 'r1', key: 'k1' }],
    ledgerHead: 2,
  };
  const gappedAudit = auditEventLedger(gapped);
  assert.equal(gappedAudit.history, 0, 'nothing is uncovered before the first covered row now');
  assert.equal(gappedAudit.historyIsPrefix, false, 'r2 sits between covered rows');
  assert.equal(gappedAudit.aligned, false);
  assert.match(gappedAudit.notes.join(' '), /an append was missed/);
});

test('a ledger row that disagrees with its review row is reported', () => {
  const rated = rateReview(
    baseState({
      memory: { [WORD.id]: reviewMemory() },
      session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
    }),
    3
  );
  // A review row this build does not write, disagreeing with the answer row that
  // is the record. That is the shape the audit must still catch.
  const answer = rated.ledger![0];
  const tampered: AppState = {
    ...rated,
    reviews: [
      {
        id: answer.id,
        wordId: answer.wordId,
        at: answer.at,
        rating: 4,
        correct: false,
        source: 'review',
        stateBefore: 'Review',
      },
    ],
    ledger: [{ ...answer, rating: 1 }],
  };
  const audit = auditEventLedger(tampered);
  assert.equal(audit.mismatched, 1);
  assert.equal(audit.aligned, false);
  assert.match(audit.notes.join(' '), /disagree with their review row/);
});

// ---- The audit rule after the review rows are gone ---------------------------

test('a graded row with no review row passes the audit', () => {
  const state = baseState({
    memory: { [WORD.id]: reviewMemory() },
    session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
  });
  const rated = rateReview(state, 3); // 5.1.0 writes no review row
  const audit = auditEventLedger(rated);
  assert.equal(audit.aligned, true, audit.notes.join(' '));
  assert.equal(audit.missingFromReviews, 1, 'the row is reported as ledger-only');
  assert.equal(audit.unledgeredReviews, 0, 'and that is not divergence');
});

test('a review row with no ledger row is still reported', () => {
  const rated = rateReview(
    baseState({
      memory: { [WORD.id]: reviewMemory() },
      session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
    }),
    3
  );
  const answer = rated.ledger![0];
  const withStray: AppState = {
    ...rated,
    reviews: [
      {
        id: answer.id,
        wordId: answer.wordId,
        at: answer.at,
        rating: answer.rating as 1 | 2 | 3 | 4,
        correct: answer.correct === true,
        source: 'review',
        stateBefore: 'Review',
      },
      {
        id: 'stray-review',
        wordId: OTHER.id,
        at: NOW.toISOString(),
        rating: 3,
        correct: true,
        source: 'review',
        stateBefore: 'Review',
      },
    ],
  };
  const audit = auditEventLedger(withStray);
  assert.equal(audit.unledgeredReviews, 1, 'the stray review row is counted');
  assert.equal(audit.aligned, false, 'and it fails the audit');
});

// ---- Storage -----------------------------------------------------------------

test('a monolith store keeps its ledger across the real save path', async () => {
  const { spec } = await load('F1');
  const stored = lessonAnswer({ ...(await hydrate(spec)), session: sessionOf('lesson', [choiceStep()]) });
  const storage = new FixtureStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);

  const saved = await saveLearningStateToStorage(stored, storage, tokenOf(spec));
  assert.equal(saved.ok, true, saved.ok ? '' : saved.error.message);
  if (!saved.ok) return;
  assert.equal(saved.mode, 'root');

  const reloaded = await hydrateLearningState(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never, storage);
  assert.deepEqual(reloaded.ledger, stored.ledger);
  assert.equal(reloaded.ledgerHead, stored.ledgerHead);
  const audit = auditEventLedger(reloaded);
  assert.equal(audit.aligned, true, audit.notes.join(' '));
});

test('a chunked store writes the ledger into its own reusable chunks', async () => {
  const { spec } = await load('F3');
  const stored = rateOneWord(await hydrate(spec));
  assert.equal(stored.ledger?.length, 1);
  const storage = new FixtureStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);

  const before = new Set(storage.map.keys());
  const saved = await saveLearningStateToStorage(stored, storage, tokenOf(spec));
  assert.equal(saved.ok, true, saved.ok ? '' : saved.error.message);
  if (!saved.ok) return;
  assert.equal(saved.mode, 'chunked');

  const root = JSON.parse(storage.map.get(V4_ROOT_KEY)!) as {
    progress: { ledger?: { keys: string[]; count: number } };
    learning: { ledger?: unknown };
  };
  assert.ok(root.progress.ledger, 'the root names the ledger chunks');
  assert.equal(root.progress.ledger!.count, 1);
  assert.equal(root.learning.ledger, undefined, 'the root does not carry the rows');

  const added = [...storage.map.keys()].filter((key) => !before.has(key));
  assert.ok(added.length >= root.progress.ledger!.keys.length, 'the chunk values are new keys');

  const reloaded = await hydrateLearningState(JSON.parse(storage.map.get(V4_ROOT_KEY)!) as never, storage);
  assert.deepEqual(reloaded.ledger, stored.ledger);
  assert.equal(auditEventLedger(reloaded).aligned, true);
});

test('one answer on a full history touches three chunks, not the store', async () => {
  const { spec } = await load('F3');
  const stored = await hydrate(spec);
  const storage = new FixtureStorage();
  for (const [key, value] of Object.entries(spec.entries)) storage.map.set(key, value);

  const first = await saveLearningStateToStorage(stored, storage, tokenOf(spec));
  assert.equal(first.ok, true, first.ok ? '' : first.error.message);
  if (!first.ok) return;
  const keysAfterFirst = (await storage.getAllKeys()).length;

  const answered = lessonAnswer({ ...stored, session: sessionOf('lesson', [choiceStep(Object.keys(stored.memory)[0])]) });
  const second = await saveLearningStateToStorage(answered, storage, first.token);
  assert.equal(second.ok, true, second.ok ? '' : second.error.message);
  if (!second.ok) return;

  assert.ok(
    (second.chunksWritten ?? 0) <= 3,
    `one answer wrote ${second.chunksWritten} chunks; it should touch memory, review and ledger`
  );
  assert.ok((second.chunksWritten ?? 0) < keysAfterFirst);
});

// ---- Schema, merge and cost ---------------------------------------------------

test('the schema accepts a ledger and refuses a malformed row', () => {
  const rated = rateReview(
    baseState({
      memory: { [WORD.id]: reviewMemory() },
      session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
    }),
    3
  );
  assert.ok(readAppState(rated), 'a store with a ledger validates');

  const corrupted: Record<string, unknown>[] = [
    { seq: 0 },
    { seq: 1.5 },
    { rating: 9 },
    { source: 'duel' },
    { kind: 'guess' },
    { exercise: '' },
    { key: undefined },
    { voids: 0 },
    { id: '' },
  ];
  for (const patch of corrupted) {
    const row = { ...rated.ledger![0], ...patch } as Record<string, unknown>;
    for (const [field, value] of Object.entries(patch)) {
      if (value === undefined) delete row[field];
    }
    const broken = { ...rated, ledger: [row] };
    assert.equal(readAppState(broken), null, `refuses ${JSON.stringify(patch)}`);
  }
});

test('a store written before the ledger still validates without one', async () => {
  const { spec } = await load('F2');
  const stored = await hydrate(spec);
  assert.equal(stored.ledger, undefined);
  assert.ok(readAppState(stored));
});

test('merging two tabs unions the ledgers and reports a sequence collision', () => {
  const left = baseState({
    ledger: [
      {
        seq: 1,
        id: 'a1',
        key: 'a:1',
        wordId: WORD.id,
        at: '2026-12-01T10:00:00.000Z',
        kind: 'answer',
        source: 'review',
        rating: 3,
        correct: true,
        exercise: 'rate',
      },
    ],
    ledgerHead: 1,
  });
  const right = baseState({
    ledger: [
      {
        seq: 1,
        id: 'b1',
        key: 'b:1',
        wordId: OTHER.id,
        at: '2026-12-02T10:00:00.000Z',
        kind: 'answer',
        source: 'review',
        rating: 4,
        correct: true,
        exercise: 'rate',
      },
    ],
    ledgerHead: 1,
  });

  const merged = mergeLearningStates(left, right);
  assert.equal(merged.ledger?.length, 2);
  assert.deepEqual(merged.ledger?.map((row) => row.id), ['a1', 'b1'], 'ordered by instant');
  assert.equal(mergeLearningStates(left, left).ledger?.length, 1, 'merging a tab with itself is stable');

  // Both tabs numbered their first answer 1. The merge keeps the numbers (an
  // undo row points at one) and reports the collision rather than rewriting a
  // row; Phase 7 owns ledger heads, which is where this gets resolved.
  assert.equal(merged.ledgerHead, 1);
  const audit = auditEventLedger(merged);
  assert.equal(audit.duplicateSeqs, 1);
  assert.equal(audit.aligned, false);
  assert.match(audit.notes.join(' '), /reuse a sequence number/);
});

test('one answer costs one row and reports its bytes', async (t) => {
  const { spec } = await load('F4');
  const stored = await hydrate(spec);
  const wordId = Object.keys(stored.memory).find((word) => stored.memory[word]?.introducedAt);
  assert.ok(wordId);

  const answered = rateReview(
    {
      ...stored,
      memory: {
        ...stored.memory,
        [wordId]: {
          ...stored.memory[wordId],
          stabilityFast: Math.max(0.1, (stored.memory[wordId].stability ?? 1) * 0.6),
          model: {
            engine: '7.0.0',
            model: 'FSRS-7',
            library: 'ts-fsrs@6.0.1',
            weights: 's:fixture',
            policy: 'pfixture',
          },
        },
      },
      session: sessionOf('review', [{ kind: 'rate', wordId }]),
    },
    3
  );
  const rows = answered.ledger?.length ?? 0;
  const bytes = JSON.stringify(answered.ledger).length;

  assert.equal(rows, 1, 'one answer, one row');
  t.diagnostic(`F4: one rated answer → ${rows} row, ${bytes} B of ledger`);
  assert.ok(bytes > 60 && bytes < 400, `row cost ${bytes} B is a plausible row`);
});

test('prepareSession keeps the ledger intact', () => {
  const state = baseState({
    memory: { [WORD.id]: reviewMemory() },
    session: sessionOf('review', [{ kind: 'rate', wordId: WORD.id }]),
  });
  const rated = rateReview(state, 3);
  const prepared = prepareSession(rated);
  assert.deepEqual(prepared.ledger, rated.ledger);
  assert.equal(prepared.ledgerHead, rated.ledgerHead);
  assert.equal(ledgerHead(prepared), 1);

  // The answer row is the ledger's, and its id is the one undo names.
  const voided = undoLedger(rated, { id: rated.ledger![0].id, key: 'k', undoId: 'u1', at: NOW });
  assert.equal(voided.ledgerHead, 2);
  assert.equal(voided.ledger?.filter((row) => row.kind === 'undo').length, 1);
});
