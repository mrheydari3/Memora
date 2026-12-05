# Repository audit — Memora 3.2.0 → Memora 4.0

Audit performed before any design or code, on the working tree as found. Everything in this
document was read from the repository, not inferred from the product description.

## 1. Baseline (recorded, not modified)

| Item | Value |
| --- | --- |
| Branch | `main` |
| HEAD commit | `e2d5342c57d67397f5e40774f5a393457f349ce6` |
| Version | `3.2.0` |
| Uncommitted owner changes | 38 modified/deleted files + 2 untracked files |
| Audit date | Stage One session, December 2026 |

The owner's uncommitted work was **not** stashed, reverted, committed or formatted. The prototype
lives entirely in `prototype/memora-v4/`, a new directory, and shares no file with the app.

Verification of that claim: `node scripts/reset.mjs` scans every prototype source file for the
production storage keys and service-worker cache names listed below. Current result: no match.

## 2. Stack as found

- Expo SDK 58 (`expo ~58.0.22`), React Native 0.88, React 19.3, TypeScript, expo-router.
- A single application directory: `app/` (24 route files), `components/`, `data/`, `theme/`, `lib/`
  (services, stores, schedulers), `public/`, plus 265 unit tests and 191 Playwright specs recorded
  in `CHANGELOG.md` for v3.2.0.
- Web output exists: `public/sw.js`, `public/manifest`, `global.css`, a Tailwind config — so the app
  already ships as a PWA and a native build from one codebase.

## 3. Navigation and screens as found

Four primary tabs in `app/(tabs)/_layout.tsx`: **Home, Review, Profile, Settings**. Decks, folders,
cards, games and the study flow live under stack routes.

Against the 4.0 specification this is a mismatch that the prototype resolves deliberately:

| 4.0 requires | 3.2.0 has | Prototype decision |
| --- | --- | --- |
| Home, Learn, Review, Practice, Profile | Home, Review, Profile, Settings | Five destinations; Settings moves inside Profile |
| A guided A1–C1 path | Deck list, then cards | Learn owns level → unit → lesson |
| Practice separated from scheduling | Games and study mixed | Practice is its own destination and never writes FSRS state |
| Dictionary | — | New destination, searchable in English and Persian |

## 4. Data model and content

`data/types.ts` gives cards `id`, `front`, `back`, `example` (plus optional fields for other decks).
The English curriculum lives in `data/englishVocab/` with per-level modules and a shared index.

Verified counts (programmatically extracted from the source in this session):

| Level | Words |
| --- | --- |
| A1 | 586 |
| A2 | 884 |
| B1 | 1,452 |
| B2 | 1,903 |
| C1 | 1,255 |
| **Total** | **6,080** |

Consequences that shaped the whole design:

1. **There is no topic, unit, part-of-speech, IPA or frequency metadata on an entry.** Anything that
   looked like "topics" would have to be invented, so lessons are sequential slices of each level
   (12 lessons × 12 words per level, 60 lessons total) exactly as the master prompt allows.
2. **No Persian example translations exist.** The prototype shows the English example only, and
   states that IPA is not in the dataset rather than faking a transcription.
3. `data/germanVocab.ts` is deleted in the working tree, so the German dataset is 0 words right
   now. It is untouched; the prototype simply does not use it.

The audit did not attempt to source new vocabulary. The prototype ships **720 real words**
(144 per level, a deterministic subset) extracted verbatim from the repository, and records the true
totals in the UI and docs.

## 5. Design system as found (must be preserved exactly)

- `theme/palette.js` — the Nocturne Focus palette: background `#07090E`, surface `#0C1017`,
  primary `#7CBBFF`, surfaces `#05070B`–`#202A38`, semantic success `#5FD39A`, warning `#F1C75B`,
  error `#F08C8C`, info `#6FD6E5`, `outline #B3BFD0`, `outlineSoft #3A4453`. Dark only.
- `theme/tokens.ts` and `theme/v3.ts` — semantic roles, radii, glass, shadows, type steps.
- `global.css` — the web-side token layer.
- `docs/design-language.md` — the written rules (surfaces, one lit rim, restrained accent).
- `components/v3/` — the component vocabulary.

The prototype **generates** its CSS custom properties and its TypeScript token mirror from
`theme/palette.js` at build time (`vite.config.ts` → `src/styles/palette.generated.css|ts`). There is
no hand-written colour value in the prototype, so drift is impossible by construction.

Level accents reuse the existing mapping from `data/englishVocab/index.ts`: A1 success, A2 info,
B1 primary, B2 secondary, C1 warning. No new brand colour, no new logo, no light theme.

## 6. Storage and persistence as found

`lib/storageKeys.ts` (production, names read for the isolation guard):

```
memory:decks          memory:folders       memory:cards:all
memory:reviewLog      memory:streakSkips   memory:settings
memory:gameRecords    memory:initialized   memory:starterPacks
```

`public/sw.js` caches: `memory-v7` and `memory-runtime`.

The prototype uses **one** key of its own — `memora.v4.proto.state.v1` — plus
`memora.v4.proto.recent` for recent searches, and registers **no** service worker. It cannot touch
production progress or poison a production cache on the same origin.

## 7. Scheduling as found

`lib/fsrs.ts` wraps `ts-fsrs` with an Anki-compatible preset (desired retention 0.90, 1m/10m
learning steps). The prototype imports the same library version (`ts-fsrs@5.4.1`) and the same
preset, so interval previews, due dates and retrievability are produced by the real algorithm rather
than a mock. FSRS-6 parameter defaults come from `lib/fsrs-params.ts` in production; the prototype
uses ts-fsrs' own defaults and says so.

## 8. Findings that the 4.0 build must answer

| # | Finding | Risk if ignored | Prototype response |
| --- | --- | --- | --- |
| F1 | Card model has no curriculum metadata | Lessons would need invented topics | Sequential lessons, 12 words, fixed denominators |
| F2 | Persian glosses and examples originate from b-amooz | Redistribution rights unverified | Flagged as a blocking issue in `known-limitations.md`; no new content added |
| F3 | Four tabs vs five destinations | Settings would become a sixth tab | Settings nested in Profile; dock stays at five |
| F4 | Existing users have deck-based progress | A curriculum app can strand their data | Migration plan keeps their cards and review log; see `migration-plan.md` |
| F5 | Service worker cache is versioned (`memory-v7`) | A 4.0 shell could serve stale assets | New cache name and an explicit activation strategy in `production-architecture.md` |
| F6 | Practice and study share the review log | Practice could inflate mastery | Practice writes only mistake events; enforced in the session engine |
| F7 | No placement test data | "A1" selection could look like a certified result | Copy states it is a starting preference, not a placement |

## 9. Isolation checklist (verified, not asserted)

- [x] No production file modified (prototype is additive only).
- [x] No production route, store, service, scheduler, storage schema or config edited.
- [x] No production AsyncStorage key or SW cache referenced (machine-checked).
- [x] No service worker registered by the prototype.
- [x] No deployment performed, nothing merged to `main`.
- [x] Owner's uncommitted changes left exactly as found.
