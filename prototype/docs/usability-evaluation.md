# Usability evaluation (expert review)

**No user testing was performed.** This is a heuristic review by the builder against the ten
Nielsen heuristics and WCAG 2.2, plus the defects the automated walkthrough exposed. It is evidence
of care, not evidence of usability.

## 1. Defects found and fixed during verification

These were real failures in the prototype, caught by driving it rather than by reading it.

| # | Defect | Cause | Fix |
| --- | --- | --- | --- |
| 1 | The prototype-tools sheet opened almost entirely off-screen; scenario buttons were unreachable | The sheet was rendered inside the app bar, and the app bar's `backdrop-filter` makes it the containing block for `position: fixed` descendants — the scrim collapsed to the app bar's 64px height | The `Sheet` now renders through a portal into `<body>` |
| 2 | Long sheets could not scroll, so the last scenarios stayed out of reach | A flex child with `overflow:auto` will not shrink below its content without `min-height: 0` | `min-height: 0; flex: 1 1 auto` on `.sheet__body` |
| 3 | "Start learning" sometimes landed on Home instead of a lesson | `startLesson` set its success flag inside a React state updater; React may run or discard updaters, so the return value was unreliable | Sessions are now built from committed state before the update, and the action returns a real boolean |
| 4 | The review flow was untestable on a fresh account | Nothing is due on day one, by design | The walkthrough switches to the "Active learner" scenario; the skip path remains for a genuinely empty queue |

Defect 1 would have blocked any reviewer who tried the demo scenarios on a phone. It is the clearest
argument for running the thing instead of only building it.

### Second review round (correctness pass)

A later skeptical pass over the whole prototype found these, all fixed and covered by checks:

| # | Defect | Cause | Fix |
| --- | --- | --- | --- |
| 5 | Lesson accuracy could never exceed 50% | The results denominator counted 24 steps (12 introductions + 12 recalls) while only 12 can be scored | Denominator is the scored total, fixed when the session is built |
| 6 | A double tap on a rating could credit a review twice | The rating action did not require the answer to be revealed, and two taps could both apply | `rateReview` refuses unless `session.revealed`, and one answer per step is enforced |
| 7 | Continue could skip an unanswered scored step | Continue advanced the index without checking for an answer | `continueSession` is a no-op on an unanswered recall step; a review step reveals, then requires a rating |
| 8 | "Start practice" could do nothing at all | The builder returned null for an empty pool and the button had no failure path | The practice screen now explains that no exercises exist for that scope |
| 9 | Accessible names diverged from visible text on five card types | `aria-label` was used to shorten long visible labels | Labels removed; the visible text is the name (WCAG 2.5.3) |
| 10 | Screen-reader tables and definition lists overflowed at 200% text size | A 1px `.sr-only` wrapper around a table, and a non-wrapping flex row | Tables wrapped in a clipped div; `.kv` wraps and breaks long values |
| 11 | Speed mode promised "sixty seconds" but had no clock | Copy was written before the mode was built | Copy is now "Six questions against the clock", with a real elapsed clock |
| 12 | Long sheets could not scroll after the portal fix | A flex child with `overflow:auto` still needs `min-height: 0` | `.sheet__body { min-height: 0; flex: 1 1 auto }` |

The pattern is worth stating: every one of these was invisible in a static reading of the component and
obvious the moment the flow was driven to its end.

## 2. Heuristic review

### Visibility of system status
Good: session progress is a numeric step out of a fixed denominator; review keys show real intervals;
today's goal shows done versus goal; offline state is a labelled pill; every list has an explicit
empty state.
Weak: after a bookmark, the only feedback is a toast for 2.2s; the icon does change state, but there
is no persistent "saved" count on the word itself beyond the icon.

### Match with the real world
Good: "due", "overdue", "mastered", "learning" are vocabulary a learner already uses; CEFR levels
carry both code and name; Persian is presented RTL with a Persian typeface.
Weak: "stability" and "retrievability" appear in word details. They are precise, but a normal learner
may not know them; they are secondary text and never required to act.

### User control and freedom
Good: back on every secondary screen; session exit asks; review undo; reset requires confirmation;
onboarding is replayable; every optional onboarding step can be skipped.
Weak: there is no "skip this word" inside a lesson. A learner who cannot recall a word must answer
wrongly (which is recorded honestly) or leave the session.

### Consistency and standards
Good: one primary button per screen; the same five destinations in dock and rail; level colour
mapping identical to production; consistent "Pane" grouping.
Weak: two different affordances for the same idea — "Show answer" in review and "Show meaning" in a
lesson intro. Defensible (different intents), but it costs a moment of recognition.

### Error prevention
Good: backup import validates before replacing anything; destructive actions require a sheet;
practice is explicitly separated from scheduling; rating an unrevealed answer is impossible.
Weak: the daily review limit is a stepper with ±10 and no direct entry; a mis-tap is easy to correct,
but a learner wanting 37 has to tap.

### Recognition rather than recall
Good: the Home screen decides for the learner; practice modes carry purpose lines; the keyboard hints
are printed on the keys; onboarding previews three real words before starting.
Weak: the dictionary's Persian folding is described in a caption, not demonstrated on first use.

### Flexibility and efficiency
Good: keyboard 1–4 for options; hash routes allow deep links; desktop rail shows due and new counts;
practice can be scoped to a level.
Weak: no search-within-lesson, no jump-to-level from the rail, no keyboard shortcut for "start the
recommended action".

### Aesthetic and minimalist design
Good: three surface levels, one scene per screen, one accent per view, no decorative illustration.
Weak: Profile is the densest screen (eight secondary links plus stats); it is a hub by design, but it
is the one screen where a learner must scan rather than read.

### Help users recognise, diagnose and recover from errors
Good: a wrong answer shows the correct meaning, the Persian gloss and (for spelling) the correct
spelling; feedback never advances on its own; the mistake history records the chosen answer.
Weak: a wrong spelling gives no diff highlighting — only the correct spelling. Levenshtein-style
highlighting would help and is not implemented.

### Help and documentation
Good: About states version, curriculum source, licensing risk and privacy; settings state FSRS facts;
the offline screen lists exactly what works and what does not.
Weak: no contextual help inside a session (by design — focus mode), so a confused learner's only
route is to exit.

## 3. Open concerns for user testing

1. **Dock labels at 11px** may be too small on a phone held at arm's length.
2. **Rating keys** pack label, interval and number into a small area; density may hurt.
3. **Persian search discoverability**: will a learner think to type Persian into a dictionary whose
   placeholder says "Search English or Persian…"? The caption may not be read.
4. **Lesson length**: 24 steps may feel long at A1 even though it is short in minutes.
5. **The "preference, not placement"** message may still be read as a placement result.
6. **Session exit**: does the confirmation feel like a penalty? Wording is neutral, but the sheet is
   an interruption.

## 4. Recommended next studies (Stage Two)

- Moderated task test with 5–8 Persian speakers: first lesson, first review, find a word, recover
  from a wrong answer.
- Unmoderated first-run recording (10 participants) to see where onboarding is abandoned.
- Comprehension test of the four level descriptors and the mastery definition.
- Arabic/Persian keyboard test for dictionary search with a real Persian keyboard layout.
