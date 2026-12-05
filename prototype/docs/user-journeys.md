# User journeys

Each journey lists the steps a learner takes, what the interface must show at each step, and the
failure states that were designed rather than left to chance. All of them are walkable in the
prototype.

## J1 — First launch

1. Open the app for the first time → onboarding step 1: brand, one promise, three value rows, no
   account, no email field.
2. "Get started" → step 2: five level cards. Copy states this is a starting preference, not a
   placement result.
3. Step 3: daily goal (5 / 10 / 20 / custom). Step 4: accent + auto-pronunciation, skippable.
4. Step 5: the actual first lesson is previewed with three real words and a time estimate.
5. "Start learning" → the lesson opens immediately in intro mode.

**Failure designed:** if no lesson can be built, the button lands on Home instead of a dead end.

## J2 — A lesson with a mistake

1. Intro step: English headword, hidden meaning, "Meaning hidden — recall first".
2. Reveal → Persian gloss, English example, "IPA not in dataset", audio, bookmark.
3. Recall step: four Persian options in RTL cells; keys 1–4 work.
4. Wrong option → the chosen option turns red, the correct one is highlighted, a feedback strip
   names the correct meaning. Nothing advances.
5. "Continue" → progress increases by one, the denominator stays 24.
6. After step 24 → results: correct count, accuracy, duration, words to revisit, next review date.

**Failure designed:** closing mid-session asks "Leave this session?" and keeps the session for resume.

## J3 — Returning learner with due reviews

1. Home opens on the recommendation: "12 words are due".
2. One primary button starts the review; Home does not ask the learner to choose between five things.
3. Review step: word, hidden answer, "Show answer".
4. Reveal → Persian gloss, example, review count, lapses, state.
5. Four rating keys show real intervals (e.g. 1m, 10m, 3d, 9d).
6. Rate → next word. "Undo" restores the previous record if the rating was a slip.

**Failure designed:** if nothing is due, Review shows the next due date and offers practice instead.

## J4 — Overdue backlog

1. Home recommendation switches to "38 words are overdue" and names the oldest.
2. Review shows overdue vs due separately; the daily limit is stated before starting.
3. Copy says overdue words stay overdue beyond the cap — no silent truncation.

## J5 — Practice a weak word

1. Home or Profile → Difficult words shows words ranked from lapses, misses and practice mistakes.
2. Practice → scope chips (level or all) → a mode card with a purpose line.
3. Mode sheet states what it does and that it will not change scheduling.
4. Complete → results show practice accuracy; the memory panel is unchanged.

**Failure designed:** if a mode cannot build an exercise from the level, it widens to the whole
curriculum rather than showing an empty session.

## J6 — Dictionary lookup

1. Dictionary opens focused on search, with recent searches below.
2. Type English ("house") or Persian ("خانه"); Arabic yeh/kaf and ZWNJ are folded.
3. Rows show headword, gloss, level and memory state; open one for details.
4. Details: gloss, example, level, memory state, due date, stability, "practice this word", bookmark.

**Failure designed:** no match keeps the query visible and says no word matches, with a clear action.

## J7 — Offline

1. Airplane mode, reopen: the shell renders from local state.
2. Home still recommends the due queue; lessons, reviews and practice work.
3. Pronunciation says audio is unavailable instead of failing silently.
4. Progress made offline is in the same local record; nothing to sync.

**Boundary stated in the UI:** voices that need a network will not speak; nothing else requires one.

## J8 — Interrupted session

1. A lesson is paused at step 7 of 24 (scenario "Interrupted session").
2. Home recommends "Resume lesson — step 7 of 24" above everything else.
3. Reopening restores the exact step, the typed text of the current step is not kept (stated).

## J9 — Goal completed

1. Daily goal met and queue cleared.
2. Home shows the complete state with what was done today and one optional next step: practice, or
   review tomorrow.
3. No confetti loop, no artificial urgency.

## J10 — Reviewer opens the prototype

1. Any screen → app bar → "Prototype tools".
2. Sheet lists eleven demo scenarios, the storage key, and a reset.
3. Choosing a scenario rebuilds state from fixtures, keeping the chosen level and settings.
4. `/gallery` shows every component and state on one page.
