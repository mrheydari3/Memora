# Memora 4.0 final report

**Release identity:** `4.0.0` in `package.json`, `package-lock.json` and
`app.json`. PWA cache: **`memory-v8`** in `public/sw.js`.

**Date:** 5 December 2026. **Status:** build complete, public release **not
cleared** — two external blockers remain (section 12).

All numbers below were produced by the commands in sections 10 and 11 on this
tree, or by the same session’s migration fixture. The v3 comparison uses commit
`fa20817` in a temporary worktree.

---

## 1. What shipped

Memora is now one English → Persian vocabulary course, entirely local-first.

- **6,080 words** across A1–C1, split into **508 lessons** and **130 units**.
- **Five destinations:** Home, Learn, Review, Practice, Profile.
  - Home recommends the next useful action: first lesson, continue, due reviews,
    goal complete, nothing due, inactive, offline or error.
  - Learn exposes every level; nothing is locked.
  - Review runs FSRS-6 on the due queue.
  - Practice has nine unscored modes: Quick Recall, Reverse Recall, Spelling,
    Listening, Word Matching, Fill in the Blank, Speed Challenge, Difficult
    Words and Mixed Practice.
  - Profile owns progress, statistics, achievements, saved words, difficult
    words, settings and export.
- **One session runner** for lessons, reviews and practice, with a fixed
  denominator, one answer per step, reveal-before-rate, resume after reload and
  exact undo for reviews.
- **Offline dictionary** over all 6,080 words in English and Persian, with state
  and level filters, bookmarks, word detail and pronunciation.
- **Measured record:** review totals, accuracy, active days, study time, level
  coverage, seven-day forecast and evidence-backed achievements. No XP or
  invented score.
- **Local-first storage:** one versioned v4 root, a backup-first v3 migration
  and no account, API or cloud database.
- **Install surface:** PWA manifest, opt-in service worker (`memory-v8`) and
  optional offline cache.

## 2. What was removed

The v3 deck/folder/library/study/quiz product is gone, not hidden:

| Removed | Count |
| --- | ---: |
| Route files | **13** |
| Component files | **49** |
| Stores | **4** (`useDeckStore`, `useReviewStore`, `useGameStore`, `useStreakStore`) |
| Services | **2** (discovery, import parser) |
| E2E spec files | **17** |
| Committed visual snapshots | **21** |

Deleted routes: `/deck/[id]`, `/deck/[id]/add-card`, `/add-deck`,
`/study/[deckId]`, `/study/folder/[folderId]`, `/quiz/[deckId]`,
`/discover`, `/discover/[id]`, `/mass-import`, `/dev`, `/streak`,
`/settings/algorithm`, `/settings/algorithm-advanced`.

Measured against `fa20817`, the change deletes **19,377 lines** from
`app/`, `components/`, `store/` and `services/` and **106 files** from code and
tests. `/library` remains a one-release redirect to `/home`; it is not a shelf.
`expo-web-browser` and the deck-era CSS/tokens were also removed.

## 3. Architecture changes

- Expo SDK 58 / React Native 0.88 / React 19.3, exported as a static SPA.
- `app/` owns routes; `components/v4` owns the UI; `store/` owns state;
  `services/engines/` is pure TypeScript.
- Three stores remain: `useLearningStore`, `useSettingsStore`,
  `useInstallStore`.
- `services/engines/session.ts` is the only session state machine;
  `memory.ts` wraps FSRS-6; `stats.ts` derives every number from stored history.
- `services/storage/persistence.ts` serialises saves, swaps the root through a
  temp key, and chunks learning state when it outgrows one safe value.
- `memory:v4:root` holds learning state, library manifest, raw audit rows and
  settings snapshot. Card bodies stay at `memory:cards:all` and are referenced
  by manifest, keeping progress saves from rewriting the library.
- A root over 512,000 bytes keeps memory and reviews in 100-record
  `memory:v4:progress:<generation>:m|r:<n>` chunks. Quota recovery prunes the v3
  backup and retries once; if storage stays unavailable, the session continues
  in memory behind a quiet notice.
- `worker.mjs` serves the static export and returns the SPA document for
  extensionless GET navigations; assets still 404 when missing.
- No server, secret or runtime environment variable is part of the app.

See [architecture.md](architecture.md).

## 4. Design-system changes

The v3 Persian design-language document was replaced by the English
[design-system.md](design-system.md). Nocturne Focus is unchanged in identity:
`#07090E` canvas, `#141A24` pane, `#1C3450` scene and `#7CBBFF` accent.

What changed:

- `components/v4/index.tsx` is the primary vocabulary (screen, pane, text,
  button, row, tag, meter, progress rail, stat strip, empty panel, word row).
- Only seven v3 components survive (header, settings surface/action/list
  divider); the deck/shelf/folder/study grammar is gone.
- Surface depth is a five-step fill ladder, not a border vocabulary.
- Page measure is 760px (Home may be wider); controls are at least 44×44;
  radii are 14/16/24/28/pill.
- Focus is a 2px `#7CBBFF` ring.
- Skeletons reserve the final box, share one shimmer clock, use only
  `translateX`/`opacity`, and go flat under reduced motion.
- The shell is a floating dock below 900px and a leading rail at 900px+.
- Type is rem-based and must wrap at 200%, not clip.

## 5. Curriculum

| Level | Words | Lessons | Units |
| --- | ---: | ---: | ---: |
| A1 | 586 | 49 | 13 |
| A2 | 884 | 74 | 19 |
| B1 | 1,452 | 121 | 31 |
| B2 | 1,903 | 159 | 40 |
| C1 | 1,255 | 105 | 27 |
| **Total** | **6,080** | **508** | **130** |

- 12 words per lesson; four lessons per unit; final lesson/unit may be shorter.
- Stable word ids `en-a1-0001` … `en-c1-1255`; lesson `l-a1-01`; unit `u-a1-1`.
- Examples appear only where the bundled source provides one. No sentence was
  generated for a word that lacked one.
- Lessons are sequential because the pack has no verified topic metadata; the
  app does not invent unit themes.
- Search normalises Persian yeh/kaf, ZWNJ and harakat, then matches English
  exact → prefix → contains.

See [curriculum.md](curriculum.md).

## 6. Learning engine

- **FSRS-6** via `ts-fsrs@5.4.1`.
- Fixed preset: 90% desired retention, 36,500-day maximum, fuzz on, short-term
  scheduling on, learning steps 1m/10m, relearning 10m.
- Ratings: Again 1, Hard 2, Good 3, Easy 4. Lesson correct → Good; wrong →
  Again.
- A word is mastered only in `Review`, with **≥21 days stability** and **≥3**
  successful reviews.
- The review queue is introduced, due, oldest-first, capped at the preference
  (default 80).
- Practice never changes FSRS state, due date or stability. It records exposure,
  correctness and mistakes, and may set a first introduction.
- Lesson denominator is fixed at 12; review at its built queue length; practice
  at its built step count (12, 8 for matching, 6 for speed).
- Undo restores the exact previous memory record and removes the review event.
- Results read the stored `lastResult`; they do not recompute a denominator.

See [learning-engine.md](learning-engine.md).

## 7. Migration results

- **13/13** migration tests pass.
- Backup is written and read back **before** the root is written.
- Every FSRS field, review row (including deleted cards), bookmark, setting,
  starter-pack flag and in-progress v4 session is preserved.
- Never-answered cards stay out of memory.
- The full 6,080-card fixture uses **61 chunks** at 100 cards/chunk. The test
  asserts each chunk is below **2,000,000 bytes** and the root below **1,000,000
  bytes**.
- The recorded web migration produced a **4.9 KB root** with the 6,080-card
  manifest, one introduced word and one review row with its original due date.
- Failed verification writes no root and leaves v3 untouched.
- Rollback restores the upgrade-time snapshot exactly. It is **not a merge**:
  learning or bookmarks added after the upgrade are lost if rollback is run.

The Android device proof is still outstanding (section 12).

See [storage-v4-migration.md](storage-v4-migration.md).

### 7.1 iOS Safari quota failure and recovery

Hadi’s iPhone Safari run over `http://172.20.10.2:8083` logged only the generic
`Failed to save learning state:` because the write-chain catch discarded the
exception. The failure was a `QuotaExceededError` from localStorage, not a
session-engine error.

The root is not necessarily the only thing near the ceiling:

| Serialized value | Bytes |
| --- | ---: |
| 6,080 introduced words, no reviews | 1,833,672 |
| 6,080 introduced words + 6,080 reviews | **2,577,547** |
| Legacy card bodies (`memory:cards:all`) | 2,345,077 |
| Backup copy of those cards | 2,345,077 |
| Normal seeded root (40 introduced) | 18,317 |

Safari’s localStorage is about **5 MiB per origin**. The card bodies plus their
migration backup alone are ~4.69 MB; adding a multi-megabyte progress root (or
writing a second copy through the old monolithic path) exceeds the origin budget.
Private browsing also surfaces the same quota error with effectively zero
available storage.

What changed:

- the real error is logged and returned: `name`, `message`, `code`/`quota`,
  stage/key, chunk payload size and full root size;
- the root is written to `memory:v4:root:tmp` and only then swapped into
  `memory:v4:root`;
- large roots use 61 memory chunks + 61 review chunks at 100 records each;
- on quota failure the v3 backup and its chunks are pruned and the save is
  retried once; a successful recovery records `backupPrunedAt` and makes clear
  that rollback is no longer available;
- if storage remains unavailable, the already-updated session stays in memory and
  a non-blocking notice says progress is not being saved;
- a fresh install now creates its first root on first save instead of failing
  with “root is missing”.

Six storage tests cover the full-size write/hydration, quota detail with intact
old root, prune-and-retry, failed-chunk cleanup, fresh-root creation and an
incomplete chunk set. One browser test forces every v4 `setItem` to throw and
proves a four-card review still reaches Results with the notice visible.

## 8. Verification

| Gate | Command | Result |
| --- | --- | ---: |
| TypeScript | `npx tsc --noEmit` | **0 errors** |
| Domain/unit | `npm test -- --run` | **316/316** |
| Surface manifest | `npm run test:surfaces` | **11/11** assertions; **54 surfaces / 22 routes** |
| Fixture contract | `npm run test:fixtures` | **13/13** |
| Browser | `npm run test:e2e` | **65/65**, **1.0 min** |
| Web export | `npm run build:web` | **exit 0** |
| Deploy bundle | `npm run deploy:prepare` | **4.96 MiB / 32 files** |

Playwright is Chromium-only, 4 workers, 390×844 dark, fully parallel. Specs:
a11y 24, flows 6, home-experience 10, phase13 3, quiz-result 3, shell 7,
skeleton 3, statistics 4, tab-bar-gestures 5.

`npm run check:design` currently reports **45 pre-existing route-level
exceptions** (raw route colours/icon sizes and existing borders); the storage
notice adds none. It is not one of the four release gates. `worker.mjs` SPA
routing and missing-asset behaviour are implemented and locally served, not
deployed.

## 9. Accessibility results

- **23 controls** were renamed because their `aria-label` contradicted visible
  text: Learn 5, Practice 2, Dictionary 9, Lesson 7.
- Every measured interactive control is **≥44×44 CSS px**.
  - Dictionary: All 42→44, A1 40→44, A2 44, B1 40→44, B2 43→44, C1 41→44.
  - Profile “See all”: 41×20 → 44×44.
- **0 axe violations** across **18 routes** (WCAG 2.2 AA): home, learn, level,
  lesson, word, review, practice, dictionary, settings, TTS, offline, profile,
  statistics, achievements, saved, difficult, `/library` redirect, not-found.
- Keyboard-only Home → review → Results → Home passes; every focus stop has a
  2px `rgb(124, 187, 255)` outline.
- 200% text passes on six surfaces (Home, Learn, session, Results, Dictionary,
  Profile). Defects fixed: Home search 264 vs 285px, Learn blurbs, Profile
  subtitles/progress/“See all” at x=406, Results action x=400.
- Responsive checks pass at **320 / 390 / 768 / 1024 / 1440**; only the
  intentionally overlaid tab dock is excluded from overlap detection.
- Reduced motion keeps the skeleton shape and removes the shimmer.
- 200% is CSS text scaling, not browser pinch zoom; no VoiceOver/TalkBack/NVDA
  run was performed.

## 10. Performance against v3

Measured from the same export command, baseline at `fa20817`:

| Artifact | v3 baseline | Memora 4.0 | Change |
| --- | ---: | ---: | ---: |
| JavaScript | 3,331,427 B | **2,813,302 B** | **−518,125 B (−15.55%)** |
| CSS | 14,091 B | **12,205 B** | **−1,886 B (−13.38%)** |
| JS + CSS | 3,345,518 B | **2,825,507 B** | **−520,011 B (−15.54%)** |
| Export files | 91 | **87** | −4 |
| Export size | 16 MB (rounded) | **15,511,878 B (14.8 MiB)** | smaller |

`dist-deploy` after stripping Metro’s package assets is **5,197,181 B (4.96 MiB)
in 32 files**, within the 10 MiB / 1,000-file upload limits.

These are byte measurements, not runtime benchmarks. No device frame-rate,
battery or time-to-interactive claim is made.

## 11. Offline status

Memora remains local-first: learning state is in browser storage and no network
is required to study. The PWA manifest and opt-in service worker remain.

Hadi asked for **no further offline work** in this phase. Therefore:

- The optional offline/install feature is shipped as-is and is **not** part of
  the 65-test suite.
- No verified “install, go offline, complete a session, reopen offline” claim is
  made.
- The release does not depend on service-worker behavior.

## 12. Public-release blockers

### Blocker A — Android device migration proof

**What is missing:** a real Android device or emulator. This host has `adb` but
`adb devices` is empty and `emulator -list-avds` is empty; no iOS simulator is
booted.

**What is already proven:** 13 migration tests, the 61-chunk/6,080-card fixture,
and web migration. That does **not** prove Android AsyncStorage writes inside the
~6 MB database / ~2 MB entry limits.

**What is needed:** install v3 over the same application id, upgrade to 4.0,
confirm decks/cards/reviews/streak, inspect `memory:v4:root` +
`memory:v4:backup:v3` + 61 chunks, relaunch without a second migration, and run
rollback in a scratch install. Record device, Android version, counts and root
size in [release-gate.md](release-gate.md).

### Blocker B — b-amooz gloss licensing

**What is missing:** written permission to redistribute the bundled b-amooz
Persian glosses and example sentences.

**What is needed:** a written license covering redistribution (including store
distribution), or replacement of the gloss/example source with one that has
clear rights. Development and internal builds may continue; public release and
store submission may not.

No licensing file was changed in this phase.

## 13. Known limitations

- **Chromium web only** is verified. Firefox and WebKit are not in the Playwright
  projects.
- **No native package** is produced by this repository; Expo is configured for
  web. Store packaging is a separate step.
- **No real screen reader** was driven; axe + names + keyboard are the evidence.
- **Pinch zoom** is not simulated.
- **Session writes are asynchronous.** A reload in the same instant as the last
  rating can beat the storage write; the suite waits for the commit. Not observed
  losing a normal answer on web, not stress-tested on a slow device.
- **Settings are split:** toggles write `memory:settings`; learning writes the v4
  root. Migration and export preserve both.
- **Optional offline install** is unverified as an end-to-end flow.
- **Quota recovery may remove the v3 backup.** When a save has to free space, the
  backup and its chunks are pruned, `backupPrunedAt` is recorded, and rollback is
  no longer available. The current root and card key are never pruned.
- **Native storage limits remain device-dependent** until Blocker A is cleared.

## 14. Release recommendation

The web build is complete, measured and internally consistent. Do **not** publish
publicly yet.

**Single next action for Hadi:** run the Android upgrade/relaunch/rollback
procedure in [release-gate.md](release-gate.md) on a real device and record the
result there. That clears the only gate this repository can still prove. The
separate external gate remains written b-amooz permission (or a replacement
gloss source); both must be clear before publishing.
