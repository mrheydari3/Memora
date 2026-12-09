# Phase 3 — the bounded card repository

**Status:** implemented. The app has an on-device store for delivered vocabulary
that never holds more than 100 cards, and the Phase 1 seam now reads through it
before it asks the network. The bundle is still complete, so the app behaves
exactly as it did — an empty store, a full store and a broken store all give the
same screens.
**Branch:** `feat/ace-3-repository`, from `origin/main` @ `54791c0`.

---

## 1. The object store

| | |
|---|---|
| Database | `memora-content` (not `memora-storage`, which holds learning state) |
| Version | `2` (`CONTENT_DB_VERSION`) |
| Object store | `cards`, `keyPath: 'id'` |
| Index | `lastUsedAt` (`CONTENT_INDEX`) |
| Record schema | `1` (`CARD_SCHEMA`), stored on every record |
| Cap | `100` (`CONTENT_CAPACITY`) |

A record is the resource card of Phase 2 — `id`, `level`, `en`, `fa`, `examples`,
`spans` — copied as delivered, never recomputed, plus two fields of its own:
`schema` and `lastUsedAt`. There is no learning state here: no `due`, no
`stability`, no rating, no review row. Learning state lives in
`services/storage` under its own rules, and this store can be emptied at any
moment without touching a single record of it.

The module is `services/content/repository.ts` and it is the only place that opens
this database. `services/storage/idb.ts` is a different database with a different
job.

---

## 2. The 100-card invariant

The store cannot hold 101 cards, whoever writes:

```
transaction('cards', 'readwrite')
  ├─ getAll()                      ← the count this write acts on
  ├─ plan: overflow = kept + incoming − 100
  ├─ delete(victim) …              ← the policy's order
  ├─ put(card) …                   ← the cards this call brought
  └─ commit                        ← or roll back, whole
```

Three things make it hold:

1. **One transaction.** The read, the deletes and the puts are requests of the
   same read-write transaction, so there is no window between "count is 99" and
   "insert".
2. **IndexedDB serialises read-write transactions on a store.** Two writers cannot
   both be inside that transaction; the second starts after the first committed
   and reads 100.
3. **The store clamps, not the policy.** If a policy returns fewer ids than needed,
   the transaction deletes the oldest records itself, with the same tie-break, so
   the cap holds even when the policy is wrong or empty.

`repository.test.ts` proves all of this under load: 60 cards stored, then 40
concurrent `put` calls of two cards each, and `count()` is asserted `<= 100` after
every one of them, ending at exactly 100.

The same file proves the test is not vacuous: it holds a raw connection open and
runs eight writers that count in one transaction and insert in another. They all
read 99 and all insert, and the double lands 107. That is the bug this design
forbids, and the double can reproduce it.

---

## 3. The eviction seam

```ts
type EvictionPolicy = {
  readonly name: string;
  select(entries: readonly StoredSummary[], count: number): string[];
};
```

`leastRecentlyUsed` (`name: 'lru-level'`) is the default: oldest `lastUsedAt`
first, then the level, then the id. The tie-break is what makes a preload
deterministic — a level pack put in one batch shares a timestamp, so the level and
the curriculum order decide which end goes first instead of Map insertion order.

Phase 4 plugs in the predictive policy by passing `policy` to
`createContentRepository` or to `resolveCardsWithDelivery`. The store never
imports a scheduler and never computes a due date; it only asks "in what order
should cards leave" and guarantees the cap.

Two rules the store keeps on top of the policy:

- **the card this call wrote is never the one that leaves**, unless the batch alone
  is bigger than the cap;
- **the cap wins over the policy** — a policy that returns nothing cannot make the
  store hold 101.

---

## 4. Version change: drop, never migrate

- `onupgradeneeded` deletes the object store and creates it again with the index.
  Any older version is dropped whole; no record is migrated field by field.
- Every record carries `schema`. A read refuses a record whose schema is not
  current, and the next write deletes it in the same transaction that would have
  kept it. A schema bump is therefore a re-fetch, not a conversion.
- The tests cover both: a seeded version 1 database opens empty, and a version 0
  record is not served and is removed by the next write.

---

## 5. Failures are values

Nothing in the module throws into a screen:

| Case | Result |
|---|---|
| no IndexedDB (native, or a locked-down web view) | `available: false`, `put` → `{ ok: false, reason: 'unavailable' }`, reads → `[]`/`null` |
| blocked upgrade (another tab holds an older version) | `{ ok: false, reason: 'blocked' }`; the next call re-opens, and a version change closes our connection for the other tab |
| connection closed under us | read → `null`, write → one repair attempt with a fresh connection |
| quota or any failed `put` | `{ ok: false, reason: 'quota' }`, **nothing is cleared**, the count is unchanged, and the next write works |
| transaction aborted (a policy that throws, an injected failure) | `{ ok: false, reason: 'aborted' }`, rollback, count unchanged |
| a record that is not a resource card | `{ ok: false, reason: 'invalid' }`, nothing written |

The quota rule is explicit: Phase 7 owns emptying the store. This phase never
empties it on a failure, and a test asserts the five stored cards are still there
after a quota error.

---

## 6. The fallback chain

`resolveCardsWithDelivery` is the one seam, and the chain is
**repository → loader → bundle**:

| Step | Where |
|---|---|
| read the store for these ids | `services/content/vocabulary.ts:179` (`repository.getMany`) |
| ask the loader for the rest | `services/content/vocabulary.ts:183` (`delivery.loadCards`) |
| write what verified into the store | `services/content/vocabulary.ts:185` (`repository.put`) |
| mark what was stored as used | `services/content/vocabulary.ts:187` (`repository.touch`) |
| fall back to the bundle entry | `services/content/vocabulary.ts:191` (`findEntry`) |

`source` now says which one answered: `stored`, `delivered`, `bundle` or `none`.
The learning record is returned in every case, exactly as Phase 1 set.

**Callers rerouted:** `services/content/vocabulary.ts:173` (`resolveCardsWithDelivery`)
is the seam; it now calls the repository at the three lines above. No screen, hook
or store calls the seam yet — `grep` for `resolveCardsWithDelivery` finds only
that definition and the Phase 2 comment in `services/content/delivery.ts:22` — so
no screen was changed, and every screen still reads the bundle as it does today.
Phase 4 is the caller.

That is also why the app behaves identically with an empty store, a full store and
a broken store: no screen is on this path yet. The tests pin the chain itself, and
they include a store whose `indexedDB.open` throws: the read still answers from
the loader, and the record still comes back.

---

## 7. Cost

Entry chunk: **3,932,026 B raw / 950,796 B gzip / 734,153 B brotli**, against
Phase 2's 3,925,715 / 949,013 / 732,933 — **+1,783 B gzip** for the repository and
`testSupport` is not in the bundle. Nothing was removed from the bundle.

Storage: one record is the resource card, ~250 B raw for a typical card, so a full
store of 100 cards is about 25 KB. The database adds its own overhead; it is not
measured here because the store is empty in this phase.

---

## 8. Tests

New, 24 tests in `services/content/repository.test.ts`:

| Test | What it pins |
|---|---|
| a stored card is the resource card | both examples and both spans, compared to the delivered card |
| getMany / has / count | only stored ids, in the order asked |
| never more than 100 | 100 sequential writes, then the 101st evicts the oldest |
| concurrent writes | 40 parallel `put` calls, `count() <= 100` after every one |
| a split writer lands 101 | the double can fail, so the test above proves something |
| LRU order and `touch` | the used card moves to the newest end |
| level then id | one batch has a known eviction order |
| the policy seam | a newest-first policy evicts a different card |
| a lazy policy | the store clamps to the cap itself |
| `touch` ignores an absent card | count unchanged |
| `clear` | empty, and writable again |
| version change | seeded v1 records are dropped, the store works after |
| stale schema | never served, removed by the next write |
| failed write | quota reports a value, nothing cleared, still usable |
| aborted transaction | rollback, count unchanged, cap still holds |
| blocked upgrade | a value, then success once the old connection closes |
| closed connection | a value, then the next write reopens |
| invalid card | refused, nothing written |
| no IndexedDB | every method is a value |
| seam: stored | no manifest and no resource request |
| seam: delivered then stored | second read is `stored` |
| seam: all failing | entry for entry equal to `resolveCards` |
| seam: broken store | loader still answers |
| the store shape | name, version, key path, index |

The double is `services/content/testSupport/fake-idb.ts` — test-only, not in the
bundle. It serialises transactions, snapshots at start, rolls back on abort and
fires `blocked` / `versionchange` as a browser does. It is a double, not the real
thing: no test in this phase runs against a real browser IndexedDB, because no
screen calls the seam yet. Phase 4 will exercise it in the browser.

Suite: **737 passing, 0 failing** (732 unit + 5 service worker), was 713 (708 + 5).
`tsc` clean, design tokens clean (78 files), `docs/e2e-known-red.md` unchanged.

---

## 9. What this phase does not do

- It does not predict what to keep. Phase 4 supplies the policy.
- It does not call the seam from a screen, and it adds no UI state or copy.
- It does not evict on quota. Phase 7 does.
- It does not remove vocabulary from the bundle. The entry chunk grows by 1.8 KB.
