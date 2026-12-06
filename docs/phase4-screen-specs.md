# Shipping screen specs

Reference for the screens Memora 4.0 actually ships. The visual law is
[design-system.md](design-system.md); data comes from the v4 root and the pure
engines. Screens never compute FSRS intervals or session denominators.

Global rules: 20px gutter, one h1 per page, 44px targets, 200% text, reduced
motion, focus rings, dock below 900px and rail above it. Every loading state
reserves the final layout.

---

## 1. Home — `/home`

**Purpose:** answer “what do I do now?”.

**Layout:** app bar (brand, streak chip, Dictionary) → recommendation hero (label,
title, due/lesson context, primary action) → today’s numbers (new / learning /
review or completed goal) → saved-word or level shortcut as applicable.

**Data:** `recommendation(state)`, `overview(state)`, `levelProgress`.

**States:** first run (first lesson), due reviews, overdue, lesson continuation,
goal met (“Goal met · N new words today” with the next lesson still offered as
“Keep learning”), nothing due (Learn), inactive, offline preference, loading
skeleton, read error with retry. Resume after reload returns to the saved
session step. The daily new-word goal never removes a path: “Done for today”
appears only when the course itself has no next lesson (D-2.4).

**Actions:** start/resume a session, open Learn, open Dictionary.

**Removed:** deck shelf, folder list, Discover, create menu and deck cards. Home
is not a library.

## 2. Learn — `/learn`

**Purpose:** the whole CEFR path, without locks.

**Layout:** app bar → current-level hero with progress rail and next lesson →
A1–C1 rows (code, name, lessons/words, chevron) → Dictionary entry.

**Data:** `LEVELS`, `CURRICULUM_TOTALS`, `levelProgress`, `pickNextLesson`.

**States:** current level with a next lesson, level complete, no progress,
all-complete, loading, read error.

**Drill-down:** `/level/[code]` lists units of four and their lessons;
`/lesson/[id]` lists the 12 words. Every level is open; changing the current
level changes recommendations, not access.

**Copy:** lessons are sequential because the bundled pack has no verified topic
labels. No invented unit themes.

## 3. Session — `/session`

**Purpose:** one runner for lesson, review and practice.

**Layout:** minimal chrome; close/undo; progress “n of total”; prompt; answer
area; fixed footer action; reveal; rating row for review; match grid or cloze
input as needed. No tab bar.

**Engine:** `buildLessonSession`, `buildReviewSession`, `buildPracticeSession`,
`submitAnswer`, `submitMatchRound`, `revealAnswer`, `rateReview`,
`continueSession`, `undoLastReview`, `finishSession`.

**States:** intro (unscored), choice, spelling, cloze, match, speed drill,
revealed, correct/incorrect feedback, rating, undo, paused offline, resumed after
reload, finished.

**Invariants:** fixed denominator; one answer per step; no skip; reveal before
rating; practice never schedules; undo restores the exact prior memory.

**Layout notes:** choices are full-width 44px rows; keyboard 1–4 rates a review;
answer text is real text, not scaled SVG.

## 4. Results — `/results`

**Purpose:** close the loop with the stored result.

**Layout:** title by kind (Lesson / Review / Practice complete); correct of
total; accuracy; time; new words; weak words; primary Continue; secondary Back to
Home; Practice gets Practise again.

**Data:** `state.lastResult`, `state.practice`; never recompute a denominator.

**States:** perfect, mixed, zero correct, practice result, review result,
interrupted session (no result), direct visit with no result (honest empty
state).

**Copy:** lesson says how many words were introduced; review says how many
reviews were recorded; practice says it does not change mastery.

## 5. Practice — `/practice`

**Purpose:** experiment without touching the schedule.

**Layout:** hero (“Try without the schedule”) → scope selector A1–C1 / ALL →
nine modes with a one-line instruction and start action.

**Modes:** Quick Recall, Reverse Recall, Spelling, Listening, Word Matching,
Fill in the Blank, Speed Challenge, Difficult Words, Mixed Practice.

**Data:** `buildPracticeSession`, weak-word queue, selected level.

**States:** no weak words (spoken empty state), no examples for cloze, audio
unavailable (Listening says so), not enough introduced words (bundled fallback),
session unavailable (toast with reason).

**Rules:** mistakes and exposure are recorded; FSRS state, due date and interval
are not changed.

## 6. Dictionary — `/dictionary`

**Purpose:** offline lookup over all 6,080 words.

**Layout:** search field → state filters (All, Learning, Mastered, Saved) →
level chips (All levels, A1–C1) → result rows (English, Persian, level) → word
detail (word, gloss, level, example, audio, bookmark, mastery).

**Search:** English exact → prefix → contains; Persian after normalisation
(yeh/kaf folding, ZWNJ/harakat removed); display text untouched. Search is local.

**States:** empty query (first words), no results with Clear filters, recent
history for a query, no saved words, word not found.

## 7. Saved — `/saved`; Difficult — `/difficult`

**Saved:** bookmarked words with the same row/detail language as Dictionary.
Empty state links to Dictionary.

**Difficult:** words with lapses/wrong answers and recorded mistakes, ordered by
the weak-word score. Empty state explains that difficult words appear after
practice/review mistakes. Neither screen changes scheduling by itself.

## 8. Profile — `/profile`

**Purpose:** the record and the way into settings.

**Layout:** identity card (level, streak, accuracy) → progress strip (mastered /
learning / new) → Open Settings row → Saved words, Difficult words, Statistics,
Achievements → current level selector.

**Data:** `overview`, `levelProgress`, `achievements`, bookmarks, memory.

**States:** no reviews (empty state links Home), partial history, all-time
record, loading, read error.

**Constraint:** no XP and no invented score. A number shown here is the same
normalised value shown on Home and Statistics.

## 9. Statistics — `/statistics`

**Purpose:** measured history, not a vanity dashboard.

**Layout:** all-time eyebrow (“measured on this device”) → reviews, accuracy,
active days, study time → level coverage → seven-day forecast → practice
activity. Empty range links Home.

**Data:** study log, review events, due dates, practice records.

**States:** no activity, partial history, all-time. Practice is counted as
activity but never as a review or a schedule change.

## 10. Achievements — `/achievements`

**Purpose:** earned facts with evidence.

**Layout:** earned/total count → achievement rows with title, description and the
evidence line that earned it. Locked rows show the real requirement; untracked
facts are labelled as such rather than given a fake progress bar.

**Data:** `achievements(state)` only.

## 11. Settings — `/settings`, `/settings/tts`, `/settings/offline`

Settings is a Profile drill-down, not a tab. The index opens on “Your study
room” and groups **Study** (Text-to-Speech), **Interaction** (haptics),
**Review** (sound effects) and **Data** (offline & install, export). The TTS and
offline routes carry their own detail.

**TTS:** enable, read whole card, auto-play, front/back voice language, speech
rate and sample.

**Offline:** local cache toggle, install state and explanation. The learning data
is local regardless of the optional cache.

**Export:** writes a JSON backup of the current collections, learning state and
settings. Developer restore is not a shipping screen.

## 12. Not-found — any unknown route

Branded page with a route back to Home. No blank screen and no redirect loop.

---

## Verification

- All routes above are covered by the 54-surface / 22-route manifest used by the
  route checks.
- `tests/e2e/shell.spec.ts` — reachability, refresh and back behaviour.
- `tests/e2e/flows.spec.ts` — lesson, review, Results, practice, dictionary.
- `tests/e2e/a11y.spec.ts` — axe, names, 44px, keyboard and 200% text.
- `tests/e2e/statistics.spec.ts` — stored totals, post-session update, empty and
  responsive states.

See [testing.md](testing.md) for commands and the full count.
