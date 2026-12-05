# Data migration — v3 to v4

Memora 4.0 moves an existing install from one-key-per-collection storage to one
versioned root. The migration is **backup-first**, verifies counts, and never
deletes the v3 data.

The v4 root is now the learning source of truth. The deck/folder/study/quiz
screens that originally owned the v3 collections no longer ship, but their data
is retained for migration, export and rollback.

## Keys

| Key | Contents |
| --- | --- |
| `memory:v4:root` | The v4 root: `{ version: 4, migratedAt, source, library, learning, legacy, settings, starterPacks, initialized }`; large roots also carry a `progress` descriptor |
| `memory:v4:root:tmp` | Temp value used for the atomic root swap; removed after a successful save |
| `memory:v4:progress:<generation>:m:<n>` | 100 memory records per chunk once progress moves off the monolithic root |
| `memory:v4:progress:<generation>:r:<n>` | 100 review events per chunk |
| `memory:v4:backup:v3` | Backup manifest: v3 collections (cards excluded), card chunk metadata, any previous root |
| `memory:v4:backup:v3:cards:<n>` | Card bodies in 100-card chunks |
| `memory:decks`, `memory:folders`, `memory:cards:all`, `memory:reviewLog`, `memory:streakSkips`, `memory:settings`, `memory:gameRecords`, `memory:starterPacks`, `memory:initialized` | The original v3 keys, preserved unchanged |

The root’s `library.cards` is a manifest (`key`, `count`, `deckIds`) that points
at `memory:cards:all`; card bodies are not duplicated into the root. This keeps
the root small enough for Android AsyncStorage’s ~6 MB database / ~2 MB entry
limits. The root stores the engine state, raw review log and streak skips for
audit, and the settings/starter/initialised snapshot.

The Settings screen still persists its own toggles through `memory:settings`
(`useSettingsStore`); the root carries the upgrade-time settings snapshot for
migration and export. Learning preferences that the engines read live in
`learning.prefs` in the root.

## When it runs

`useLearningStore.load()` calls `loadLearningState()`, which calls
`ensureV4Storage()` exactly once per process. `appMigration.ts` serialises that
attempt; a retry cannot start a second migration.

- Existing valid root → `current`; no v3 read is repeated.
- No existing install → `fresh`; the migration writes no root or backup. The app
  starts from `initialAppState()`, and the first save creates a fresh root.
- Existing v3 install → `migrated`.
- Any read/write/verification failure → `failed`, with the legacy data intact.

## Migration order

1. Read the complete v3 snapshot: decks, folders, cards, review log, streak
   skips, settings, game records, starter pack and initialised flag.
2. If there is no existing install, stop as `fresh`.
3. Write the backup manifest and **100-card chunks**. Read the manifest back and
   reconstruct the card index from the chunks; no root is written if the backup
   cannot be verified.
4. Build the v4 root and verify its counts against the snapshot: decks, cards,
   review rows and introduced words.
5. Write `memory:v4:root`, read it back and verify again.
6. On a write/verification failure, restore the previous root or remove the new
   one and report `failed`.

## What is preserved

- Decks, folders and card order, including notes, marks, colours and every other
  card field.
- Every FSRS number: due, stability, difficulty, elapsed/scheduled days, reps,
  lapses, state, last review and learning step.
- Every review row, including history for cards deleted later. Deterministic ids
  are assigned to the v4 review events.
- First-introduction day per word, so new-word counts and streaks survive.
- Bookmarks (`marked` cards), TTS/sound/haptics/offline settings, starter-pack
  marker and initialised flag.
- An in-progress session already present in a v4 root: the root is treated as
  current and is never rebuilt.

Cards that were never answered stay out of engine memory, so the review queue
does not treat them as introduced.

## Verification evidence

`services/storage/migrate.test.ts` — **13/13 passing**:

- real-shape fixture with reviewed, learning and never-answered cards;
- all review rows preserved, including a deleted card;
- exact FSRS fields and settings/bookmark/new-day preservation;
- backup written/read back before the root;
- second boot reads the root and does not touch v3;
- in-progress v4 session preserved;
- corrupt previous root retained in the backup and replaced;
- rollback restores every v3 key and removes the root;
- no-backup rollback is a no-op;
- fresh install leaves no root/backup;
- failed read leaves legacy data untouched;
- the full 6,080-card fixture stays below 1 MB for the root and 2 MB per chunk:
  **61 chunks**.

The recorded end-to-end web run seeded 5 decks / 6,080 cards, migrated one
reviewed card, and produced a **4.9 KB root**, 6,080-card manifest, 61 chunks,
one introduced word and one review event with the original due date intact.

These are web/Node results. The Android database/entry-limit proof still requires
a device; see [release-gate.md](release-gate.md).

## Progress writes after migration

A normal root stays monolithic. Once the complete root would exceed **512,000
bytes**, or when the installed root is already chunked, the save path switches to
100-record chunks and never returns to one large key.

```text
root (small shell + progress descriptor)
  progress.memory.prefix  → <generation>/m:0 … m:60
  progress.reviews.prefix → <generation>/r:0 … r:60
```

Measured serialized sizes for the full 6,080-word course:

| State | Bytes |
| --- | ---: |
| 40 introduced words (normal seeded root) | 18,317 |
| 6,080 introduced, no review history | 1,833,672 |
| 6,080 introduced + 6,080 review events | 2,577,547 |
| Legacy card bodies (`memory:cards:all`) | 2,345,077 |
| Backup copy of those card bodies | 2,345,077 |

The first two rows are the root itself. The last two are why a small root write
can still fail: the origin already holds the card library and its migration
backup. localStorage is about **5 MiB per origin** in Safari; private browsing
can report the same `QuotaExceededError` with effectively zero quota.

### Atomic swap

1. Serialize the next root.
2. Write it to `memory:v4:root:tmp`.
3. Only after that succeeds, write the same value to `memory:v4:root`.
4. Remove the temp key.

A quota failure at either step leaves the previous root untouched. A failed
chunk write removes only its new generation; the old generation stays live until
the root points at the new one.

### Quota recovery

On `QuotaExceededError` the save:

1. logs the real `name`, `message`, `code`/`quota`, the stage/key, the chunk
   payload size and the complete serialized root size;
2. prunes `memory:v4:backup:v3` and its card chunks, and the temp key;
3. retries **once**.

A successful recovery sets `backupPrunedAt` on the root and logs that rollback to
v3 is no longer available. If the retry still fails, the in-memory session keeps
running and a quiet notice says progress is not being saved. The session is never
rolled back and the last saved root is never corrupted.

`services/storage/persistence.test.ts` — **6/6 passing**: full 6,080-word
chunked write and exact hydration, fresh-root creation, quota error detail with
intact old root, prune-and-retry recovery, failed chunk cleanup, and rejection of
an incomplete chunk set.

### Reading a chunked root

`loadLearningState()` detects `root.progress` and reconstructs memory/reviews
from every chunk. A missing or corrupt chunk is an error, never an empty state:
returning empty memory would make every word look new and overwrite the next
save with that mistake.

## Rollback

```ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { rollbackV4 } from './services/storage/migrate';

await rollbackV4({ storage: AsyncStorage });
```

Rollback restores every v3 collection from the backup (including card chunks),
removes the v4 root and keeps the backup for a retry. It is exact for the
**upgrade-time snapshot**.

It is **not a merge**. Any lesson, review, practice or bookmark added after the
upgrade exists only in the v4 root and is lost if rollback is run. There is no
automatic reverse migration; this is a manual recovery path for a failed
upgrade, not an ordinary undo.

A quota recovery may have pruned the backup (`backupPrunedAt` on the root). In
that case rollback returns `no-backup`; it must not be presented as available.

## Why the backup is chunked

Android AsyncStorage has a ~2 MB per-entry budget. A 6,080-card JSON body can
exceed it in one write, so cards are written 100 at a time and the manifest
records the chunk prefix/count. The restore path refuses an incomplete chunk set
instead of silently restoring a partial library.

## Licensing

The Persian glosses and examples came from the bundled b-amooz dataset. Their
redistribution permission is unverified and blocks public release; it does not
block local migration or internal builds. See
[release-gate.md](release-gate.md).
