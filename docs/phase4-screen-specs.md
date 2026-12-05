# Phase 4 screen specs

One page per screen, in the build order. The approved prototype
(`prototype/memora-v4`, `docs/ui-review.md`) is the visual and behavioural
reference; the Nocturne Focus identity and existing palette do not change.
Data comes from the v4 root (`services/storage/migrate.ts`) and the engines in
`services/engines/`; screens never compute scheduling or denominators.

Global rules: 390 / 768 / 1440 parity, one h1 per page, 44px targets, 200% text,
reduced motion respected, dock below 900px and rail above it.

---

## 1. Home

**Purpose:** answer "what do I do now?" before "what do I own?".
**Layout:** app bar (brand, streak chip, dictionary, discover, create) → Today
hero (day label, due count, estimated minutes, one primary action, new/learning/
review split) → due decks → library shelf with folders/search/sort.
**Data:** `overview(state)`, `recommend(state, view)`, deck/card stores.
**States:** loading skeleton; new learner (no reviews, recommendation = first
lesson); active day; goal complete ("Done for today" + practice); nothing due
(recommendation = learn); offline (offline-only recommendation); empty library
(user deleted everything — never reseed); read error (retry, no write paths).
**Actions:** start/resume session; open deck, folder, dictionary, discover,
create menu. Resuming after reload returns to the saved step.
**Prototype:** Home screenshot, "Today first" hero, quiet CTA for New words.

## 2. Learn

**Purpose:** the CEFR path without locks.
**Layout:** app bar (Learn, dictionary) → current level hero with progress rail
→ level list (code, name, lessons/words, chevron) → dictionary entry.
**Data:** `LEVELS`, `CURRICULUM_TOTALS`, `levelProgress`, `pickNextLesson`.
**States:** current level with next lesson; level complete; no progress;
all-complete; loading (decks not ready).
**Drill-down:** `/level/[code]` lists units of four and their lessons;
`/lesson/[id]` lists the 12 words. Every level is open.
**Copy:** sequential lessons, because the pack has no verified topic labels.
**Built:** level list + level/lesson pages exist from Phase 3; progress rail and
next-lesson CTA are the Phase 4 additions.

## 3. Session

**Purpose:** one runner for lesson, review and practice.
**Layout:** minimal chrome; close/undo; progress "n of 12"; prompt; answer area;
fixed footer action; reveal; rating row (review); match grid or cloze input as
needed. No tab bar.
**Engine:** `buildLessonSession`, `buildReviewSession`, `buildPracticeSession`,
`submitAnswer`, `submitMatchRound`, `revealAnswer`, `rateReview`,
`continueSession`, `undoLastReview`, `finishSession`.
**States:** intro (unscored), choice (en→fa / fa→en), spelling, cloze, match,
speed timer, revealed answer, correct/incorrect feedback, rating, undo, paused
online → offline, resumed after reload, finished.
**Invariants:** 12 scored answers, one answer per step, no skip, reveal before
rating, practice never writes FSRS, undo restores the exact prior memory.
**Layout notes:** vertically centred on tall screens; choices are full-width
44px rows; keyboard shortcuts 1–4 for ratings; the answer is never scaled text
inside SVG.
**Prototype:** Session screens and the 32-check walkthrough.

## 4. Results

**Purpose:** close the loop honestly.
**Layout:** app-bar title by kind (Lesson / Review / Practice complete); score
"correct of 12"; accuracy; time; new words; weak words; primary "Continue";
secondary "Back to Home"; practice gets "Practise again".
**Data:** `state.lastResult`, `state.practice`; never recompute a denominator.
**States:** perfect, mixed, zero correct, practice result, interrupted session
(no result), review result (rated count).
**Copy:** lesson: "12 words introduced"; review: "N reviews recorded"; practice:
scores do not affect mastery.
**Prototype:** Results screens for all three kinds.

## 5. Practice centre

**Purpose:** experiment without touching the schedule.
**Layout:** hero ("Try without the schedule") → primary A1 practice entry →
nine modes (Quick, Reverse, Spelling, Listening, Matching, Cloze, Speed,
Difficult, Mixed) with one-line instructions.
**Data:** `buildPracticeSession`, weak words, level scope.
**States:** no weak words yet (spoken empty state), scope A1–C1 or ALL, audio
unavailable (listening says so), session unavailable (toast with reason).
**Rules:** mistakes are recorded but no FSRS review/memory is written.
**Built:** the centre and mode list exist from Phase 3; starting a mode session
and weak-word scoping are the Phase 4 additions.

## 6. Dictionary

**Purpose:** offline lookup over the bundled 6,080 words.
**Layout:** search field → filter chips (All, Learning, Mastered, Saved) →
result rows (English, Persian, level) → word detail (word, gloss, level,
example, audio, bookmark, mastery) → saved/difficult/mistakes lists.
**Search:** English exact → prefix → contains; Persian after normalisation
(yeh/kaf folding, ZWNJ/harakat removed); display text untouched.
**States:** empty query (first words), no results (with clear action), recent
history, word not found, no saved/difficult words.
**Built:** search and word detail exist from Phase 3; filters, saved/difficult/
mistakes and audio are the Phase 4 additions.

## 7. Profile, Statistics, Achievements, Streak

**Purpose:** the record, not a dashboard of invented numbers.
**Profile layout:** identity card (level, XP, streak) → Settings row (approved
Phase 3 position) → mini statistics → achievements.
**Statistics:** review counts and accuracy for a range, active days, level
coverage, forecast, weakness; empty-range state starts on Home.
**Achievements:** earned facts only, each with its evidence; untracked facts say
so instead of showing a fake progress.
**Streak:** calendar with rest days, current/longest, local today.
**Data:** `overview`, `levelProgress`, `achievements`, review log, streak skips.
**States:** no reviews (empty state links Home), partial history, range with no
activity, all-time.
**Constraint:** no XP, streak or accuracy may be derived differently here than
on Home; one normalisation feeds all surfaces.

---

## Build order and verification

Home → Learn → Session → Results → Practice → Dictionary → Profile/Statistics.
Each screen: build, then prototype parity at 390/768/1440, axe, keyboard, 200%
text and reduced motion. Do not start Session before the Home and Learn data
path reads the v4 root as its source.
