# Phase 1 — vocabulary and learning state separated

**Status:** implemented. `tsc` clean, 687 unit tests green, Chromium + WebKit e2e green
apart from the pre-existing reds in `docs/e2e-known-red.md`, entry chunk unchanged
within noise.
**Branch:** `feat/ace-1-separation`, from `origin/main` @ `f3ab75d` (the two-example
vocabulary merge, #29).
**Scope:** the seam only. No content removed from the bundle, no build, service
worker or caching change, no UI change, no scheduler change.

---

## 1. The one vocabulary source

New module: **`services/content/vocabulary.ts`**. It is now the only file in the
app that imports `data/englishVocab/examples/index` or
`data/englishVocab/grammar.ts`.

| Export | Line | Answers |
|---|---|---|
| `LEVEL_ENTRIES` | `:57` | the pack, level by level, as `VocabWord[]` (A1, A2, B1, B2, C1) |
| `ALL_ENTRIES` | `:63` | every entry in curriculum order, 6,080 rows |
| `findEntry(id)` | `:69` | one entry, or `undefined` |
| `entriesByIds(ids)` | `:74` | the entries for these ids, in order, missing ones skipped |
| `grammarFor(id)` | `:79` | the stored grammar row (`pos` + one span per example), or `undefined` |
| `resolveEntries(ids)` | `:93` | one row per id with `status: 'resolved' \| 'unresolved'` |
| `resolveCards(ids, memory)` | `:115` | the join: `{ wordId, entry, record, status }` per id |

`services/engines/curriculum.ts` no longer imports `data/englishVocab/*`. It builds
the course structure (levels, lessons, units) over `LEVEL_ENTRIES`
(`services/engines/curriculum.ts:23`, `:128-135`), and the same `VocabWord` objects
are shared, so the pack is still held once, not copied per module.

`getWord` (`:162`) and `wordsByIds` (`:167`) remain in the curriculum as
structure-era aliases that delegate to `findEntry` / `entriesByIds`. They exist for
the two engine files listed in §5; no screen reads them any more.

---

## 2. The learning-record contract

A learning record is addressed by its word id and **nothing else**.

```
id      := 1–200 characters, no whitespace, no control characters
address := the id is the key of state.memory (and the wordId of a row)
```

`services/storage/schema.ts:149-158` replaces the old `isProgressId` / `isWordId`
pair with one guard, `isRecordId`. It answers *“could this be an id this app
wrote?”*, never *“does the pack hold this word?”*. It is used for:

| Field | Line |
|---|---|
| `state.memory` keys | `:498` via `isMemoryMap` `:293-298` |
| `state.mistakes[].wordId` | `:255` |
| `state.bookmarks[]` | `:506` |
| `state.lessons[].introduced[]` | `schema.ts` `isWordIdArray` `:159-167`, used at `:436` |
| `state.session.steps[].wordId`, `.answers[].wordId`, `.undo[].wordId` | `:307-320`, `:302`, `:367` |
| `state.reviews[].wordId` | `:223` |
| `state.ledger[].wordId` | `:248` |
| `legacy.reviewLog[].cardId` | `:626` |

Before this phase a record whose word was not in the bundle made `readStorageV4`
return `null`, i.e. the whole root was treated as corrupt. Hydration never checked
ids, so a *chunked* store loaded fine — but an export, a restore, or a monolithic
root did not. The invariant is now the same on every path.

**Still refused** (shape, not presence): an empty id, an id with a space or a
newline, an id over 200 characters, a non-string, a prototype key anywhere.

**Deliberately unchanged:** `state.lessons` keys are still checked against the
curriculum (`services/storage/schema.ts:507-510`, `getLesson`). A lesson is
structure, not a word record; no phase has asked for lesson progress to survive a
structure change. This is recorded as an open point in §8.

---

## 3. Unresolved-entry behaviour

`resolveEntries(ids)` returns one row per id, in the order asked:

```ts
{ wordId, entry: VocabWord | null, status: 'resolved' | 'unresolved' }
```

`resolveCards(wordIds, memory)` joins the content to the records:

```ts
{ wordId, entry: VocabWord | null, record: Memory | null, status: 'ready' | 'unresolved-entry' }
```

When an id is missing: the entry is `null`, the status says so, the **record is
returned exactly as stored**, and the row stays in the list. Nothing throws,
nothing is dropped, nothing is invented. An entry with no record is the normal
“new card” case (`record: null`, `status: 'ready'`).

Pinned by `services/storage/record-integrity.test.ts`:

- a state naming an absent id passes `readAppState` and `readStorageV4`, with the
  memory row, review, mistake, bookmark, lesson row and session step intact;
- a chunked save hydrates the absent row unchanged, with no record lost;
- an export carries it and a restore keeps it;
- a v3 card the pack does not hold migrates with its exact FSRS numbers;
- malformed ids are still refused;
- `resolveCards` marks the absent entry `unresolved-entry` and returns the record.

---

## 4. Readers rerouted through the module

| File:line | Was | Now |
|---|---|---|
| `services/engines/curriculum.ts:23` | `data/englishVocab/examples/index` (5 level modules) | `LEVEL_ENTRIES` |
| `services/engines/vocabCard.ts:12` | `data/englishVocab/grammar.ts` | `grammarFor` (`:29`, `:42`) |
| `app/(tabs)/home.tsx:14` | `getWord`, `wordsByIds` from the curriculum | `findEntry`, `entriesByIds` |
| `app/(tabs)/review.tsx:8` | `getWord` from the curriculum | `findEntry` |
| `app/dictionary.tsx:6` | `ALL_WORDS` from the curriculum | `ALL_ENTRIES` |
| `app/difficult.tsx:7` | `getWord` from the curriculum | `findEntry` |
| `app/lesson/[id].tsx:8` | `wordsByIds` from the curriculum | `entriesByIds` |
| `app/results.tsx:6` | `getWord` from the curriculum | `findEntry` |
| `app/saved.tsx:6` | `getWord` from the curriculum | `findEntry` |
| `app/statistics.tsx:9` | `getWord` from the curriculum | `findEntry` |
| `app/unit/[id].tsx:7` | `wordsByIds` from the curriculum | `entriesByIds` |
| `app/word/[id].tsx:6` | `getWord` from the curriculum | `findEntry` |
| `services/engines/exercises.ts:14` | `ALL_WORDS`, `wordsByIds` from the curriculum | `ALL_ENTRIES`, `entriesByIds` |

Behaviour is identical in every one of these: the function returns the same
`VocabWord` objects in the same order, so no screen, list, option set, distractor
pool or example changes. Screens keep their current treatment of a missing entry
(`app/word/[id].tsx:50-60` shows its existing “not in the curriculum” panel;
`app/saved.tsx:20-22` and `app/difficult.tsx:34-36` drop a row they cannot render).
Phase 1 adds no “not downloaded” UI — that is Phase 2's job — and no screen can see
an unresolved entry while the whole pack is still bundled.

Readers that keep the curriculum for **structure** (levels, lessons, units, tone):
`app/(tabs)/home.tsx:13`, `app/(tabs)/learn.tsx:14`, `app/(tabs)/practice.tsx:10`,
`app/(tabs)/profile.tsx:7`, `app/level/[code].tsx:7`, `app/lesson/[id].tsx:7`,
`app/unit/[id].tsx:6`.

---

## 5. Engines that still ask “is this word here?”

`services/engines/session.ts` and `services/engines/stats.ts` call `getWord` to ask
whether a step or a stored row can be rendered now — `session.ts:76, 84, 174, 245,
595, 705, 815, 912, 939, 1014, 1193, 1278, 1308` and `stats.ts:57, 208, 280, 337`.
Those calls go through the delegating alias, so their *answer* comes from the one
content module. They were left as calls rather than rewritten because they are
inside Memory Engine 7.0.0's own files, and Phase 1 may not change scheduling,
grading or the decision to discard a session whose step cannot be drawn. Rerouting
them is a one-line import change in Phase 2, when content can genuinely be absent
and those branches become reachable.

---

## 6. What did not change

- **FSRS-7 and Memory Engine 7.0.0:** no parameter, weight, due date, ordering
  rule, grading path or undo path touched. `services/memory-engin/**` is untouched.
- **Content:** not one byte of `data/englishVocab/examples/*` or
  `data/englishVocab/grammar.ts` changed. Examples and their stored spans are read
  through `grammarFor` exactly as before.
- **Bundle:** the same modules, the same eager evaluation. Entry chunk
  `entry-3b4f4044….js` = 3,919,606 B raw / 946,999 B gzip / 731,403 B brotli;
  `f3ab75d` builds `entry-9083085a….js` = 3,919,645 / 947,016 / 731,536. That is
  −17 B gzip, i.e. unchanged within noise.
- **Service worker, caching, `vercel.json`, storage layout, chunking, migration
  versions:** untouched. No new dependency, no network call, no analytics.
- **UI:** no screen, copy, layout, token, icon or Phosphor name changed. The only
  edits under `app/` are import lines and the call name they use.

---

## 7. Tests

Added: `services/storage/record-integrity.test.ts` — 6 invariant tests (validation,
chunked save + hydration, backup + restore, v3 migration, malformed-id refusal,
resolver behaviour).

Changed: `services/storage/schema.test.ts` — three entries in the MALFORMED table
pinned the *old* rule (“an id the pack does not hold is refused”). They now pin the
same class with ids that are malformed rather than merely absent (blank key, id with
a space, 500-character bookmark), and the session test asserts that an absent step
id is accepted while an empty one is not. No test was deleted, skipped or weakened;
the suite grew by 6 tests and every earlier assertion still runs.

Suite: 684 + 3 = **687 passing**, 0 failing (`npm test`). e2e and the design-token
gate are reported in the pull request.

---

## 8. Judgement calls and open points

1. **One guard instead of two.** `isProgressId` and `isWordId` were two names for
   “an id in stored state”. Merging them into `isRecordId` removes the last place
   where the schema could tell a curriculum id from a v3 custom id.
2. **Lesson keys still resolve against the curriculum.** Not a word record; left
   alone, and listed above so Phase 2/8 can decide it explicitly.
3. **The curriculum keeps `getWord`/`wordsByIds`.** Deleting them would force edits
   in 15 test files and in `session.ts` for no behavioural gain; they now delegate,
   so there is still exactly one resolution path.
4. **`app/saved.tsx` still hides a row it cannot render.** No UI change in this
   phase. Phase 2 must show something honest there instead of a silent drop.
5. **The examples layer is imported by both the vocabulary source and
   `data/englishVocab/index.ts`** (the test-only deck builder). That file exists to
   build decks from the pack inside `data/`; it is not in the production graph.
