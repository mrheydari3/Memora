# Build plan — from approved prototype to production Stage Two

A five-minute read. Six phases, each with a design step, a build step, the real files it touches, and
the check that closes it. Nothing starts until the approval phrase and Phase 0 are done.

The target is the existing Expo SDK 58 app (`expo ~58.0.22`, React Native 0.88, React 19.3), not a
rewrite. The prototype is the specification; its engines move over first, its screens last.

## Order in one line

**Engines → data & migration → shell & navigation → screens → polish → release gate.**
Design is not a phase: each screen gets a one-page spec (prototype screenshot + states + tokens)
before its build step, and no screen is designed before the engines behind it exist.

## Phase 0 — Unblock (1–2 days)

- **Blocker: Persian gloss licensing.** The glosses and examples come from the bundled b-amooz
  dataset; redistribution is unverified. Get written permission or replace the source before any
  public build. This is the only thing that can stop the programme.
- Freeze the ten decisions in `approval-checklist.md` (A1–A10) into a decision log.
- Record the prototype baseline: commit sha, screenshots, verification results.

**Done when:** licensing answer is in writing and A1–A10 are signed off.

## Phase 1 — Engines behind tests (no user-visible change)

Port, do not rewrite. Each engine lands with its prototype behaviour as the test oracle.

| Work | Lands in | Touches |
| --- | --- | --- |
| Curriculum + fixture access | `data/englishPack.ts`, `data/englishVocab/` | read-only today; extend types for `fa`, `example` |
| FSRS memory + mastery rules | `data/fsrs-params.ts`, new `services/memory.ts` | `store/useReviewStore.ts` (later phase) |
| Lesson / review / practice state machine | new `services/session.ts` | nothing yet |
| Exercise generation (choice, spell, cloze, match) | new `services/exercises.ts` | nothing yet |
| Statistics, weakness, recommendation | `data/intelligence/`, new `services/insights.ts` | `app/statistics.tsx` (read-only wiring) |

**Verify:** unit tests for double-rating, skip guard, fixed denominator, practice-never-schedules,
undo restore, resume-after-reload; plus a parity fixture generated from the prototype's scenarios.
**Done when:** `npm test` covers every prototype scenario and the numbers match the prototype.

## Phase 2 — Data and migration

| Work | Touches |
| --- | --- |
| Extend the word schema (Persian gloss, example, level, stable id) | `data/library.ts`, `data/englishPack.ts` |
| v3 → v4 storage migration, versioned and reversible | `store/useDeckStore.ts`, `store/useReviewStore.ts`, `data/importData.ts` |
| Keep old deep links working (`/library` redirect, deck ids) | `app/library.tsx`, `app/deck/[id].tsx` |
| Import/export parity for the new schema | `services/importer.ts`, `services/export.ts` |

**Verify:** run the migration against a copied AsyncStorage snapshot, then the real one; assert counts,
reviews and streak survive; exercise rollback. `npm run test:fixtures` and `data/*.test.ts` stay green.
**Done when:** a v3 install upgrades with zero data loss and can be rolled back.

## Phase 3 — Shell and navigation

Five destinations: Home, Learn, Review, Practice, Profile. Settings moves inside Profile.

| Work | Touches |
| --- | --- |
| Tab set and routes | `app/(tabs)/_layout.tsx`, new `app/(tabs)/learn.tsx`, `app/(tabs)/practice.tsx` |
| Profile hub + settings stack | `app/(tabs)/profile.tsx`, `app/(tabs)/settings.tsx`, `app/settings/*` |
| Deep links for levels, lessons, words, sessions | `app/_layout.tsx`, `services/navigation.ts` |
| One-time explainer for the navigation change | a single modal, version-gated |

**Verify:** `npm run test:surfaces` (route parity), deep-link matrix, one primary navigation per width,
no orphaned routes. **Done when:** every prototype destination has a reachable production route.

## Phase 4 — Screens, in this order

1. **Home** — recommendation card, today's goal, due list, word of the day.
2. **Learn** — path, level, unit, lesson overview.
3. **Session** — lesson, review, practice; one state machine, three configs.
4. **Results** — lesson, review, practice; fixed denominators.
5. **Practice centre** — nine modes, scoping, weak words.
6. **Dictionary** — search (English + Persian folding), word details, saved, difficult, mistakes.
7. **Profile, Statistics, Achievements, Streak** — the intelligence surfaces last, because they read
   from every engine.

Reuse what exists: `components/PrimaryButton.tsx`, `ListRow.tsx`, `PageHeader` (v3), `RatingKeys`,
`ToggleSwitch`, `SegmentedProgressBar`, `MiniBarChart`, `DonutChart`, `BottomSheetModal`. No new
component unless the prototype's screen cannot be expressed with these.

**Verify per screen:** the prototype's states at 390 / 768 / 1440 on web (`expo start --web`), then the
same screen on iOS and Android; keyboard and screen reader on web; `npm run check:design` for token
discipline. **Done when:** screen parity with the prototype's screenshot and state list.

## Phase 5 — Polish and hardening

- Motion: entrance/reveal parity with the prototype and the reduced-motion path (`motion/`).
- Haptics: `services/haptics.ts` for answers, ratings and completions.
- Offline/install: `services/install.ts`, `app/settings/offline.tsx`.
- Performance: cold start, session entry, list virtualisation (`npm run perf`).
- Accessibility: axe in CI (`tests/e2e/a11y.spec.ts`), focus order, 200% text, target sizes.

**Done when:** perf budget met, axe clean, reduced-motion recorded, no known a11y blocker.

## Phase 6 — Release gate

- Full e2e parity run against the prototype's 32-check walkthrough, on device and web.
- Device matrix: one small Android, one large Android, one iPhone, tablet, Safari and Chrome.
- Store assets, privacy copy, licensing attribution, and the backup/restore story.
- Rollback plan: previous build + storage version.

**Done when:** the release checklist is signed and the old build can be restored.

## Risks, ranked

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Licensing unresolved | Blocks public release | Phase 0, in writing, before any build |
| Storage migration loses reviews | Trust-breaking | Copy-first migration, rollback, count assertions |
| FSRS parity drift | Silent schedule changes | Prototype scenarios as fixtures; review-log diff |
| Navigation change confuses existing users | Churn | One-time explainer, `/library` redirect, legacy rows for one release |
| RN vs web rendering differences | Layout regressions | Device checks per screen; tokens, not ad-hoc styles |
| Screen work starting before engines | Rework | The phase order above is the mitigation |

## What "go" means

Approving this plan starts Phase 0 only. Each later phase ends with its verification evidence and a
short review before the next begins; nothing merges to `main` or ships to a store without that review.
