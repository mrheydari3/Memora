# Memora 5.0 — mobile-first UI/UX redesign plan

Status: **shipped in 5.0.0** on 12 December 2026. Phases 0 to 7 were built on
their own branches and merged in order; the evidence, the environment sweep and
the four checks that need a real phone are in §8 and
`docs/release/5.0.0/README.md`.

Audience: the person who will implement it, and the person who will review it.

## Contents

1. Prioritized audit — 4 × P0, 20 × P1, 12 × P2, and the three journeys
2. Proposed navigation map — the four-tab hypothesis and its test
3. Screen-by-screen redesign — 24 routes and 9 modes
4. Annotated wireframes — three journeys
5. Components and design tokens
6. Implementation phases with acceptance criteria
7. Test checks — six environments

Appendices: route and mode coverage, what must not change, decisions and risks,
evidence index.

---

## 0. Scope, constraints and evidence

### 0.1 What this plan may change

Navigation, layout, components, spacing, type, colour roles, motion, copy and
screen states. The app stays dark-only, stays English-facing with Persian
learning content, and keeps the **Phosphor Duotone** icon pack as the only icon
family.

### 0.2 Hard constraints

| Constraint | What it means for this plan |
| --- | --- |
| Learning behaviour | Same scheduler, same step order in a lesson, same review limit, same rating meaning. The UI may name these facts; it may not change them. |
| Saved progress | No change to storage keys, chunking, the v4 root, the FSRS-7 records or the learning ledger. |
| Data formats | No new backup format, no migration, no re-shaping of stored data. Old local data is dropped, never migrated. This plan only re-presents the existing v4 backup and the existing scheduler switch. |
| Offline | Every screen that works offline today keeps working offline. No new network dependency. |
| Deep links | Every URL that resolves today resolves after 5.0, with the same target. `/library` stays a redirect. The 404 route stays a route. |
| Fixed assets | Phosphor Duotone only. Same registry, same two-tone rule, no second icon set. |
| Not in scope | Browser engines other than iPhone Safari and Android Chrome. Long-press gestures. A new data model. A light theme. A new logo. |

### 0.3 What I inspected

Routes and screens: all 26 files under `app/`, including the four tab screens,
`session.tsx` (1,057 lines), `results.tsx`, `review.tsx`, `dictionary.tsx`,
`word/[id].tsx`, `level`, `unit`, `lesson`, `saved`, `difficult`, `statistics`,
`achievements`, `settings` plus its two children, the two labs and the 404.

Shell and system: `app/_layout.tsx`, `app/(tabs)/_layout.tsx`,
`components/Screen.tsx`, `components/Screen` insets, `components/v4/index.tsx`,
`components/RatingButtons.tsx`, `components/session/SessionDock.tsx`,
`components/session/VocabCard.tsx`, `components/session/AnswerTile.tsx`,
`components/session/ListeningPrompt.tsx`, `components/SessionConflict.tsx`,
`components/SearchBar.tsx`, `components/AppText.tsx`, `components/LiquidTabBar.tsx`,
`hooks/useTextScale.ts`, `hooks/useResponsive.ts`, `services/viewport.ts`,
`services/navigation.ts`, `global.css`, `app.json`.

Design values: `theme/palette.js`, `theme/tokens.ts`, `theme/v3.ts`,
`tailwind.config.js`, `docs/design-system.md`, `docs/navigation-v4.md`.

Behaviour: `services/engines/recommendation.ts`, `services/engines/session.ts`,
`services/engines/exercises.ts`, `services/engines/persian.ts`,
`app/settings/index.tsx` (backup, restore, scheduler switch).

Tests: `tests/e2e/a11y.spec.ts` (the 24-route census), `shell.spec.ts`,
`session-chrome.spec.ts`, `session-stability.spec.ts`, `practice-feedback.spec.ts`,
`practice.spec.ts`, `review-start.spec.ts`, `phase8.spec.ts`, `phase13.spec.ts`,
`tests/boot/*`, `docs/e2e-known-red.md`, `docs/release/4.4.0/README.md`.

Screenshots: `docs/release/4.4.0/README.md` names the before/after pairs for 19
screens at 320, 390 and 1440, plus WebKit at 390. `screenshots/` holds no image
files in this checkout, so this plan relies on the rendered geometry asserted in
the specs above (footer positions, 44 px targets, 200 % overflow, safe-area
insets) rather than on picture review. Any claim below that depends on a visual
detail names the test or the file that states it.

### 0.4 How to read the audit

- **P0** — a journey breaks, or the learner can lose work or trust.
- **P1** — the daily loop costs a press, a scroll or a moment of doubt.
- **P2** — consistency and polish. Fix in the same pass only if the file is open.

---

## 1. Prioritized audit

### 1.1 Summary

| ID | Route | Severity | Problem in one line |
| --- | --- | --- | --- |
| A1 | `/session` | P0 | One control, "Close session", ends practice but pauses a lesson or review, and says neither. |
| A2 | `/session` | P0 | With the keyboard open, the only action ("Check answer") sits in a dock the page never lifts above the keyboard. |
| A3 | `/settings` | P0 | A restore reloads the page before its confirmation can be read, so the learner never sees whether it worked. |
| A4 | `/home` | P0 | On a 320 px phone at 200 % text the hero's review figure is the one number that does not zoom, and the hero pushes the only Review link below the fold. |
| B1 | `/home` | P1 | A learner with no history reads "Continue your path" and "Continue learning". |
| B2 | `/home`, `/review`, `/profile` | P1 | The same due count is printed up to six times across three screens. |
| B3 | `/home` | P1 | "This week" repeats the Statistics chart; "Word of the day" competes with the first lesson. |
| B4 | `/home` | P1 | Two unlabeled icon actions in the app bar; the only way to search is a magnifier. |
| B5 | `/practice` | P1 | Nine full-width 116 px mode cards: choosing a mode is a scroll, not a choice. |
| B6 | `/practice` → `/session` | P1 | The chosen scope (A1…C1, All) disappears in the session and in the result. |
| B7 | `/session` | P1 | Quick Recall shows a per-card timer; Speed Challenge promises "no timer" and has none. |
| B8 | `/session` | P1 | Four rating tiles in 280 px: at 200 % each is 64 px wide, the interval truncates and the row grows past its reserved slot. |
| B9 | `/session` | P1 | After a rating nothing says which interval was applied, and Undo is in the opposite corner from the action. |
| B10 | `/practice`, `/review`, `/lesson`, `/difficult` | P1 | The "session already active" panel offers four equal buttons, one of them destructive. |
| B11 | `/level`, `/unit` | P1 | "Continue" opens the lesson page (second press) while the lesson rows on the same screen start the session. |
| B12 | `/home` | P1 | "Next lesson" starts a session, or, if any session exists, silently opens a different one. |
| B13 | `/dictionary` | P1 | Search stops at 60 rows with no total and no "more"; filters run after the cap. |
| B14 | `/dictionary`, `/word` | P1 | A row cannot save a word; saving takes three screens and gives no confirmation. |
| B15 | `/saved`, `/word` | P1 | "Practise saved words" opens Practice with no saved scope; the word page's primary button opens a list, not a run. |
| B16 | `/statistics`, `/difficult` | P1 | Persian and English are concatenated into one string, so punctuation and digits reorder. |
| B17 | `/settings` | P1 | The restore row does not say what the learner loses, and the destructive row comes first. |
| B18 | `/settings` | P1 | The scheduler switch shows one text line, no progress and no cancel, and warns "leave this screen open". |
| B19 | `/profile` | P1 | Settings has two identical doors; "Ready to review" is a number with no action. |
| B20 | `/results` | P1 | Missed words are flat text, so "To revisit" has no destination; "Next lesson" opens a page, not a lesson. |
| C1 | `/learn` | P2 | The hero states level, coverage, counts, due and completion, then the level list repeats coverage. |
| C2 | `/achievements` | P2 | Each milestone prints progress three times. |
| C3 | `/statistics` | P2 | The empty state says "in this range" but there is no range control. |
| C4 | `/level`, `/unit` | P2 | Unit completion is printed twice (tag and meta). |
| C5 | `/settings` | P2 | The hero ledger repeats You's three figures. |
| C6 | `/` `+not-found` | P2 | The 404 uses v3 surfaces and says "decks", a word this app no longer has. |
| C7 | `/level`, `/unit`, `/lesson`, `/review`, `/saved`, `/achievements`, `/profile`, `/practice` | P2 | Text-only loaders where the design grammar says skeleton. |
| C8 | `/settings/offline` | P2 | Install and update are four taps deep and never appear on Today. |
| C9 | `/home` | P2 | The offline banner is a third copy of a sentence Settings and the storage notice already hold. |
| C10 | `/haptics-lab`, `/interaction-lab` | P2 | Dev benches carry product chrome and no "developer build" marker. |
| C11 | `/library`, `/` | P2 | The redirect renders nothing while storage hydrates. |
| C12 | `/session` | P2 | The header title and the progress caption name the same kind ("Review" / "Scheduled review"). |

### 1.2 P0 findings

#### A1 — The exit control hides three different outcomes

**Route:** `/session` — `app/session.tsx`, `closeSession()`, and the header's
`<HeaderIcon icon="x" label="Close session" …>`.

**What is wrong.** One label, "Close session", covers three outcomes:

- practice: `discard()` — the run ends, its result is not written;
- lesson and review: `pause()` — the work is kept and the session can resume.

Then every kind does `router.replace('/home')`. The only hint is the dock's
standing line, "Practice never changes your review schedule.", which describes
the schedule, not the run. A learner who wants to stop for a moment cannot tell
whether tapping X is safe.

**Why it hurts.** This is the one irreversible-feeling control in the product.
Practice is the only place where a tap loses work, and it looks exactly like the
two places where a tap keeps it. `tests/e2e/review-start.spec.ts` exists because
an abandoned practice run already blocked Review once.

**Fix in 5.0.** Name the action per kind in the header, and confirm it in place:
"Pause lesson", "Pause review", "End practice". The practice confirmation names
the loss ("This run ends and its result is not saved. Your schedule does not
change."). See §3.5.5.

#### A2 — The keyboard covers the only action on a typing step

**Route:** `/session` — `app/session.tsx` (`StepView`, spell and cloze),
`components/session/SessionDock.tsx`, `services/viewport.ts`.

**What is wrong.** The typing step puts the input in the stage and "Check answer"
in a fixed footer. The stage has `Screen scroll={false}` and `flex: 1`. The
viewport service reads `window.visualViewport` but deliberately never sizes from
it (`services/viewport.ts`, "read but never sized from"), so when iOS opens the
keyboard the layout still believes the page is 844 px tall. The footer stays at
the layout bottom, under the keyboard. The input is focused by a timer after
80 ms, which iOS may refuse to honour without a user gesture, so the learner can
land on a step whose field is not focused and whose button is hidden.

**Why it hurts.** Spelling and cloze are two of the nine modes, and both appear
inside a lesson (`buildLessonSteps` inserts cloze every third word and spelling
every fifth). A learner cannot finish the step without dismissing the keyboard,
and the flow gives no reason to think that is required.

**Fix in 5.0.** For typed steps the action moves in-flow, directly under the
input, and the dock keeps only the note. The stage becomes a real scroll region
that scrolls the focused field into view, and the footer is lifted by the
keyboard inset only while a field has focus. See §3.5.6.

#### A3 — A restore finishes with no receipt

**Route:** `/settings` — `app/settings/index.tsx`, `applyPending()`.

**What is wrong.** On success the code sets a notice and reloads immediately:

```text
setDataNotice('Backup restored. Reloading…');
window.location.reload();
```

`dataNotice` is React state. The reload destroys it. After the reload the learner
sees the same Settings screen, at the same scroll offset, with no confirmation.
The same pattern covers "Recover previous progress" and the native branch.

**Why it hurts.** Restore replaces the whole library. It is the most destructive
action in the app, it already asks for confirmation, and then it gives no
evidence that it ran. The next screen a learner checks is Statistics, where a
wrong restore looks like "my progress is gone".

**Fix in 5.0.** A **restore receipt** that survives the reload: a `?restored=…`
marker on the Settings URL (a query on an existing route, not a new route), read
once, rendered as a receipt card with words, reviews and the snapshot time, and
removed from the URL after it is shown. The receipt replaces the ephemeral
`dataNotice` for restore only. See §3.9.3.

#### A4 — The one number on Today ignores text zoom, and Review sits below the fold

**Route:** `/home` — `app/(tabs)/home.tsx`, the hero figure.

**What is wrong.** The hero figure is drawn with an inline pixel size
(`fontSize: wide ? 56 : 44`, `lineHeight: 48`), not with the rem type scale. At a
200 % browser text size every other word on the page doubles and this number
stays 44 px. `typography.metric` is used the same way on `/review` and
`/results` (56/58 px inline), so the three most important figures in the app are
the three that do not grow. The existing checks (`phase13.spec.ts`,
`session-stability.spec.ts`) assert no overflow and no overlap; they do not
assert that the hero figure grew.

At 320 × 700 with 200 % text the hero block is roughly 330–380 px tall (figure,
caption, reason, button, reason line), the goal pane follows, then "Next
lesson", and the quiet row with `today-review-link` lands past the first screen.
`tests/e2e/shell.spec.ts` proves the link works at 390 × 844 at default text; it
does not prove it is above the fold at 320 / 200 %.

**Why it hurts.** The figure is the reason the learner opened the app. If it is
the only text that does not scale, the page fails the reader who needs scaling
most, and the review entry disappears behind two other blocks.

**Fix in 5.0.** All display figures use rem steps (`display`, `display-s`,
`metric`), with a `clamp()` ceiling so a 320 px column cannot overflow. Today
puts the review action in the app bar as a labelled pill with its count, so the
entry is reachable without scrolling at any text size. See §3.2 and §5.3.

### 1.3 P1 findings

#### B1 — First-run copy assumes a past

**Route:** `/home`. **Where:** `services/engines/recommendation.ts`, the `learn`
branch (`eyebrow: 'Continue your path'`, `cta: view.goalComplete ? 'Keep
learning' : 'Continue learning'`), rendered by `home.tsx`.

**Wrong.** A learner with `introduced === 0` and no session gets "Continue your
path", "20 new words today" and "Continue learning". Nothing has started, so
"continue" is false.

**Why it hurts.** The first screen asks the learner to continue something they
have not begun. It also promises 20 new words while the first lesson holds 12
(`lesson/l-a1-01`, "Words 1–12"), so the recommendation cannot meet its own
number in one press.

**Fix.** When `view.introduced === 0`, the hero reads "Your first lesson",
meta "A1 · Lesson 1 · 12 words · about 4 min", CTA "Start Lesson 1". The goal
moves below the lesson until the first lesson is complete.

#### B2 — The due count is printed six times

**Routes:** `/home`, `/review`, `/profile`.

| Place | Copy |
| --- | --- |
| Today hero figure | "4 words ready" |
| Today hero meta | "4 overdue · start with the oldest" |
| Today quiet link | "Words to review (4)" |
| Review app-bar tag | "4 overdue" or "On schedule" |
| Review hero eyebrow + figure + CTA | "Ready today", "4", "Review 4 words" |
| Review section meta | "4 waiting" |
| You stat | "4 Ready to review" |

**Why it hurts.** A page with one action should have one number. Five prints of
"4" make the learner check whether they differ, and the quiet link is the copy
that sits below the fold.

**Fix.** One print per screen. Today: the hero figure, and a bar pill with the
same number as the action. Review: the tag (overdue state) and the button; the
hero figure goes. You: the "Ready to review" stat becomes a link with the count
in its name, or it goes.

#### B3 — Today duplicates Statistics, and the word of the day competes

**Route:** `/home`. **Where:** `home.tsx` "This week" pane and "Word of the day";
`statistics.tsx` "This week" pane.

**Wrong.** Both screens draw the same seven-day `MiniBarChart` from
`view.activity`, with the same labels and the same "N reviews" meta. The word of
the day is `pool[day % pool.length]` from the current level, unrelated to the
lesson the hero recommends.

**Why it hurts.** A chart on Today is not an action; it competes with the hero
and duplicates a page that exists. The word of the day invites a detour at the
moment the learner has decided to start.

**Fix.** Remove the chart from Today. Keep "Word of the day" only after the
first completed lesson, below the quiet row, and label it as an aside.

#### B4 — The app bar hides the only search behind a glyph

**Route:** `/home`. **Where:** `home.tsx` actions: `magnifying-glass` (dictionary)
and `chart-bar` (statistics).

**Wrong.** Both are icon-only in the top-right. The dictionary is the start of
Journey 3 and has no visible name. Statistics is also a row in You, so the second
icon has a second door while search has one unlabeled one.

**Why it hurts.** A new learner does not know a magnifier also searches Persian.
The two icons also sit beside the brand, at the same visual weight as the page
title, while the hero below owns the real action.

**Fix.** The app bar holds at most one action. Today's is the **Review pill**
(when due) or **Search** (when not). Statistics moves to You only. Search gets a
text label in its accessible name and a visible "Search" word when there is
room.

#### B5 — Practice is a scroll of nine full-width cards

**Route:** `/practice`. **Where:** `app/(tabs)/practice.tsx`, `ModeCard`
(`minHeight: 116`, `flexBasis: 250`, `maxWidth: '100%'` on a phone).

**Wrong.** Nine cards × 116 px plus gaps is about 1,050 px of mode list. With the
hero (about 200 px) and the scope row (about 100 px), a 390 × 844 screen shows
the hero, the scope and one and a half modes. "Listening — Needs Speech" and all
modes after the third are below the fold. Each card carries a two-line blurb.

**Why it hurts.** The screen's purpose is to choose. A choice that needs four
scrolls is a list, and the disabled state of Listening is invisible until the
learner reaches it.

**Fix.** A 2 × 5 grid of compact tiles (icon, title, one-line meta), with the
recommended mode first as one wide card. The blurb moves to a single line under
the title on the wide card, and to the mode's start state on the others. See
§3.4.

#### B6 — The chosen scope vanishes

**Route:** `/practice` → `/session` → `/results`. **Where:** `practice.tsx`
(`scope`), `sessionBase` (`scope`), `session.tsx` header, `results.tsx` footer.

**Wrong.** `activeScope` is stored on the session, but the session header prints
only the kind and the mode label, and Results prints only the mode.

**Why it hurts.** Two runs of "Quick Recall" (A1 and All) are indistinguishable
while they run and afterwards. If a learner picks the wrong scope, nothing on
the next screen lets them notice.

**Fix.** The session's progress caption reads "Quick Recall · A1". Results'
footer reads "Quick Recall · A1 · finished 14:20". The scope chip row on
Practice is a real segmented control with the current value visible, not a set of
equally weighted pills.

#### B7 — Quick has the timer that Speed denies

**Route:** `/session`. **Where:** `session.tsx`, `cardTimer = session.kind ===
'practice' && session.mode === 'quick'`; `services/engines/exercises.ts`,
`speed.blurb = 'Six quick questions, no timer.'`.

**Wrong.** Quick Recall draws a per-card clock in the header. Speed Challenge,
the mode named for speed, draws none and states "no timer".

**Why it hurts.** The two modes contradict each other in the same list, and the
timing affordance lands where the learner did not ask for it.

**Fix.** Remove the clock from Quick. Add one total elapsed time to Speed,
shown in the header as "0:42" and in the result; keep it out of the schedule.
Alternatively keep both untimed and delete the `cardTimer` branch. Either way,
copy and behaviour agree.

#### B8 — Four ratings do not fit 320 px at 200 % text

**Route:** `/session`. **Where:** `components/RatingButtons.tsx` (four `flex: 1`
tiles, `gap: 8`, `paddingHorizontal: 4`, preview `numberOfLines={1}`);
`components/session/SessionDock.tsx` (reserved `sessionAction: 56`).

**The arithmetic.**

- 320 px − 2 × 20 px gutter = **280 px** of content.
- 280 − 3 × 8 px gaps = 256; ÷ 4 = **64 px** per tile; minus 8 px padding =
  **56 px** of inner width.
- At 200 %, `bodySm` is 26 px. "Again" measures roughly 66–72 px in Inter
  semibold, so it cannot sit on one line; it wraps inside a 56 px box.
- The interval line (`preview.label`, e.g. "2.5 mo") is `numberOfLines={1}`, so at
  200 % it truncates.
- The tile grows from 56 px to about 84–96 px, inside a slot reserved at 56 px,
  so the dock grows by 28–40 px and the stage loses that height.

**Why it hurts.** The four ratings are the only decision on a review card. At the
largest text size they become four narrow columns with clipped secondary text,
pushing the answer card up.

**Fix.** A 2 × 2 grid whenever the effective text scale is ≥ 1.5 or the width is
< 340 px: 136 px per tile, label on one line, interval on one line, 68 px tall,
two rows = 144 px. That is 88 px more than the reserved 56 px, so the dock's
reserved action slot becomes 144 px at large text and the stage scrolls. At
200 % the interval line hides and the applied interval is echoed in the note
line after the tap (§3.5.4). The accessible name always carries the interval, so
nothing is lost to a screen reader.

#### B9 — A rating has no echo, and Undo is far away

**Route:** `/session`. **Where:** `session.tsx`, `note` returns `undefined` when
`step.kind === 'rate'` and `session.revealed`; the Undo control lives in the
`PageHeader` actions and only for `session.kind === 'review'`.

**Wrong.** Before the tap, each tile previews its interval. After the tap the
card changes, and nothing states which interval was applied. Undo exists, but it
is in the top-right corner, at the same 44 px as a glyph, while the action was at
the bottom.

**Why it hurts.** The learner cannot confirm the most consequential tap in the
product, and the remedy sits at the opposite end of the phone.

**Fix.** The note slot (already reserved, already announced) becomes the receipt:
"Good · next in 3 days" with an **Undo** text action in the same line, for the
first frame of the next card. Undo stays in the header too, for a late change.
The note never restates the answer.

#### B10 — The conflict panel is four equal buttons

**Route:** `/practice`, `/review`, `/lesson/[id]`, `/difficult`. **Where:**
`components/SessionConflict.tsx`.

**Wrong.** "Resume session", "Start Quick Recall", "Discard session", "Cancel"
are four buttons of the same family, wrapped, above the page's hero. At 320 px
they become two or three rows, and "Discard" sits beside "Resume".

**Why it hurts.** The moment is a decision about work in progress, and the panel
reads as a menu. The destructive option has the same weight as the safe one.

**Fix.** A two-action choice with the work named: "You have Review in progress ·
6 of 12 · resumed 2 minutes ago". Primary **Resume**. Secondary **Start over**
opens a second step that names what is discarded. **Cancel** is a text button.
The panel sits where the learner pressed, not above the fold.

#### B11 — "Continue" opens a page, not the lesson

**Routes:** `/level/[code]`, `/unit/[id]`. **Where:** `level/[code].tsx` hero
`Button … onPress={() => pushOnce(router, '/lesson/' + next.id)}`; `unit/[id].tsx`
hero `Button … pushOnce(router, '/lesson/' + next.id)`. Both screens already
define `beginLesson()`, and the lesson rows use it.

**Wrong.** On one screen, the top button opens the lesson detail and the lesson
rows start the session. The detail page then asks "Start lesson" again.

**Why it hurts.** Two presses and two identical labels for one intention, and
the same screen teaches two different behaviours.

**Fix.** Every control labelled "Continue"/"Start" starts the session. The
lesson detail keeps its job (words, steps, time) and its own "Start lesson"
button, reached by opening the lesson by name, not by the primary button.

#### B12 — "Next lesson" can open a different session

**Route:** `/home`. **Where:** `home.tsx`, `openNextLesson()`:

```text
if (state.session) { pushOnce(router, '/session'); return; }
```

**Wrong.** If any session exists (a review, or another lesson), the row labelled
"Next lesson · X" opens that session instead. The purpose changes without a label
change.

**Why it hurts.** The learner chose the next lesson and got a review. On a phone
this is a silent wrong turn, and Back returns to Today rather than the row.

**Fix.** If a session exists, the row is not shown; the hero is "Unfinished
session" and owns Resume. If the row is shown, it starts the lesson it names.

#### B13 — Search hides its own limit

**Route:** `/dictionary`. **Where:** `app/dictionary.tsx`, `MAX_RESULTS = 60`
and `searchCurriculum(ALL_ENTRIES, query, 500)`; the count line prints
`${results.length}${results.length === MAX_RESULTS ? '+' : ''} result…`.

**Wrong.** The search collects 500 hits, filters them, then slices 60. The status
line says "60+ results" with no total and no way to see the rest. A broad Persian
query hides matches behind the cap, and the level filter can empty the visible
page while more matches exist outside the 500.

**Why it hurts.** The dictionary is the answer to "what does this word mean".
A capped list that says "60+" is a dead end in the one place that must not have
one.

**Fix.** A visible total from an unfiltered pass, then paging by 50 with a
"Show 50 more" button (44 px). Filters apply to the full set, not the first 500.
An empty filter result says which filter did it and offers "Clear filters".

#### B14 — The dictionary cannot save

**Routes:** `/dictionary`, `/word/[id]`. **Where:** `components/v4/index.tsx`
`WordRow` (right slot is a status tag); `app/dictionary.tsx` (rows call
`pushOnce('/word/…')`); `word/[id].tsx` (save is the app-bar `SavedButton`).

**Wrong.** Saving a word means: open the row, find the bookmark in the top-right,
tap it, and read a fill state as the only confirmation. The dictionary row has no
save, and the word page's most prominent button is "Practise difficult words".

**Why it hurts.** Journey 3 ends with an action that looks like a state, not a
result. A learner cannot tell "saved" from "selected", and cannot undo a
mis-tap.

**Fix.** Each dictionary row gets a separate 44 × 44 bookmark button beside the
row button (two targets, not nested). Saving shows a 4 s toast: "Saved · سلام"
with **Undo**, announced politely. The word page keeps the app-bar bookmark and
demotes "Practise difficult words" to a quiet link.

#### B15 — "Practise saved words" does not practise saved words

**Routes:** `/saved`, `/word/[id]`. **Where:** `saved.tsx` button pushes
`/practice`; `word/[id].tsx` button pushes `/difficult`.

**Wrong.** The label promises a run of saved words; the action opens the Practice
hub, where no "Saved" scope exists (scopes are All, A1…C1). The word page's
"Practise difficult words" opens the Difficult list, not a run.

**Why it hurts.** Both are label/action mismatches at the end of a journey. The
learner arrives at a hub and must choose again, and cannot choose what the label
said.

**Fix.** `/saved` gets "Practise these N words", which starts a practice session
over the saved pool. This needs one new internal scope value; it does not change
the stored data shape or the scheduler. Until that exists, relabel the button
"Open Practice". The word page's link becomes "Open Difficult words".

#### B16 — Persian and English share one string

**Routes:** `/statistics`, `/difficult`. **Where:** `statistics.tsx`,
`subtitle={`${word.fa} · ${entry.reasons.join(' · ')}`}`; `difficult.tsx` reason
tags under a `WordRow`; `components/v4/index.tsx` `Row` (a single `subtitle`
string).

**Wrong.** A Persian gloss and an English reason list are concatenated into one
LTR paragraph. Bidi reordering decides where the separator and the digits land,
so the reason can appear before the gloss, or the "·" can attach to the wrong
run. `AppText` passes `lang` but no `dir`, and there is no per-run isolation in
the component.

**Why it hurts.** The screens that explain *why* a word is difficult are the ones
where the explanation can arrive in the wrong order. `phase8.spec.ts:220` already
asserts `dir="rtl"` and `unicode-bidi: isolate` on `[lang="fa"]`; that contract
must hold for every new composite line, not only the word page.

**Fix.** Never concatenate. Every gloss is its own `GlossRun`
(`lang="fa" dir="rtl"`, `unicode-bidi: isolate`, line-height ≥ 1.85). Reasons
are separate `Tag`s on their own row. Numbers and counts stay in LTR runs. See
§5.4.

#### B17 — Restore does not say what is lost

**Route:** `/settings`. **Where:** `settings/index.tsx`, `confirmText` and the
Data chapter order (Export, Recover, Restore last).

**Wrong.** The confirmation says what the backup holds and that a snapshot is
taken, but not what the *current* library holds, so "3,120 words replaced by 12"
reads the same as the reverse. The destructive row is a normal `SettingsLine`
with no warning tone.

**Why it hurts.** A learner restoring an old backup cannot compare, and the row
that replaces everything looks like "Export".

**Fix.** The confirmation is a sheet with a two-column ledger (this device / this
file: words, reviews, days studied) and a warning-toned primary "Replace my
progress". The snapshot promise is one line under it. See §3.9.3.

#### B18 — The scheduler switch has no progress and no way out

**Route:** `/settings`. **Where:** `settings/index.tsx`, `switchScheduler()`,
`ENGINE_PHASE_TEXT`, the running chapter ("Leave this screen open until it
finishes").

**Wrong.** Four phases are printed as text in two places (the Memory engine
chapter and the running chapter). There is no step indicator, no cancel, and no
statement of what happens if the learner leaves. The return path warns that
answers after the switch are dropped, but not how many.

**Why it hurts.** A 6,080-word operation that must not be interrupted asks the
learner to trust a sentence. It also blocks the screen for an unknown time.

**Fix.** A four-step rail (Reading · Rebuilding · Writing · Verifying) in one
place, the word count, and "Safe to leave: no. The switch continues only while
this page is open." A cancel is offered before the write phase; after it, the
copy says the switch will finish. The return confirmation states the exact
number of answers that will be dropped, computed before the confirm.

#### B19 — Two Settings doors, and a due count with no action

**Route:** `/profile`. **Where:** `profile.tsx`, the app-bar `gear-six` and the
"Settings" `Row` in "Your record"; `StatStrip` item "Ready to review".

**Wrong.** Settings is reachable twice on one screen. "Ready to review" is a
figure with no control, on the tab that has no review action.

**Why it hurts.** Two identical doors make the gear look like a different
destination. A due count on You invites a tap that does nothing.

**Fix.** Keep the gear only. The three figures become "Words started",
"Mastered" and "Streak"; the due count belongs to Today. If it stays, it is a
link to `/review` with the count in its name.

#### B20 — Results cannot open a missed word

**Route:** `/results`. **Where:** `results.tsx`, the "This session" rows are
plain `View`s; "Next lesson" pushes `/lesson/:id`.

**Wrong.** The page reports "To revisit N", lists N words, and none of them is
pressable. "Next lesson" opens the lesson detail, so the button labelled like the
Today action needs a second press.

**Why it hurts.** The moment after a session is when a learner wants to look at
the word they missed. The list is the right place, and it is inert.

**Fix.** Each row opens `/word/:id` (route unchanged). "To revisit" opens
`/difficult`. "Next lesson" starts the session, with the lesson page still
reachable by the row's title.

### 1.4 P2 findings (fix while the file is open)

- **C1 `/learn`.** The hero prints level, blurb, rail, "x of y words started ·
  n of m lessons done", a due tag and a completion tag. The level list then
  repeats coverage per row. Keep the hero's rail and one count; the rows keep
  coverage only.
- **C2 `/achievements`.** Each card prints a meter, a tag, "x of y recorded" and
  "Earned · x of y recorded". Keep the meter and one line. The hero's "Percent
  complete: 40 %" repeats its own meter.
- **C3 `/statistics`.** The empty state says "No activity in this range yet" but
  the page has no range control. Either add a range that fits the data already
  stored (7 / 30 / all time, computed in the view) or change the sentence.
- **C4 `/level`, `/unit`.** A unit prints "2/4 complete" in the meta and "2/4" in
  a tag. Keep the tag, drop the fraction from the meta.
- **C5 `/settings`.** The hero ledger repeats You's three figures. Settings is a
  desk drawer; its hero states the room and the device, not the course totals.
- **C6 `/settings`… 404.** `app/+not-found.tsx` uses v3 `Surface` and
  `ActionButton`, so it is the one page with the old geometry. Its copy says
  "Your decks and reviews are untouched" — this app has no decks since 4.0 — and
  the heading "This page moved on" is wrong for a typo. New copy: "We can't find
  that page", "Your progress is unchanged.", one primary "Go to Today", one
  secondary "Search words".
- **C7 Loading.** Eight routes use a text loader ("Reading level…"), while
  Home, Dictionary, Results, Statistics and Session use skeletons. The design
  grammar says the skeleton is the layout. Add skeletons to Level, Unit, Lesson,
  Review, Saved, Achievements, Profile and Practice; keep the text as the
  screen-reader label inside `SkeletonGroup`.
- **C8 `/settings/offline`.** Install lives four taps from Today and never
  appears there. Add a dismissible Today row after the third session, and an
  "Update available — reload" row in Offline & install with a matching bar.
- **C9 `/home`.** "Offline. Your curriculum, queue and progress are stored on
  this device." is a warning banner above the hero, and Settings and the storage
  notice each hold a version of it. The banner becomes a quiet inline line under
  the hero when offline is known, not a warning block.
- **C10 Labs.** `/haptics-lab` and `/interaction-lab` are in the 24-route census
  and the a11y sweep. They keep their routes and their redirect in production.
  Add a "Developer build" tag in the header and one "Back to Today" control, so
  a tester is never stranded. No product chrome is redesigned for them.
- **C11 Redirects.** `/` and `/library` render nothing while the router replaces
  the URL, under the splash. If storage is slow, the address bar shows
  `/library` on a blank canvas after the splash. Keep a one-line skeleton for the
  duration of the redirect.
- **C12 `/session`.** "Review" in the header and "Scheduled review" in the
  progress caption name the same kind. The caption becomes the scope line
  ("Quick Recall · A1"), which is new information.

### 1.5 The three journeys, traced on a 390 × 844 phone

Each line is a real screen reachable today. "Where" names the file or spec that
shows the problem.

#### Journey 1 — a new learner starts the first lesson

| # | Route | What the learner sees | Problem | Where |
| --- | --- | --- | --- | --- |
| 1 | `/` | Black launch layer, "Opening your local library…", no progress for up to 12 s | No "still working" state between 4 s and 12 s; a slow first load looks stuck. **P2** | `public/index.html` boot script, `app/_layout.tsx` `STARTUP_TIMEOUT_MS` |
| 2 | `/home` | "Continue your path", "20 new words today", "A1 · Lesson 1", button "Continue learning" | "Continue" with zero history; the goal (20) cannot be met by the lesson it recommends (12). **P1** | `services/engines/recommendation.ts` learn branch, `home.tsx` hero |
| 3 | `/home` | Hero, then goal, then next lesson, then quiet links | The hero's title and figure use raw px sizes (32 / 44), so at 200 % they do not grow; the quiet row moves below the fold. **P0** | `home.tsx` inline `fontSize`, `phase13.spec.ts` (no growth check) |
| 4 | `/session` | Header "Lesson 1", X labelled "Close session", "Lesson session", "0 of 24", the word card | "Close" does not say it pauses. The card shows a bookmark before the meaning is known. **P0** | `session.tsx` `closeSession`, `PageHeader` leading; `VocabCard.tsx` |
| 5 | `/session` | "Show meaning" → Persian gloss, two English examples → "Continue" | Two presses per word is the intended design; after the reveal the note and the button say the same thing ("Read both examples, then continue" / "Continue"). **P2** | `session.tsx` `note` and `advance` |
| 6 | `/session` | Choice: "hi" + four Persian answers; note "Choose one answer. Keys 1–4 work too." | Desktop key hint on a touch screen; the Persian answers are read in the order of the DOM, which is correct, but the tile's badge is the only number. **P2** | `session.tsx` note case `'choice'`, `AnswerTile.tsx` |
| 7 | `/session` | Pick → verdict inside the row → "Continue" | Good: nothing moves. This is the pattern 5.0 keeps. | `practice-feedback.spec.ts`, `session-chrome.spec.ts` |
| 8 | `/session` | Tap X at step 9 of 24 | Screen goes to `/home` with no sentence. Today then says "Unfinished session · Lesson 1 · 25 %". The learner learns the rule only after breaking it. **P0** | `session.tsx` `closeSession`; `recommendation.ts` `resume` |
| 9 | `/home` | "Next lesson · Lesson 2 · A1 · start it now" | Tap opens the *paused* session, not Lesson 2. **P1** | `home.tsx` `openNextLesson` |
| 10 | `/results` | "Lesson complete", 10 of 24, four stats, "Back to Today", "Next lesson" | "Next lesson" opens the lesson page, which asks again. Missed rows are not pressable. **P1** | `results.tsx` |

**Where the learner loses their place.** At step 8 the session's progress exists
only after the fact, on Today. At step 9 the label and the destination disagree.
At step 10 the summary cannot open the words it names.

#### Journey 2 — a returning learner reviews due words

| # | Route | What the learner sees | Problem | Where |
| --- | --- | --- | --- | --- |
| 1 | `/home` | "4 words ready", "4 overdue · start with the oldest", rail, "Review 4 words", reason line | The count is printed twice in the hero, and again in "Words to review (4)" below. **P1** | `home.tsx` hero, `QuietLinks`; `shell.spec.ts` "one press from Today" |
| 2 | `/review` (deep link) | Tag "4 overdue", eyebrow "Ready today", figure "4", "4 overdue · 0 of 20 reviews done today", meter, button, queue, record | The same page as Today's hero in a second voice. A learner cannot tell whether this is the queue or Today. **P1** | `review.tsx` |
| 3 | `/session` | "Review", "Scheduled review", "0 of 12", card with hidden meaning, "Say the meaning to yourself, then reveal." | The review limit (20/day) is never visible while reviewing. **P2** | `session.tsx`; `review.tsx` `plan.limit` |
| 4 | `/session` | Reveal → Persian gloss + examples → four ratings with intervals | At 320 / 200 % the tiles are 64 px, the interval truncates. **P0** | `RatingButtons.tsx`; `SessionDock.tsx` `sessionAction: 56` |
| 5 | `/session` | Tap "Good" → next card | Nothing says "next in 3 days"; Undo is top-right. **P1** | `session.tsx` `note`, header actions |
| 6 | `/session` | Tap X at 6 of 12 | Pauses; the screen says nothing and leaves for Today. **P0** | `session.tsx` `closeSession` |
| 7 | `/home` → `/review` | Hero "Unfinished session", then open the review page | The review button now opens a four-button conflict panel; "Discard" sits beside "Resume". **P1** | `SessionConflict.tsx`; `review.tsx` `begin` |
| 8 | `/review` | "Today's review limit is reached" | The session never said a limit existed, so the message arrives as a surprise. **P2** | `review.tsx` empty panel; `session.tsx` |

**Where the learner loses their place.** Step 5: no echo of the applied interval.
Step 6: the pause is invisible until the next screen. Step 8: a rule appears only
when it blocks.

#### Journey 3 — someone finds and saves a Persian word

| # | Route | What the learner sees | Problem | Where |
| --- | --- | --- | --- | --- |
| 1 | `/home` | A magnifier in the app bar, no word | The only search entry on Today is an unlabeled glyph. **P1** | `home.tsx` `HeaderIcon icon="magnifying-glass"` |
| 2 | `/dictionary` | Field "Search English or Persian", two chip rows, count line, rows | Two filter groups before the first result; the query is not in the URL, so refresh or Back from a word loses it. **P2** | `dictionary.tsx` local `query`/`filter`/`level` state |
| 3 | `/dictionary` | Type "سلام" | Results are capped at 60 with "60+ results"; no total, no "more". **P1** | `dictionary.tsx` `MAX_RESULTS`, `searchCurriculum(…, 500)` |
| 4 | `/dictionary` | A row: English title, Persian gloss, status tag, chevron | The row cannot save, though saving is what the journey wants. **P1** | `components/v4/index.tsx` `WordRow` |
| 5 | `/word/en-a1-0360` | Headword, level, "New", Persian, example, id, primary "Practise difficult words", Memory stats | The primary action is practice; the save is a top-right bookmark with no feedback. **P1** | `word/[id].tsx` |
| 6 | `/word/…` | Tap the bookmark | The icon fills. No text, no announcement, no undo. **P1** | `SavedButton` in `components/v4/index.tsx` |
| 7 | `/saved` | "1 word saved for later", row, "Practise saved words" | The button opens `/practice`, where no saved scope exists. **P1** | `saved.tsx` |
| 8 | `/dictionary` → "Saved (1)" | The same word again | The saved list exists in two places with two behaviours. **P2** | `dictionary.tsx` filter `saved` |

**Where the learner loses their place.** Step 2 (the query and filters are screen
state), step 6 (the save has no receipt) and step 7 (the promise of a run
becomes a hub).

---

## 2. Proposed navigation map

### 2.1 The four-tab layout is a hypothesis, not a decision

The approved shell is Today, Learn, Practice, You, with Review as a page
(`docs/navigation-v4.md`). 4.4 cut the fifth tab because Today's hero already
printed the review count and started the same review. That argument is sound, and
this plan does not re-open it by default.

It does add one requirement: **Review must be findable without scrolling**. The
hypothesis to test is:

> A learner who wants to review can start a review in one tap from Today, and in
> two taps from any other tab, without reading a label first.

If the test in §2.4 fails, the fallback is one of these, in this order:

1. Keep four tabs and make the Today bar pill persistent on all four tabs
   (it shows the count and opens `/review`). One component, no new destination.
2. Restore a fifth, **Review**, tab that opens `/review` and shows the count on
   its icon. This reverts a 4.4 decision and needs the 4.4 spec change reversed.
3. Rename the third tab from Practice to **Review**, and give Practice a
   second-level page. Rejected in advance: it hides nine modes behind a tab that
   does not name them.

### 2.2 Map

```text
                         ┌──────────────────────────────┐
        launch  /  ─────▶ │  Today            /home      │  tab 1
   /library ─────────────▶│  hero: the one action        │
                         │  bar: Review N  ·  Search    │
                         └───────┬──────────────┬───────┘
                                 │              │
             ┌───────────────────┘              └───────────────┐
             ▼                                                  ▼
   ┌──────────────────┐   ┌──────────────────┐   ┌────────────────────┐
   │ Learn   /learn   │   │ Practice         │   │ You      /profile  │  tabs 2–4
   │ path + levels    │   │ 9 modes + scope  │   │ record + settings  │
   └───┬──────┬───────┘   └────────┬─────────┘   └──┬──────┬──────┬───┘
       │      │                    │                │      │      │
       ▼      ▼                    ▼                ▼      ▼      ▼
   /level/:code  /lesson/:id    /session        /statistics  /achievements  /settings
       │             │              │                              │
       ▼             ▼              ▼                              ├─ /settings/tts
    /unit/:id  /word/:id      /results                             └─ /settings/offline
                    ▲
                    │
   /dictionary ─────┘        /saved    /difficult
        ▲                        │          │
        └── bar (Today, Learn)   └──────────┴──▶ /session (practice)

   /review  ◀── Today bar pill · Today quiet row · deep link
   /haptics-lab · /interaction-lab  ── dev only, redirect in production
   unknown path ──▶ +not-found
```

### 2.3 Route contract

Twenty-four route patterns stay addressable. No route is renamed or removed. The
parent and Back fallback matter because a refreshed page has no history
(`services/navigation.ts` `goBackOr`).

| # | Route pattern | Kind | Reached from | Back fallback |
| --- | --- | --- | --- | --- |
| 1 | `/` | redirect | launch, bookmarks | `/home` |
| 2 | `/home` | tab 1 | dock, `/` | — |
| 3 | `/learn` | tab 2 | dock | — |
| 4 | `/practice` | tab 3 | dock, Today, Results | — |
| 5 | `/profile` | tab 4 | dock | — |
| 6 | `/review` | page | Today bar, Today quiet row, deep link | `/home` |
| 7 | `/session` | runner | every start action | `/home` |
| 8 | `/results` | summary | end of a session | `/home` |
| 9 | `/dictionary` | page | Today bar, Learn bar, lesson page, 404 | current tab (`/home` or `/learn`) |
| 10 | `/word/[id]` | page | dictionary, saved, difficult, results, lesson, session card | the list it came from; `/dictionary` otherwise |
| 11 | `/saved` | page | You, dictionary, word | `/profile` |
| 12 | `/difficult` | page | You, Today quiet row, word, Results | `/profile` |
| 13 | `/level/[code]` | page | Learn, previous/next level | `/learn` |
| 14 | `/unit/[id]` | page | Learn, level | `/learn` |
| 15 | `/lesson/[id]` | page | Learn, unit, level, Results, deep link | `/learn` |
| 16 | `/settings` | page | You gear | `/profile` |
| 17 | `/settings/tts` | page | Settings | `/settings` |
| 18 | `/settings/offline` | page | Settings | `/settings` |
| 19 | `/statistics` | page | You | `/profile` |
| 20 | `/achievements` | page | You, You preview | `/profile` |
| 21 | `/library` | redirect | old links | `/home` |
| 22 | `/haptics-lab` | dev | direct URL in dev | `/home` (production: redirect) |
| 23 | `/interaction-lab` | dev | direct URL in dev | `/home` (production: redirect) |
| 24 | `+not-found` | catch-all | any unknown path | `/home` |

**Additive URL state (optional, no new routes):**

- `/dictionary?q=…&filter=learning&level=A1` — restores the list after refresh,
  makes Back from a word return to the same results, and gives a shareable search
  URL. Unknown or invalid params fall back to the defaults. No deep link that
  works today changes.
- `/settings?restored=backup` — the restore receipt (§3.9.3), removed from the URL
  after it is shown.

Nothing else gets a query. Sessions, results and word ids already live in the
path.

### 2.4 Testing the Review hypothesis

**Task.** Give a participant a phone with a seeded library: 12 due words, 1
overdue, 0 new. Say: "You have a few minutes. Please start today's review." Do
not say where it is.

**Sample.** 8–12 English speakers who use a phone daily; at least 4 who have not
seen Memora. Run it on an installed PWA at 390 px and on a 320 px browser tab.

**Measures.**

| Measure | Pass | Fail signal |
| --- | --- | --- |
| First tap | The hero CTA or the bar Review pill | A tap on Practice, You, Learn, or a scroll first |
| Time to session | Median ≤ 5 s, p90 ≤ 10 s | Median > 8 s |
| Mis-taps | ≤ 1 in 8 | ≥ 2 in 8 |
| Recall after 60 s | The participant can say where Review lives | "In Today, somewhere" |

The bar pill is the variable. Run version A (hero + quiet row only, today's
build) and version B (hero + bar pill). Five participants each, same script. B
ships if it moves first-tap success by 20 points or more, and if no participant
taps the pill expecting a new destination.

**Continuous check without telemetry.** Memora stores no analytics. Add one
local counter in the existing state only if a later decision needs it; this plan
does not add one. The research above is the evidence, and
`tests/e2e/shell.spec.ts` keeps the mechanical contract (the pill exists, has a
44 px target, names the count, and opens `/review`).

### 2.5 Four navigation rules for every screen

1. **One primary action.** It sits in the thumb zone (bottom third) or in the
   hero's own button. Everything else is a text link or a row.
2. **A row named by a place opens that place. A button with a verb performs it.**
   "Lesson 1 · 12 words" opens the lesson page; "Continue · Lesson 1" starts the
   session. This rule ends the current split where two controls with one label do
   two things (B11, B12).
3. **Back always has a parent.** A refreshed page has no history, so every stack
   screen declares a fallback (§2.3).
4. **The app bar holds at most one action.** No screen has two unlabeled glyphs
   beside its title (B4, B19).

---

## 3. Screen-by-screen redesign

Format: **Purpose**, **First** (what the eye lands on), **At once** (available
without a scroll), **On demand** (behind one press, a sheet or a disclosure),
**States**, **5.0 changes**. All sizes are CSS pixels at a 16 px root.

### 3.1 Shell, entry and the missing page

#### `/` — launch and first paint

**Purpose.** Hold the learner for the shortest possible time while the local
library hydrates, and never claim progress it cannot measure.

**First.** The wordmark, "Opening your local library…", one indeterminate rail.
**At once.** Nothing to press; the page is a wait, not a screen.
**States.** Normal (≤ 1 s), slow (> 4 s), failed (the root's error screen),
returning (`memoraReady` already set, so the layer is gone before paint).
**5.0 changes.** After 4 s the status line adds a second sentence: "This can take
a few seconds on a large library." After 12 s the root's error takes over, with
"Try again" and one secondary "Reload in a new tab". No percentage, no fake bar.

#### `/library` — redirect

**Purpose.** Keep the old address working. **First.** A one-line skeleton with
the Today header shape. **At once.** Nothing. **States.** Redirect, or the root
error if hydration failed. **5.0 changes.** The redirect reserves the Today
layout instead of rendering an empty canvas, so a slow hand-off never shows a
blank page with a stale URL.

#### `+not-found` — an unknown path

**Purpose.** Say what happened and offer one way back. **First.** A centred panel:
"We can't find that page", then "Your progress is unchanged."
**At once.** Primary "Go to Today"; secondary "Search words".
**On demand.** Nothing.
**States.** Any unmatched path; a stale bookmark from an older route.
**5.0 changes.** Rebuilt with v4 `V4Screen` + `EmptyPanel` (no v3 `Surface`), copy
without the word "decks", and the search action added (C6). The route stays the
expo-router catch-all.

#### Loading grammar

Every data screen uses the same three rules, already documented in
`docs/design-system.md` §6 and already implemented on Today, Dictionary, Results,
Statistics and Session:

1. The skeleton occupies the loaded box (same height, width, radius).
2. One shared shimmer; only `translateX` and `opacity` animate.
3. Reduced motion draws flat blocks; no fake words.

**5.0 change.** Level, Unit, Lesson, Review, Saved, Achievements, Profile and
Practice move from text loaders to skeletons that match their own layout (C7).
The text moves into `SkeletonGroup`'s label, so a screen reader still hears
"Reading level".

#### Storage notice and startup failure

**Purpose.** Tell the learner that local data is at risk without blocking the
work that still functions. **First.** On a phone, one inline row at the top of the
page body; on the wide layout, the existing floating row.
**States.** Read-only storage, quota warning, write failure, unrecoverable
library.
**5.0 changes.** Same placement rules (the root mounts one copy; a scrolling page
draws it). The unrecoverable screen gets three parts: what happened, what is safe
("Your saved library is still on this device"), and two controls ("Try again",
"Reload in a new tab"). The current third paragraph becomes a disclosure.

### 3.2 Today — `/home`

**Purpose.** Answer one question: "What do I do now?" It is not a dashboard.

**First.** The greeting line, then the scene hero: one eyebrow, one figure or
one title, one meta line, one button. At 390 × 844 the hero's button is fully
visible above the dock with no scroll.

**At once.** The hero action; the app bar's Review pill (when a queue exists); the
up-next row when the hero is a review.

**On demand.** The daily goal (below the fold on a phone), the quiet row
(Practice, Difficult words, Words to review), the word of the day.

**States.**

| State | Hero | Bar | Below |
| --- | --- | --- | --- |
| New learner | "Your first lesson" · A1 · Lesson 1 · 12 words · ~4 min · **Start Lesson 1** | Search | No goal until lesson 1 ends |
| Resuming | "Unfinished session" · Review · 6 of 12 · **Resume session** | Review N (if due) | Goal, no up-next row |
| Review due | "4 words ready" · reason line · **Review 4 words** | Review 4 | Goal, up-next row |
| Overdue | same, meta starts "2 overdue ·" | Review 4 | Goal, up-next row |
| Limit reached | "Review limit reached" · 20 of 20 · **Practise instead** | Review 0 (hidden) | Goal |
| Day complete | "Your day is complete" · **Practise for fun** | Search | Goal met line |
| Offline | The same plan, one quiet line under the hero: "Offline. Everything here is on this device." | unchanged | unchanged |
| Storage warning | One inline row above the greeting | unchanged | unchanged |

**5.0 changes.**

- One print of the due count. The hero owns it; the quiet row's review link
  appears only when the hero is *not* a review, and then it is the same number as
  a link, not a second figure (B2).
- The app bar's right side: the **Review pill** (`Review 4`, 44 px high, labelled
  "Review, 4 words ready") when the queue is non-empty, otherwise **Search**
  (`Search words`, 44 px). Statistics leaves Today and stays in You (B4).
- The week chart leaves Today (B3). The word of the day appears only after the
  first completed lesson, below the quiet row, with the label "Word of the day ·
  from A1".
- The hero figure becomes `display` (34/40 rem) and is capped with
  `clamp(2rem, 9vw, 2.75rem)`, so it grows at 200 % and never overflows 320 px
  (A4). `metric` (56) is used only at ≥ 700 px.
- "Next lesson" is shown only when no session exists, and it starts the lesson it
  names (B12).
- The offline banner becomes one quiet line under the hero (C9).
- First-run copy: "Your first lesson", not "Continue" (B1).

### 3.3 Learn, level, unit, lesson

#### `/learn` — the path

**Purpose.** Show where the learner is in the course and start the next lesson in
one press.

**First.** The hero: `A1 · Beginner`, one blurb line, the level rail,
`18 of 240 words · 3 of 78 lessons`, and the primary `Continue · Lesson 4` (which
starts the session).

**At once.** The hero button; the five level rows.
**On demand.** The current level's units and lessons (scroll), the course total
line.
**States.** No history (button "Start · Lesson 1"), level complete ("Revisit ·
…" plus a Level complete tag), open session (button "Resume session", no second
start), empty curriculum (cannot happen; the pack is bundled).
**5.0 changes.** The due tag stays in the hero, the per-row coverage stays in the
rows, and the row's own meter is the only repetition (C1). Lesson rows open the
lesson page by rule 2; the hero starts the session (B11). Search stays in the app
bar as the one action.

#### `/level/[code]` — one level

**Purpose.** Answer "what is in this level and where do I continue?"
**First.** Headline `A1 · Beginner`, three figures (started, learning, mastered),
the coverage meter, and `Continue · Lesson 4` as a **start** button.
**At once.** The start button; the unit list below.
**On demand.** Per-lesson word ranges and progress; previous/next level at the
bottom.
**States.** Unknown code → "That level does not exist" + "Go to Learn"; complete
level → "Revisit" copy; large text → unit headers stack.
**5.0 changes.** The hero button starts the session, like the rows on this page
already do (B11). A unit prints its completion once (C4). Per-lesson rows open
the lesson page (rule 2) and show one count.

#### `/unit/[id]` — one unit

**Purpose.** A short list of lessons inside one range.
**First.** Unit name, range, three tags (words, started, lessons), one meter, and
`Continue · Lesson 2`.
**At once.** The start button and the lesson rows.
**On demand.** Word counts per lesson.
**States.** Unknown id → empty panel; complete unit → success tag.
**5.0 changes.** Same rule as the level page: the hero starts, rows open details.
The lesson row loses its wide button (already true on phones) and keeps 56 px.

#### `/lesson/[id]` — one lesson, before it starts

**Purpose.** Let the learner inspect a lesson, then start it. It is the only
screen where the word list and the step count live.
**First.** Lesson name, `12 words · 24 steps · ~4 min`, progress, and **Start
lesson**.
**At once.** Start; back.
**On demand.** The 12 words, each opening `/word/:id`; the dictionary link.
**States.** In progress ("Resume session"), completed ("Practise this lesson
again"), another session active (conflict choice, §3.9.1), unknown id.
**5.0 changes.** The tag row is capped at three facts (started, steps, time);
"Completed" and "In progress" are one status, not two tags. The word rows keep
the Persian gloss as a `GlossRun`.

### 3.4 Practice — `/practice`

**Purpose.** Choose an exercise and a word scope, in one screen, without
scrolling to find out what exists.

**First.** The title "Practice", one line ("Words already on this device. Practice
never changes the schedule."), the **scope** control, and a recommended mode as a
wide card.

**At once.** All nine modes (2-column grid, compact), the scope.
**On demand.** Each mode's longer instruction, the recent-sessions list, the
"needs speech" explanation.

**States.**

| State | What changes |
| --- | --- |
| No words introduced | Hero: "Practice opens after your first lesson." Modes disabled with one reason, one button to Learn. |
| TTS off | Listening tile shows "Needs speech" and opens a one-line notice with "Open Speech settings". Not a dead tap. |
| Fewer than 4 weak words | Difficult tile explains the minimum; the rest stay enabled. |
| Open session | The tile press opens the conflict choice in place (§3.9.1), not four buttons. |
| Recent sessions | One collapsed line: "Last: Quick Recall · 8/10 · A1". |

**5.0 changes.** Nine compact tiles replace nine 116 px cards (B5). The scope is a
real segmented control (`All · A1 · A2 · B1 · B2 · C1`), sticky under the title,
and the chosen scope is printed in the session and the result (B6). The mode title
stays the tile's label; the blurb becomes one line on the wide card and a
first-step line in the session.

#### The nine modes

All nine run on `/session`; only the step differs. Exit copy is always "End
practice" (§3.5.5).

| Mode | Prompt (first) | Answer control | Note line | Special states |
| --- | --- | --- | --- | --- |
| Quick Recall | English headword, `display` at 390, centred | Four Persian tiles, full width, equal shares | "Choose one answer." (no key hint on touch; keys work silently) | No timer (B7) |
| Reverse Recall | Persian gloss in a `GlossRun`, `title`, centred | Four English tiles | "Choose the English word." | Long gloss wraps at 15 px; tile grows, grid scrolls |
| Spelling | Persian gloss + first-letter hint (`h··`), left aligned | Inline input (52 px) + **Check answer** directly under it | "Type the English word, then check." | Keyboard open: see §3.5.6 |
| Listening | A 64 px play control and "Audio only — the word is hidden." | Four Persian tiles, enabled after the first play | "Tap to hear the word again." | TTS off → the tile in Practice is disabled with a reason; inside a session, a failed voice says which voice is missing |
| Word Matching | Four English cells (left) and four Persian cells (right) | Tap one, then its pair; 48 px cells | "3 of 4 matched. Tap a word, then its meaning." | Wrong pair flashes 520 ms; matched cells lock and take a check; the round advances itself |
| Fill in the Blank | English sentence with a blank, left aligned | Inline input + **Check answer** | "Fill the blank, then check." | After check the answer is written into the sentence; the Persian hint sits below |
| Speed Challenge | English headword | Four Persian tiles | "Six questions. No per-card timer." | One total clock in the header, `0:42`; the result prints it; schedule unchanged |
| Difficult Words | English headword + eyebrow "From words you missed" | Four Persian tiles | "These come from words you missed." | Fewer than 4 weak words → Practice tile explains first; the session is never started empty |
| Mixed Practice | The next step's own prompt | The next step's own control | The step's own note | Header shows "Mixed · step 3 of 10"; no new component |

### 3.5 Session — `/session`

**Purpose.** One question, one answer, one next step. It owns the whole viewport.

#### 3.5.1 The frame

```text
┌──────────────────────────────────────────┐   safe-area top
│ (X)  Review            Undo       3 of 12│   56 px app bar
├──────────────────────────────────────────┤
│ Review · A1                        3 of 12│   24 px caption + meter
│ ███████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │
│                                          │
│            the step's own body           │   flex, min-height 0
│         (card, tiles, input, pairs)      │   scrolls only when needed
│                                          │
├──────────────────────────────────────────┤   dock, reserved 152 px
│  Good · next in 3 days        [ Undo ]   │   note slot 40
│  [        Continue / ratings        ]    │   action slot 64
│  Practice never changes your schedule.   │   promise 20
└──────────────────────────────────────────┘   safe-area bottom
```

**Rules.**

- The dock reserves from the first frame; answering changes colour and opacity,
  never geometry (`SessionDock.tsx`, `session-chrome.spec.ts`). 5.0 keeps this.
- The stage is `min-height: 0` and the only scroll region when content overflows.
- The header's left control is kind-specific (X with a name); the right slot holds
  Undo (review only) or the mode's clock (Speed only).
- Progress is steps, not words: `3 of 12`. The caption above it says kind and
  scope: `Review · A1`, `Lesson 4 · A1`, `Quick Recall · All` (B6, C12).

#### 3.5.2 New-word steps (`intro`)

**First.** "New word", headword at 34, part of speech + level, a hidden-meaning
bar, one button "Show meaning".
**After the reveal.** Persian gloss (`GlossRun`, 26/1.85), two English examples
with their own audio controls, one button "Continue".
**On demand.** Pronunciation; bookmark. Audio and bookmark sit inside the card, in
the top-right, as today (`VocabCard.tsx`).
**States.** TTS off → the speaker is present and says why; long example → the card
scrolls, the dock does not move; reduced motion → no card entrance.

#### 3.5.3 Choice steps

The current behaviour is the reference and stays: four full-width tiles between
the prompt and the dock, a verdict written inside the answered row, a disabled
Continue in the action slot from the first frame (`practice-feedback.spec.ts`,
`session-chrome.spec.ts`). 5.0 changes two things:

- the note line no longer advertises keys 1–4 on a touch screen;
- the tiles get a 4 px gap reduction at 200 % instead of growing a scrollbar
  under the last row, so all four answers can still be seen at once on a 390 px
  phone with the keyboard closed.

#### 3.5.4 Rating steps (review) and the four ratings

**First.** The headword and "Say the meaning to yourself, then reveal."
**After reveal.** Gloss, examples, and four ratings with their intervals.

**Layout.**

| Condition | Layout | Tile | Interval line |
| --- | --- | --- | --- |
| ≥ 390 px, text < 150 % | 4 across, gap 8 | 64–88 px wide, 56 high | visible, caption |
| 320–389 px, text < 150 % | 4 across, gap 6 | 61–70 px wide, 56 high | visible, caption |
| any width, text ≥ 150 % | 2 × 2, gap 8 | 136 px wide, 68 high | visible on the tile at 150 %; hidden at 200 % |
| any width, text ≥ 200 % | 2 × 2 | 136 px wide, 72 high | hidden; echoed in the note after the tap |

**Why 2 × 2.** At 320 px and 200 % the four-across row gives 56 px of inner width
for a 26 px word, so the label wraps and the interval truncates. 2 × 2 doubles the
width and keeps one line each. It costs 88–100 px of stage height, which the
stage can scroll. The accessible name keeps "Again, less than 10 minutes", so a
screen reader never depends on the visible interval.

**The echo.** After a rating the note slot shows `Good · next in 3 days` and an
**Undo** text action for that card (B9). The header keeps Undo too. Nothing else
on the card moves.

#### 3.5.5 Exit, pause, resume

| Kind | Header label | Dialog title | Body | Primary | Secondary |
| --- | --- | --- | --- | --- | --- |
| Lesson | `Pause lesson` | Pause this lesson? | "Your answers are saved. Today will offer Resume." | Pause | Keep going |
| Review | `Pause review` | Pause this review? | "6 answers are saved. Their next dates are already set." | Pause | Keep going |
| Practice | `End practice` | End this practice? | "This run ends and its result is not saved. Your review schedule does not change." | End run (warning) | Keep going |

The dialog is a bottom sheet: title, one paragraph, two controls, 44 px each,
Escape closes it, the primary is never first in the tab order for the destructive
case. Browser Back is unchanged: it leaves `/session` exactly as today, so no
history entry is added and no deep link changes. That is a deliberate trade: a
history entry for a dialog would make Back ambiguous on every phone.

After a pause, `router.replace('/home')` stays. Today's hero then reads
"Unfinished session · Review · 6 of 12 · started 4 minutes ago", so the state the
dialog promised is the first thing the next screen proves.

#### 3.5.6 Typing steps with the keyboard open (spelling, cloze)

**The problem.** A fixed footer under a keyboard that the layout cannot see
(A2). **The layout:**

```text
┌──────────────────────────────────────────┐
│ (Pause lesson)  Spelling      4 of 20    │
│ Spelling · A1                             │
│ ███████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│ ┌──────────────────────────────────────┐ │
│ │ Type the English word                │ │
│ │ سلام                                  │ │  Persian prompt, GlossRun
│ │ h··                                  │ │  hint, bold, LTR
│ └──────────────────────────────────────┘ │
│ [ hello                            ]     │  input, 52 px, lang=en
│ [          Check answer            ]     │  in-flow, 52 px
│ Press the return key when you are done.  │  13 px
├──────────────────────────────────────────┤
│ (note only; no action)                   │  dock shrinks to 56
└──────────────────────────────────────────┘
   keyboard (≈ 336 px) covers nothing that matters
```

**Rules.**

1. The input and **Check answer** are one block in the scroll region, not split
   between stage and footer.
2. On focus, the block scrolls to `block: 'center'` inside the stage; the stage
   bottom padding becomes the keyboard inset while focus is inside.
3. The keyboard inset comes from `visualViewport.height` **only while a field has
   focus**. The shell keeps the layout-viewport model everywhere else, so the
   existing iOS standalone behaviour does not move.
4. `enterKeyHint="done"`, `inputMode="text"`, `autoComplete="off"`,
   `autoCapitalize="none"`, `autoCorrect="off"`, `spellCheck={false}`,
   `lang="en"` on the input. The Persian prompt keeps `lang="fa" dir="rtl"`.
5. No autofocus on mount. The field is the first control visually under the
   prompt, with a visible label ("Your answer in English"), so a tap is obvious.
   Focus is kept after the check so Return advances.
6. After the check the input becomes read-only, the button becomes **Continue**,
   and the verdict line in the dock names the expected spelling (`· hello`).

#### 3.5.7 Resume and interruption

- A stored session is resumed on mount; `pause()` on unmount and on
  `visibilitychange`. The clock never counts time away.
- The `Resumed` tag appears beside the progress caption once, and the note slot
  says "Resumed at step 7. Your earlier answers are kept." for the first card.
- A reload with no session and a `lastResult` goes to `/results`; with neither, it
  goes to `/home`. Unchanged.
- The dock's promise line stays for practice only.

#### 3.5.8 Loading and impossible states

- No store yet → the session skeleton (header, progress, card, dock), never a
  spinner.
- No session and no step → the screen replaces to Results or Today; if it cannot,
  it says "Closing session…" and offers "Go to Today" after 2 s.
- A step whose word id is missing → skip is not silent: "That card is not in this
  device's library. It has been skipped." and the session continues. (Today the
  screen shows "Closing session…" and never resolves.)
- Speech failure → the message is inside the prompt card, never over the answers.

### 3.6 Results — `/results`

**Purpose.** Close the loop: what happened, what to do next, and what to look at.

**First.** "Lesson complete" (one eyebrow), the session label, the score as
`10 of 24`, then four facts: accuracy, time, new words, to revisit.

**At once.** One primary "Back to Today"; one secondary that depends on the kind
("Next lesson" for a lesson, "Practise again" for practice, "Practise weak words"
for a review).

**On demand.** The session's word list, each row opening the word page; the
finished-at line.

**States.** No result → "No result to show" + "Go to Today"; all correct → no
"to revisit" stat (three stats, not a zero); a review result → copy says the
ratings set the next dates; a practice result → copy says the schedule did not
change.

**5.0 changes.** Rows become pressable (B20); "To revisit" opens `/difficult`;
"Next lesson" starts the session; "Next lesson" for a lesson is replaced by the
same "Continue · Lesson N" verb rule (rule 2). The score and the accuracy stat
no longer say the same thing twice: the hero keeps the fraction, the strip keeps
accuracy. The kind label and the mode/scope line merge into one caption at the
bottom: `Quick Recall · A1 · finished 14:20`.

### 3.7 Dictionary, word, saved, difficult

#### `/dictionary` — find a word

**Purpose.** Find any of the 6,080 words by English or Persian, offline.

**First.** The search field (48 px) with a visible label, then one filter row
(`All · Learning · Mastered · Saved`), then the level row, then the count and the
results.

**At once.** Search; clear; the four state filters; the level filter; the first
five rows.

**On demand.** "Show 50 more" at the end of the list; the saved shelf link; the
total for a query.

**States.**

| State | What the learner sees |
| --- | --- |
| Empty query | `6,080 words · offline` and the full list, newest curriculum order |
| Query, results | `37 results for «سلام»` + clear; rows ranked exact, prefix, contains, Persian |
| Query, none | "No words match «x»" + `Clear filters` + three suggested spellings |
| Filter empty | The filter that caused it is named; `Clear filters` |
| Loading | The existing dictionary skeleton |
| Offline | The same list; the word "offline" is already in the count line |

**5.0 changes.**

- The 60-row cap becomes paging with a visible total (B13).
- Query and filters go into the URL as optional params (§2.3), so Back from a
  word returns to the same list and a refresh keeps it. Invalid values fall back
  to All.
- The search field sticks under the app bar while the list scrolls. It is 48 px
  high, has a 44 px clear target, and never scrolls out of reach.
- Each row gets a separate 44 × 44 bookmark button (B14). The row itself opens
  the word. The bookmark's accessible name is "Save hello" / "Remove hello from
  saved", and the row's name stays its visible content (WCAG 2.5.3).
- The right slot shows a status tag only when the list is not already about that
  state (`WordRow`'s `showStatus` rule stays).

#### `/word/[id]` — one word

**Purpose.** The reference entry: meaning, sound, examples, and the learner's own
memory of it.

**First.** Headword at 34, the Persian gloss at 26 in a `GlossRun`, the example,
then the level/status tags.

**At once.** Play (44), save (44), back.
**On demand.** Memory figures (reviews, recall chance, next review) inside a
"Memory" disclosure; the word id; "Open Difficult words".

**States.** Unknown id → "That word is not in the curriculum" + dictionary;
introduced → memory strip; new → "Not started yet" + "Open the lesson that
teaches it" when the word belongs to one; saved → filled bookmark + visible
"Saved" word beside it, not only a fill.

**5.0 changes.** The hero's primary button stops saying "Practise difficult
words" for every word (B15); it becomes a quiet link "Open Difficult words".
Saved state gets a word, not only a glyph. The memory strip drops from four
figures to three (Reviews, Recall, Next review); "Times forgotten" moves into the
disclosure's sentence. All figures use rem steps.

#### `/saved` — saved shelf

**Purpose.** The list the learner chose to keep.
**First.** "N words saved", sort control (Recent · A–Z), the rows.
**At once.** Rows (open a word), each row's unsave button, and the primary
"Practise these N words".
**On demand.** Clear all (with confirmation).
**States.** Empty → "No saved words yet" + "Open dictionary"; one word → the
button is singular; unsaved from the row → toast with Undo.
**5.0 changes.** The primary starts a practice run over the saved pool, or, until
that scope exists, reads "Open Practice" (B15). The dictionary's `Saved` filter
stays, but its count line links here (one canonical shelf).

#### `/difficult` — weak words

**Purpose.** Explain why a word is here and start a targeted run.
**First.** "N words need attention", one line naming the three sources (forgot,
missed, practice), and the primary "Practise 12 words".
**At once.** Primary; the top three rows.
**On demand.** The full list with reasons.
**States.** Empty → what puts a word here + Practice; open session → conflict
choice; source reasons → one tag row per word, English only (B16).
**5.0 changes.** Reasons move out of the word's gloss line into their own tag
row; the count is printed once; the button names the number it will use.

### 3.8 You, statistics, achievements, settings

#### `/profile` — You

**Purpose.** The record of this learner on this device, and the door to settings.
**First.** Level badge, streak, level name, the level rail, three figures.
**At once.** The gear; the five record rows; the level chips.
**On demand.** The level explainer (a caption), achievements detail.
**States.** New learner → the existing "Your record starts with one word" panel
with "Start your first lesson"; no streak → "0 day streak" becomes "No streak
yet"; saved/difficult zero → the row says so.
**5.0 changes.** One Settings door (the gear; the row goes) (B19). The three
figures are Words started, Mastered, Streak. The achievements preview goes; the
Achievements row carries "4 of 9 earned" (C2). "Ready to review" either leaves or
is a link to `/review`.

#### `/statistics` — the measured record

**Purpose.** Answer "is this working?" over a chosen range.
**First.** The range (7 days · 30 days · All), four figures (reviews, recalled,
days studied, time), one line for streak and expected recall.
**At once.** Range; the four figures; the week chart.
**On demand.** Forecast, words by level, words to work on.
**States.** No activity → empty panel with one action and no chart; a range with
no data → "No reviews in this range" + "Show all time"; values that are unknown →
"—" plus a sentence, never a zero.
**5.0 changes.** The range control becomes real, or the copy stops saying "in this
range" (C3). The weakness row becomes a link to `/difficult` with the gloss as a
`GlossRun` and the reasons as a separate run (B16). Duplicate streak copy
reduces to one line.

#### `/achievements` — milestones

**Purpose.** Show what was measured, and how far the next one is.
**First.** "4 of 9 earned", one meter, one sentence ("Earned from recorded
activity, never from opening a screen.").
**At once.** The list.
**On demand.** Each milestone's blurb and its evidence sentence.
**States.** None earned → the list with 0 progress and no empty panel (the list
is the content); all earned → a closing line.
**5.0 changes.** One progress statement per card: the meter plus `x of y` (C2).
The tag remains only for "Earned". The hero's "Percent complete: 40 %" goes.

#### `/settings` — the desk drawer

**Purpose.** Change behaviour, manage the library, understand the device.
**First.** The title and a short "On this device" line. (No ledger; C5.)
**At once.** Study (Speech), Interaction (haptics, reduce motion), Review (sound).
**On demand.** Memory engine, Data, Offline & install, and the developer chapter
in dev builds.

**Structure.**

| Chapter | Rows |
| --- | --- |
| Study | Text-to-Speech → `/settings/tts` (value On/Off) |
| Interaction | Haptic feedback (switch), Reduce motion (switch, value System/On) |
| Review | Sound effects (switch) |
| Memory engine | Status row (FSRS-7 · x of y), Switch / Return row, the run chapter |
| Data | Export backup, Restore backup, Recover previous progress (only when a snapshot exists) |
| Offline & install | Status row → `/settings/offline` |
| About | Version and "stored on this device" (caption) |

**States.** Save error → one inline `NoticeLine` under the chapter that failed;
loading → the settings skeleton; restore pending → a sheet; engine running → the
run chapter; engine blocked by another tab → the outcome line and nothing
changed.

**5.0 changes.** Restore gets a warning tone and a ledger sheet (B17). The engine
run gets a four-step rail and a cancel before the write (B18). Rows stay 56 px
with a 34 px tile, as the design doc requires. The `__DEV__` diagnostics stay a
developer chapter.

#### `/settings/tts` — Speech

**Purpose.** Make the two voices audible and predictable.
**First.** `EN → FA` as the page's subject, then the playback switches.
**At once.** Speech on/off; front and back voice rows; "Play both".
**On demand.** The six-language picker (bottom sheet) with a sample in each
language; the read-whole-card switch.
**States.** Speech off → switches stay usable, "Play both" explains why it is
silent; a missing Persian voice → "No Persian (fa-IR) voice is installed" plus
where to add one in the OS, never an English fallback; preview failure → a line
inside the hero.
**5.0 changes.** The voice rows show the sample sentence under the language name
(one line), so the choice is audible before it is made. The hero's ledger keeps
three facts. Nothing about voice selection changes.

#### `/settings/offline` — Offline & install

**Purpose.** Say what is on the device, and how to keep it there.
**First.** One status: Cached / Checking / Failed / Cache off / Unavailable in
preview, with one sentence of meaning.
**At once.** The install action appropriate to the mode (Installed · Available ·
Browser tab · On device), the cache switch.
**On demand.** The iOS Add to Home Screen steps (three lines, dismissible), the
storage figures (quota, persistence), and the update row when a new worker is
waiting.
**States.** Prompt available → "Install"; installed → "Installed" and no button;
iOS Safari → the three-step hint with a 44 px dismiss; preview/unsupported → the
switch is locked and says why; failed → retry plus "Your course is still on this
device."
**5.0 changes.** One "Update available — reload" row with a matching non-blocking
bar on Today (C8). The install hint also appears once on Today after the third
session, dismissible, and never during a session.

### 3.9 Cross-cutting systems

#### 3.9.1 Session conflict

Today: `SessionConflict.tsx` renders four equal buttons in the page flow and is
used by Practice, Review, Lesson and Difficult.

**5.0.** One component, one decision, wherever the learner pressed:

```text
┌──────────────────────────────────────────┐
│ You have Review in progress              │
│ 6 of 12 · started 4 minutes ago          │
│                                          │
│ [ Resume review ]  (primary, 52)         │
│ [ Start over ]     (secondary, 52)       │
│ Cancel                            (text) │
└──────────────────────────────────────────┘
```

"Start over" opens a second state that names the loss ("6 answers and their new
dates are discarded") and asks again. "Cancel" leaves everything as it was. The
panel renders in place of the pressed control's list, not above the hero.

#### 3.9.2 Backup and export

Export is one row, one confirmation line, one file. The file stays the existing
v4 JSON; this plan does not touch `createV4Backup`'s shape.

**States.** Working → the row shows "Preparing…"; success → `Backup exported.`
with the file name; failure → the message the storage layer returned. No modal.

#### 3.9.3 Restore and recovery

**Purpose.** Replace the library on purpose, with evidence of what changed.

**Flow.**

1. Pick a file. Validation only; nothing is applied.
2. A sheet with a two-column ledger: **This device** (words, reviews, days
   studied) against **This file** (same three, plus when it was made).
3. Warning-toned primary: "Replace my progress". Secondary: "Keep my progress".
4. The snapshot promise is one line: "A copy of the current library is saved
   first; you can recover it from Settings."
5. On success: reload with `?restored=backup`; the receipt reads "Backup restored
   · 3,102 words · 4,880 reviews · made 2 Dec, 18:40" and offers "Open
   Statistics". The query is removed after the receipt is dismissed.
6. On failure: the file and the library are untouched; the sheet stays open with
   the reason and a retry.

Recovery uses the same sheet with the snapshot's date and a title "Go back to this
snapshot?".

**Why this survives the reload.** The receipt is read from the URL, not from React
state (A3). It is UI state only: no storage key, no format change.

#### 3.9.4 Scheduler switch

**Purpose.** Let an owner move the library to the new scheduler, all or nothing,
and see that it worked.

**Flow.** Status row → confirmation sheet (what changes, what does not, the copy
taken first) → run chapter with a four-step rail → result with counts.

**Run states.** Reading · Rebuilding · Writing · Verifying. One rail, one current
step, the word count, and one sentence about leaving. Cancel is offered before
Writing. After Writing, the copy changes to "This will finish; keep the page
open."

**Return states.** Confirmation names the snapshot time **and** the number of
answers that will be dropped, computed before the confirm. Result names what
stayed and what was dropped. A partial return is a warning, not a success.

**Not changed.** All-or-nothing activation, the snapshot, the legacy remainder,
the stored scheduler choice.

#### 3.9.5 Storage errors

Three levels, three surfaces:

| Level | Surface | Copy |
| --- | --- | --- |
| Warning (quota, read-only) | Inline row at the top of the page body | What is at risk, one sentence |
| Write failure | The same row, warning tone, with "Try again" | The write did not land; nothing was overwritten |
| Unrecoverable | The root's full screen | What happened, what is safe, Try again, Reload in a new tab |

No notice is dismissible if it describes an active risk. A notice never covers the
primary action or the dock.

#### 3.9.6 Offline, PWA install and updates

- **Offline known.** One quiet line under Today's hero. Every screen works as it
  does today; the queue, the curriculum and the cards are local.
- **Install.** The Most useful moment is after the third session, not the first:
  one Today row, "Keep Memora on this phone", with Install and Not now. The
  Offline page keeps the detailed modes.
- **Updates.** When a new service worker is waiting: one bar above the dock on
  Today (and the Offline page row), "A new version is ready", with Reload and
  Later. Never auto-reload during a session; queue it until Results.
- **iOS.** The three-step Add to Home Screen hint stays dismissible and is shown
  once per install attempt.

### 3.10 Developer labs — `/haptics-lab`, `/interaction-lab`

**Purpose.** Prove wiring on a real device. They are not product screens.
**First.** A "Developer build" tag in the header, then the bench.
**At once.** The controls under test and their counters.
**States.** Production → redirect to `/home` (unchanged); dev → the bench.
**5.0 changes.** Only the shared header, the tag and one "Back to Today" control,
so the 24-route accessibility sweep has a consistent frame. No product component
is redesigned for the labs, and the real controls are still the ones under test.

---

## 4. Annotated wireframes — the three journeys

Each frame is a 390 × 844 phone, with the safe-area top (59 in an installed
iOS window) and bottom (34) already inside the box. Numbers in circles are
callouts. Text is English; `[فارسی]` stands for a Persian run.

### 4.1 Journey 1 — a new learner starts the first lesson

#### Frame 1 — Today, first run (`/home`)

```text
┌────────────────────────────────────────────┐
│  Memora                             ⌕ ①    │ 56 px bar
├────────────────────────────────────────────┤
│  Good evening · A1 Beginner                │ caption 12
│  ┌──────────────────────────────────────┐  │
│  │ TODAY'S FOCUS                        │  │ eyebrow
│  │ Your first lesson             ②      │  │ display-s 28
│  │ A1 · Lesson 1 · 12 words · ~4 min    │  │ meta 13
│  │                                      │  │
│  │ [        Start Lesson 1        ]     │  │ 52 px, full width
│  │ Why this: nothing is due yet.        │  │ caption 12
│  └──────────────────────────────────────┘  │ scene pane
│                                            │
│  No goal yet. Your first lesson sets it.   │ caption ③
│                                            │
│  Practice        Find a word               │ quiet row ④
│                                            │
│  (no chart, no word of the day)            │ ⑤
├────────────────────────────────────────────┤
│   Today      Learn     Practice     You    │ 68 px dock
└────────────────────────────────────────────┘
```

1. One action in the bar. With no queue, it is **Search** (44 × 44). The visible
   label is absent at 390 only because the glyph is understood; the accessible
   name is "Search words".
2. `display-s` 28, not a 44 px number: the hero title is not a metric yet, and the
   first run has no figure to print (B1).
3. The goal pane is absent, not zero. "No goal yet" is one caption, so the page
   never shows 0 of 20 before the first word (B1).
4. Two doors, each 44 px: Practice and Find a word. "Words to review" is absent
   because there is nothing to review.
5. The week chart and the word of the day are absent on a first run (B3).

#### Frame 2 — lesson intro (`/session`)

```text
┌────────────────────────────────────────────┐
│  (pause)  Lesson 1                 1 of 24 │ 56 px ①
│  Lesson 1 · A1                             │ caption ②
│  ██░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │ meter
│  ┌──────────────────────────────────────┐  │
│  │ NEW WORD                    ♪   ⌘     │  │ 44 px each
│  │                                      │  │
│  │ hi                                   │  │ 34 px
│  │ [interjection] [A1]                  │  │ tags
│  │                                      │  │
│  │ ▬▬▬▬▬▬▬▬▬▬                           │  │ hidden meaning
│  └──────────────────────────────────────┘  │
│                                            │
├────────────────────────────────────────────┤
│  Read the word, then reveal the meaning.  │ note 40
│  [          Show meaning          ]       │ action 64
│                                            │ promise 20 (empty)
└────────────────────────────────────────────┘
```

1. The header's left control is an X with the label **Pause lesson** (A1). It is
   not a close: the copy names the outcome.
2. The kind and the scope are one line. "Lesson session" is gone: the title
   already said Lesson 1 (C12).

#### Frame 3 — the first answer (`/session`)

```text
┌────────────────────────────────────────────┐
│  (pause)  Lesson 1                 2 of 24 │
│  Lesson 1 · A1                             │
│  ████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  ┌──────────────────────────────────────┐  │
│  │                hi                    │  │ prompt, 34
│  └──────────────────────────────────────┘  │
│  ┌──────────────────────────────────────┐  │
│  │ 1  [فارسی]                            │  │ 64 min, full width
│  ├──────────────────────────────────────┤  │
│  │ 2  [فارسی]                            │  │
│  ├──────────────────────────────────────┤  │
│  │ 3  [فارسی]                            │  │
│  ├──────────────────────────────────────┤  │
│  │ 4  [فارسی]                            │  │
│  └──────────────────────────────────────┘  │
├────────────────────────────────────────────┤
│  Choose one answer.                        │ no key hint on touch
│  [            Continue            ] ①      │ disabled until answer
│  (empty promise slot)                      │
└────────────────────────────────────────────┘
```

1. The action exists before the answer, disabled, in its final place. The tile
   set keeps the geometry `session-chrome.spec.ts` proves: answering changes
   colour and the verdict, never position.

#### Frame 4 — the exit sheet

```text
┌────────────────────────────────────────────┐
│  (dimmed session behind a 78 % ink wash)   │
│                                            │
│  ┌──────────────────────────────────────┐  │ sheet, 28 radius
│  │           ▁▁▁                        │  │ handle
│  │  Pause this lesson?                  │  │ title 20
│  │                                      │  │
│  │  Your answers are saved. Today will  │  │ body 15
│  │  offer Resume.                       │  │
│  │                                      │  │
│  │  [            Pause            ]     │  │ 52, primary
│  │  [          Keep going         ]     │  │ 52, secondary
│  └──────────────────────────────────────┘  │
└────────────────────────────────────────────┘
```

Practice changes three lines only: title "End this practice?", body "This run
ends and its result is not saved. Your review schedule does not change.", primary
"End run" in the warning tone (A1).

#### Frame 5 — Today after the pause

```text
┌────────────────────────────────────────────┐
│  Memora                       Review 0  ⌕  │
│  Good evening · A1 Beginner                │
│  ┌──────────────────────────────────────┐  │
│  │ UNFINISHED SESSION                   │  │
│  │ Lesson 1                          ②  │  │ 28
│  │ 9 of 24 steps · started 4 min ago    │  │
│  │ [          Resume session        ]   │  │
│  │ Nothing is lost; the lesson pauses.  │  │ caption ③
│  └──────────────────────────────────────┘  │
│  No goal yet. 12 words in this lesson.     │
├────────────────────────────────────────────┤
│   Today      Learn     Practice     You    │
└────────────────────────────────────────────┘
```

1. The review pill shows only when a queue exists; it is not drawn here (`Review 0`
   is omitted entirely, not printed).
2. The same numbers the exit sheet promised (A1).
3. One caption states the rule after the fact as well as before it.

#### Frame 6 — Results

```text
┌────────────────────────────────────────────┐
│  ‹  Results                                │
│  ┌──────────────────────────────────────┐  │
│  │ LESSON COMPLETE                      │  │
│  │ Lesson 1                             │  │
│  │ 10 of 12 ①                           │  │
│  │  83 %     4:12    12 new   2 to fix  │  │ 2 × 2 strip
│  │ 12 words introduced.                 │  │
│  └──────────────────────────────────────┘  │
│  [ Back to Today ] [ Continue Lesson 2 ]    │ ②
│  ┌──────────────────────────────────────┐  │
│  │ hi                    [فارسی]   ✓    │  │ row opens word ③
│  │ hello                 [فارسی]   ✕    │  │
│  └──────────────────────────────────────┘  │
└────────────────────────────────────────────┘
```

1. The fraction is the hero. Accuracy appears once, in the strip.
2. "Continue Lesson 2" starts the session (B20).
3. Rows are pressable; the missed tag is the only status.

### 4.2 Journey 2 — a returning learner reviews due words

#### Frame 1 — Today with a queue (`/home`)

```text
┌────────────────────────────────────────────┐
│  Memora                       Review 4 ①   │ 44 px pill
│  Good evening · A1 Beginner                │
│  ┌──────────────────────────────────────┐  │
│  │ TODAY'S FOCUS                        │  │
│  │ 4 words ready                    ②   │  │ clamp(2rem,9vw,2.75rem)
│  │ 2 overdue · start with the oldest    │  │ one meta line only
│  │ ████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░ │  │ level rail ③
│  │ [         Review 4 words         ]   │  │
│  │ Why this: overdue reviews decay.     │  │
│  └──────────────────────────────────────┘  │
│  14 new words today · 3 reviews today      │ goal, one line ④
│  Next lesson · Lesson 3 · 12 words     ›   │ row ⑤
│  Practice     Difficult words (6)          │ quiet row ⑥
├────────────────────────────────────────────┤
│   Today      Learn     Practice     You    │
└────────────────────────────────────────────┘
```

1. The bar pill is the second door, always above the fold, and it carries the
   same number as the hero.
2. The figure is printed once on the page. The old duplicate (the quiet link's
   "Words to review (4)") is gone when the hero is a review (B2).
3. The rail describes the level, not the queue; its accessible label says so.
4. The goal line is one sentence; "20 to the goal" and "0 of 20" are gone.
5. The up-next row is present because the hero is a review, and it starts the
   lesson it names (B12).
6. "Words to review" is absent here, because the hero already is the review.

#### Frame 2 — the review card, default text (`/session`)

```text
┌────────────────────────────────────────────┐
│  (pause)  Review                Undo  3/12 │
│  Review · A1                               │
│  ████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  ┌──────────────────────────────────────┐  │
│  │ NEW WORD                    ♪   ⌘     │  │
│  │ hi                                   │  │
│  │ [interjection] [A1]                  │  │
│  │ ▬▬▬▬▬▬▬▬▬▬                           │  │
│  └──────────────────────────────────────┘  │
├────────────────────────────────────────────┤
│  Say the meaning to yourself, then reveal. │
│  [          Show answer           ]        │
│                                            │
└────────────────────────────────────────────┘
```

#### Frame 3 — after the reveal: four ratings

```text
┌────────────────────────────────────────────┐
│  (pause)  Review                Undo  4/12 │
│  Review · A1                               │
│  ███████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  ┌──────────────────────────────────────┐  │
│  │ hi                                   │  │
│  │ [فارسی]                              │  │ GlossRun 26/1.85
│  │ “hi, how are you?”                   │  │ example
│  └──────────────────────────────────────┘  │
├────────────────────────────────────────────┤
│  Rate how well you recalled it.            │ note 40
│  ┌──────┐┌──────┐┌──────┐┌──────┐          │ 4 × ~88
│  │<10 m ││ 1 d  ││ 3 d  ││ 8 d  │          │ interval, caption
│  │↺Again││⚡Hard││✓Good ││★Easy │          │ icon + label
│  └──────┘└──────┘└──────┘└──────┘          │ 56 high
│  Practice never changes your schedule.     │ practice only
└────────────────────────────────────────────┘
```

#### Frame 4 — the same card at 320 px and 200 % text

```text
┌──────────────────────────────────┐
│ (pause) Review         Undo 4/12 │
│ Review · A1                      │
│ ████████░░░░░░░░░░░░░░░░░░░░░░░░ │
│ ┌──────────────────────────────┐ │
│ │ hi                           │ │
│ │ [فارسی]                      │ │
│ └──────────────────────────────┘ │
├──────────────────────────────────┤
│ Rate how well you recalled it.   │
│ ┌────────────┐┌────────────┐    │ 136 each
│ │   ↺ Again  ││   ⚡ Hard  │    │ 68 high
│ └────────────┘└────────────┘    │
│ ┌────────────┐┌────────────┐    │
│ │   ✓ Good   ││   ★ Easy   │    │
│ └────────────┘└────────────┘    │
│ 2 × 2 at ≥150 % text             │
└──────────────────────────────────┘
```

**The arithmetic, once more.** 320 − 40 gutter = 280. Four across with 8 px gaps
= 64 each. Two across with 8 px = 136 each. At 200 % `bodySm` is 26 px: "Again"
is about 70 px, so 136 works and 56 does not. Two rows cost 144 px instead of
56 px; the dock's action slot grows from 64 to 144 at large text, and the stage
scrolls. The interval is hidden at 200 % and echoed after the tap (B8).

#### Frame 5 — the echo after a rating

```text
┌────────────────────────────────────────────┐
│  (pause)  Review                Undo  4/12 │
│  Review · A1                               │
│  ███████████░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
│  ┌──────────────────────────────────────┐  │
│  │ morning                              │  │ next card
│  │ [فارسی]                              │  │
│  └──────────────────────────────────────┘  │
├────────────────────────────────────────────┤
│  Good · next in 3 days        [ Undo ] ①  │ same note slot
│  [          Show answer           ]        │
│                                            │
└────────────────────────────────────────────┘
```

1. The note slot confirms the applied interval and offers the remedy in the same
   line, so nothing moves and nothing is lost (B9). The header keeps Undo for a
   change made later. At 200 % the line wraps to two rows; the slot is a minimum.

### 4.3 Journey 3 — find and save a Persian word

#### Frame 1 — Today, Search

```text
┌────────────────────────────────────────────┐
│  Memora                       Search ⌕ ①   │
│  … hero …                                  │
│  [ Search words ]                          │ 44 row, optional
└────────────────────────────────────────────┘
```

1. The bar action is named. If the learner is new, the bar holds only Search; if a
   queue exists, Search moves beside the Review pill as a second 44 px action and
   the bar still has no more than two targets.

#### Frame 2 — dictionary results (`/dictionary?q=سلام`)

```text
┌────────────────────────────────────────────┐
│  ‹  Dictionary                             │
│  ┌──────────────────────────────────────┐  │
│  │ ⌕  سلام                         (×) │  │ 48, sticky ①
│  └──────────────────────────────────────┘  │
│  All   Learning   Mastered   Saved (3)     │ one row ②
│  All   A1   A2   B1   B2   C1              │ one row
│  37 results for «سلام»              ③      │
│  ┌──────────────────────────────────────┐  │
│  │ hi             [فارسی]        ⌘  [New]│  │ 56 row ④
│  ├──────────────────────────────────────┤  │
│  │ hello          [فارسی]        ⌘       │  │
│  └──────────────────────────────────────┘  │
│  [            Show 50 more          ]      │ ⑤
└────────────────────────────────────────────┘
```

1. The field is sticky under the bar, 48 px, with a 44 px clear control. The query
   is in the URL, so Back returns here.
2. Both chip rows stay on one line at 320 px with dense chips (44 px targets).
3. A real total, from the full set, not "60+" (B13).
4. The trailing bookmark is its own 44 × 44 target. The row opens the word; the
   bookmark saves it without leaving the list (B14).
5. Paging, not a silent cap.

#### Frame 3 — the word page with a save

```text
┌────────────────────────────────────────────┐
│  ‹  Word                            ♪  ⌘   │ 2 × 44
│  ┌──────────────────────────────────────┐  │
│  │ [A1]                         [New]    │  │
│  │ hi                                   │  │ 34
│  │ [فارسی]                              │  │ 26 GlossRun
│  │ “hi, how are you?”                   │  │
│  │ A1 · en-a1-0360                      │  │
│  └──────────────────────────────────────┘  │
│  Memory                               ›    │ disclosure ①
│  Open Difficult words                      │ quiet link ②
├────────────────────────────────────────────┤
│  Saved · سلام                    [ Undo ]  │ toast 4 s ③
└────────────────────────────────────────────┘
```

1. Memory figures open on demand; the entry itself stays about the word.
2. A quiet link, not the primary button (B15).
3. The save gets a receipt with the word in both scripts, 6 px above the safe
   area, announced politely, dismissible, with Undo (B14). The toast never covers
   a control: it sits above the tab dock on list screens and above the safe area on
   stack screens.

#### Frame 4 — saved shelf (`/saved`)

```text
┌────────────────────────────────────────────┐
│  ‹  Saved words                            │
│  3 words saved              Recent · A–Z   │ 44 sort control
│  ┌──────────────────────────────────────┐  │
│  │ hi             [فارسی]        ⌘       │  │
│  │ hello          [فارسی]        ⌘       │  │
│  │ morning        [فارسی]        ⌘       │  │
│  └──────────────────────────────────────┘  │
│  [      Practise these 3 words       ]     │ starts a run ①
└────────────────────────────────────────────┘
```

1. The label and the action agree. Until the saved scope exists in the store, the
   button reads "Open Practice" (B15).

---

## 5. Components and design tokens

### 5.1 Token rules

1. `theme/palette.js` stays the only file with a raw colour. 5.0 adds **roles**,
   not hexes.
2. Existing token names keep their values unless a table below says otherwise.
   A rename is a separate, mechanical change and is not part of the visual work.
3. Sizes that must follow the browser's text size are written in `rem`. Sizes that
   are touch geometry (44, 56, 64) stay in px.
4. `docs/design-system.md` is not edited by this plan. When 5.0 ships, that doc
   gets a v5 section in a separate change, after the code and the doc agree.

### 5.2 Colour roles

Dark only. No new hue; every value below already exists in the palette.

| Role | Value | Use | Contrast note |
| --- | --- | --- | --- |
| `canvas` | `#07090E` | Page background | — |
| `pane` | `#141A24` | Cards, grouped rows | — |
| `pane.scene` | `#1C3450` | Today hero, Results hero, session context | text ≥ 7:1 on it |
| `pane.inset` | `#252F3D` | Nested group, disclosure body | — |
| `control` | `#2E3948` | Inputs, icon tiles | — |
| `rail` | `rgba(255,255,255,0.09)` | Progress tracks | non-text |
| `rule` | `rgba(146,176,214,0.20)` | The four allowed lines | non-text |
| `text.strong` | `#DCE2EB` | Headings, answers | ≥ 13:1 on canvas |
| `text.base` | `#BAC4D2` | Body | ≥ 11:1 on canvas |
| `text.quiet` | `#B3BFD0` | Captions, metadata | ≥ 5.24:1 on every surface |
| `accent` | `#7CBBFF` | Primary action, selected, focus | ≈ 9.8:1 on canvas |
| `accent.wash` | `rgba(124,187,255,0.12)` | Selected chip, quiet scene | non-text |
| `accent.line` | `rgba(124,187,255,0.34)` | Duotone second tone | non-text |
| `on.accent` | `#04121F` | Text on an accent fill | ≈ 9.4:1 |
| `state.success` | `#5FD39A` | Correct, mastered | ≈ 10.5:1 |
| `state.successWash` | `rgba(95,211,154,0.12)` | Correct row, success tag | — |
| `state.warning` | `#F1C75B` | Due, missed, caution | ≈ 12.3:1 |
| `state.warningWash` | `rgba(241,199,91,0.12)` | Warning tag, offline line | — |
| `state.error` | `#F08C8C` | Wrong, destructive | ≈ 8.3:1 |
| `state.errorWash` | `rgba(240,140,140,0.12)` | Wrong row | — |
| `focus.ring` | `#7CBBFF` | 2 px inside every control | non-text 3:1+ |
| `scrim` | `rgba(0,0,0,0.78)` | Behind a sheet | — |
| `toast` | `#202A38` | Save receipt | text.strong ≥ 9:1 |
| `saved` | `#7CBBFF` + Phosphor Fill | Saved state only | non-text |

**Rules.** A status colour never appears on a control that is not about that
status. The four rating washes stay as they are (error, warning, success,
grammar-violet at 0.12); they are the one place four tints stand side by side, and
they already read as one quiet row. Hover and pressed states use the existing
fill steps (`tile`, `control`), not a new colour.

### 5.3 Type scale

One Latin family (Inter) with Vazirmatn behind it, as today. No third family.
All text sizes in `rem`; `px` shown for design reference at a 16 px root.

| Token | Size / line (px) | Size / line (rem) | Tracking | Use |
| --- | --- | --- | --- | --- |
| `display` | 34 / 40 | 2.125 / 2.5 | −1 px | Headword in a card, Today title when it is a phrase |
| `display-s` | 28 / 34 | 1.75 / 2.125 | −0.6 px | **New.** Long prompts, first-run hero, 320 px heroes |
| `metric` | 56 / 58 | 3.5 / 3.625 | −2 px | One measured score, ≥ 700 px only |
| `title` | 26 / 32 | 1.625 / 2 | −0.5 px | Persian gloss on a card, section subject |
| `headline` | 20 / 27 | 1.25 / 1.6875 | −0.2 px | Section titles, sheet titles |
| `body-lg` | 17 / 25 | 1.0625 / 1.5625 | 0 | Cloze sentence, examples |
| `body` | 15 / 22 | 0.9375 / 1.375 | 0 | Default body, list titles |
| `body-sm` | 13 / 20 | 0.8125 / 1.25 | 0 | Row subtitles, notes |
| `label` | 12 / 16 | 0.75 / 1 | +0.6 px, uppercase | Eyebrows only |
| `caption` | 12 / 17 | 0.75 / 1.0625 | +0.3 px | Metadata, counts, reasons |
| `numeric` | inherits | inherits | tabular-nums | Counts, timers, intervals |
| `fa-title` | 26 / 42 | 1.625 / 2.625 | 0 | **New.** Persian gloss at title size (1.6 line box) |
| `fa-body` | 15 / 28 | 0.9375 / 1.75 | 0 | **New.** Persian at body size (1.85 line box) |

**Rules.**

- The phone hero uses `clamp(2rem, 9vw, 2.75rem)` so it grows with text and still
  fits 320 px (A4). Never a raw numeric `fontSize` on text.
- Two display sizes on one screen is the maximum. A figure and a title never share
  the hero at the same level.
- Persian never uses `letterSpacing` below 0 and never uses a line-height under
  1.6; Vazirmatn's ascenders and the kasra need the room.
- Numerals in a count or interval use `font-variant-numeric: tabular-nums`, so a
  ticking clock does not move.

### 5.4 Persian and mixed-direction text

**`GlossRun`** is the only way Persian appears inside an English screen.

```text
<GlossRun size="title|body" >سلام</GlossRun>
→ lang="fa" dir="rtl" unicode-bidi="isolate" text-align: start
→ line-height ≥ 1.6 × size, letter-spacing 0, Vazirmatn
```

**Rules.**

1. A Persian string is its own element. Never template it into a sentence with
   English punctuation (`${fa} · ${reason}` is forbidden; B16).
2. Persian-only blocks set `dir="rtl"`. In a bilingual card, the block stays
   `text-align: left` (the shared left edge the current card uses) while its
   internal direction is RTL. That combination is what `phase8.spec.ts:220`
   already asserts: `direction: rtl`, `unicode-bidi: isolate`, `text-align: left`.
3. Latin words inside Persian copy (a borrowed term, a number) get their own
   `dir="ltr"` span when an editor adds one. The curriculum text itself is not
   rewritten.
4. A count, a level code and a date are always LTR runs. A tag that mixes both is
   split into two tags.
5. Persian input fields: `dir="auto"` and `lang="fa"` when the learner is typing
   Persian; the dictionary's field stays `dir="ltr"` with `dir="auto"` on its
   value, because the first strong character decides.
6. A screen reader must hear the language change: `lang` on web,
   `accessibilityLanguage` on native, both already handled by `AppText`.
7. Arabic-keyboard equivalents (ي, ك, ٢) are accepted in answers and search; the
   normaliser already folds them (`services/engines/persian.ts`). The UI must not
   "correct" the learner's keyboard.

### 5.5 Spacing and layout

A 4 px base. Roles, not one-off numbers.

| Step | Value | Use |
| --- | --- | --- |
| `2xs` | 4 | Icon to label inside a chip; badge inset |
| `xs` | 8 | Two chips; tile gaps at 320 |
| `sm` | 12 | Inside a pane: title to meta |
| `md` | 16 | Row gap; card inner gap |
| `lg` | 20 | Page gutter; card padding at 320 |
| `xl` | 24 | Card padding on a scene pane |
| `2xl` | 28 | Between sections |
| `3xl` | 32 | Hero padding top/bottom on a tablet |
| `4xl` | 40 | Above a final action block |
| `5xl` | 48 | Sheet top padding under the handle |
| `6xl` | 64 | Rare; a lone empty-state block |

Mapping to today's names, so the change stays additive: `sm` = `tight` (12),
`md` = `row`/`gutter` (16), `lg` = `screen` (20), `xl` = `cardPad` (24),
`2xl` = `section` (28). The four new steps (4, 8, 32, 40) are `2xs`, `xs`,
`3xl`, `4xl`.

**Layout constants.**

| Token | Value | Note |
| --- | --- | --- |
| Page gutter | 20 | 16 only inside a dense list pane |
| Reading column | 760 | 980 on Today and only Today |
| Hero minimum | 232 | Keeps the button above the dock at 390 × 844 |
| Row height | 56 | 48 only for a metadata row with no target |
| App bar | 56 | 64 on a stack page with a long title; the body measures it |
| Tab dock | 68 + inset | Unchanged geometry, four 44 targets |
| Session dock | 152 | note 40 + action 64 + promise 20 + gaps 12 + pad 16 |
| Session dock, large text | 240 | action slot 144 (2 × 2 ratings) |
| Toast offset | 12 above the dock or the safe area | Never over a control |

**Height model.** The shell keeps `height: 100%` on the app root (the iOS
standalone bugs in `services/viewport.ts` are real), and adds `min-height: 100dvh`
to a full-page sheet body and to the empty/error states that are centred in the
viewport. `100dvh` is used for **page-height surfaces**, never for the fixed dock
or the keyboard-aware dock. The two models do not mix on one element.

### 5.6 Radii, elevation, lines

| Token | Value | Use |
| --- | --- | --- |
| `radius.micro` | 10 | Icon tiles, badges |
| `radius.control` | 14 | Buttons, inputs, chips, answer tiles |
| `radius.menu` | 16 | Menus |
| `radius.pane` | 24 | Cards |
| `radius.sheet` | 28 | Sheets |
| `radius.pill` | 9999 | Tags, pills |
| `shadow.pane` | `0 2px 8px rgba(0,0,0,.30), 0 1px 2px rgba(0,0,0,.22)` | Resting card |
| `shadow.action` | `0 6px 16px rgba(0,0,0,.34), 0 2px 6px rgba(0,0,0,.26)` | Primary control |
| `shadow.floating` | `0 16px 40px rgba(0,0,0,.46), 0 4px 12px rgba(0,0,0,.30)` | Sheet, menu, toast |

Borders stay the exception: focus ring, radio dot, dashed empty frame, one lit
scene rim. A 5.0 card still separates by fill.

### 5.7 Motion

Motion explains a change of place or state. It never decorates a wait.

| Token | Value | Use |
| --- | --- | --- |
| `duration.instant` | 0 ms | Reduced motion; a state that must be immediate |
| `duration.fast` | 120 ms | Press wash, tag change, verdict fade |
| `duration.base` | 240 ms | Page entrance, card cross-fade, chip selection |
| `duration.slow` | 320 ms | Sheet in, meter fill |
| `duration.exit` | 160 ms | Sheet out, toast out |
| `ease.standard` | `cubic-bezier(0.2, 0, 0, 1)` | Default |
| `ease.enter` | `cubic-bezier(0, 0, 0, 1)` | Something arriving |
| `ease.exit` | `cubic-bezier(0.3, 0, 1, 1)` | Something leaving |
| `spring.press` | speed 45, bounciness 0 | Scale 0.99 on a press, unchanged |
| `spring.lens` | speed 20, bounciness 9 | The dock's selection lens, unchanged |

**Rules.**

1. One shared press spring. No screen writes its own scale.
2. The session changes step with a 120 ms opacity cross-fade and no translate; the
   card's box must not move (the dock and tile geometry specs depend on it).
3. A sheet uses 320 ms in on `ease.enter`, 160 ms out on `ease.exit`, and the scrim
   fades over the same 320 ms. Escape and the scrim both close it.
4. A toast holds 4 s, enters in 160 ms, leaves in 160 ms, and never blocks a tap.
5. One looping animation is allowed on a screen: the launch rail or the skeleton
   shimmer. Never both.
6. Reduced motion: all durations 0, no translate or scale, the shimmer is flat,
   the sheet appears and disappears without travel. Content is never hidden
   behind a transition.
7. Motion respects the app's own Reduce motion setting and the OS setting; the
   app's setting can only make it stiller, never busier.

### 5.8 Component inventory

Existing v4 primitives stay. New components are additive.

| Component | Purpose | Anatomy | Sizes | States |
| --- | --- | --- | --- | --- |
| `AppBar` | One title, one action | leading 44 · title · action 44 | 56 | default, scrolled (glass), back, pause, close |
| `ReviewPill` | The second door to Review | label + count, 44 high, 12 px radius | auto | count 0 (hidden), count n, pressed |
| `Hero` | One decision on Today/Learn | eyebrow · title/figure · meta · optional rail · action · reason | min 232 | new, resume, review, overdue, complete, offline |
| `ActionPill` | The one primary action | label + optional icon | 52, full width | default, pressed, disabled, busy |
| `QuietLinks` | Secondary doors | text runs, 44 high each | auto | default, pressed |
| `Row` | A place | icon 34 · title · meta · right slot | 56 / 64 | default, pressed, disabled |
| `WordRow` | A word in a list | English · `GlossRun` · status · optional save | 56 | new, learning, due, mastered, saved |
| `SaveButton` | Save one word | bookmark 44, Fill when saved | 44 | saved, not saved, busy, failed |
| `Toast` | A receipt | one line + Undo | 48, max 2 lines | info, saved, undo, error |
| `Sheet` | A decision | handle · title · body · actions | 28 radius | open, dragging, closed |
| `ChoicePanel` | Session conflict | title · detail · 2 actions + cancel | auto | resume-first, start-over confirm |
| `SessionFrame` | The runner | bar · progress · stage · dock | fill | loading, live, paused, error |
| `StepNote` | Verdict or echo | one line + optional action | 40 min | neutral, correct, warning, echo+undo |
| `RatingGrid` | Four ratings | 4 × 1 or 2 × 2 | 56 / 68 | idle, pressed, disabled, large text |
| `AnswerTile` | One option | badge · text · reserved verdict line | 64 min | idle, correct, wrong, dim |
| `TypedAnswer` | Spelling/cloze input | label · field · check | 52 + 52 | empty, typing, checking, judged |
| `ModeTile` | One practice mode | icon 20 · title · one meta line | 96 | default, recommended, needs speech, unavailable |
| `SearchField` | Dictionary search | lens · field · clear | 48 | empty, query, focused, error |
| `FilterRow` | State/level filters | chips, 44 each | 44 | single, multi (level), none |
| `CountLine` | One number and its meaning | text + optional action | 20 | default, capped→paged |
| `Stat` | One measured figure | value + label | 72 min | value, unknown (`—`), link |
| `EmptyPanel` | A state with no data | glyph 40 · title · body · one action | auto | empty, error, no-result |
| `NoticeLine` | A live risk | glyph 16 · sentence | 44 min | info, warning, error |
| `ProgressRail` | Measured share | 3–4 segments | 8–10 | static, animated on change |
| `StepRail` | A multi-step job | 4 dots + labels | 32 | pending, current, done, failed |
| `Receipt` | A result that survives reload | title · 3 facts · action | auto | restored, recovered, failed |
| `LabTag` | Developer build | text pill | 24 | dev only |

**Not built.** No new icon set, no illustration set, no card carousel, no
bottom navigation with five items, no floating action button, no long-press menu,
no drawer. Each of those would add a pattern without removing an observed problem.

### 5.9 Component rules that carry a journey

- **Save.** One tap, one toast, one Undo. The icon fills immediately (optimistic),
  the toast confirms with both scripts, and a failed write reverts the icon and
  says "Not saved. Try again." in the toast's error state.
- **Exit.** The header label always states the outcome. The sheet's primary states
  the same outcome. No exit is silent.
- **Ratings.** The accessible name is "Good, next in 3 days". The visible interval
  is secondary and may hide at 200 %. The applied interval is echoed after the tap.
- **Search.** The query is in the URL, the field is sticky, the total is real, and
  the page grows by 50 rows at a time.
- **Conflict.** Two actions and a cancel. Destructive needs a second state.
- **Receipts.** Anything that reloads the page leaves a marker in the URL and a
  card that explains what happened.

---

## 6. Implementation phases

Each phase ships behind the existing routes, with the old behaviour reachable
until the phase is accepted. No phase changes storage, the scheduler or a learning
rule. Estimates assume one implementer who knows the codebase.

### Phase 0 — Guardrails and evidence (1–2 days)

**Work.**

- Freeze a route manifest: 24 patterns, their headings and their Back fallback
  (§2.3), as a test. Any removal fails it.
- Add a behaviour baseline: a lesson, a review, a practice run and a restore, on
  the current build, recorded as stored-state snapshots (words, reviews, due,
  `lastResult`).
- Confirm the known-red list (`docs/e2e-known-red.md`) before changing anything.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| Route manifest | `npm run test:surfaces` passes; the new manifest lists exactly 24 entries |
| Deep links | Every one of the 24 URLs returns its expected heading or redirect |
| Baseline | Lesson, review, practice and restore produce the same stored fields as before the phase |
| No source change | `git diff` touches tests and docs only |

**Done, 4.5.1 tree (`6f5e88b`).** The 24-pattern route manifest lives in
`tests/ui/route-manifest.ts` and is asserted by `npm run test:surfaces` (count,
patterns, headings, §2.3 Back fallbacks). `tests/e2e/deep-links.spec.ts` opens
each of the 24 URLs cold and asserts its heading or its redirect. The behaviour
baseline is `tests/e2e/baseline.spec.ts` with four committed files under
`tests/e2e/baseline/`, compared field for field and stable across two runs. The
known-red list was re-checked and two line references were corrected.

### Phase 1 — Foundations (3–4 days)

**Work.** Tokens (rem type, spacing names, motion eases, semantic colour roles),
`AppBar`, `ReviewPill`, `ActionPill`, `Stat`, `NoticeLine`, `Toast`, `Sheet`,
`GlossRun`, and the skeleton rule on the eight text-loader routes.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| Type grows | At root 200 %, the computed size of `display`, `title`, `body` and `caption` is ≥ 1.8× the 100 % value |
| Hero fits | At 320 × 700 and 200 %, the Today hero and its button stay inside the column; `scrollWidth − clientWidth ≤ 1` |
| Targets | Every new control is ≥ 44 × 44; `a11y.spec.ts` target sweep passes |
| Colour | `npm run check:design` reports 0 violations; no new hex outside `theme/` |
| Persian | Every `[lang="fa"]` has `dir="rtl"`, computed `unicode-bidi: isolate`, and line-height ≥ 1.6 × size |
| Focus | 2 px accent ring inside every new control, visible in WebKit and Chromium |
| Motion | With reduced motion, no animation is running 500 ms after load (`phase8.spec.ts` pattern) |
| Loading | The eight routes show a skeleton with the loaded box's height (± 4 px) |

### Phase 2 — Today and the review door (3–5 days)

**Work.** One print of the due count, the Review pill, first-run copy, removal of
the week chart, the offline line, the up-next rule, and the `/review` page
reduced to queue + action + record.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| One number | The due count appears once on Today, once on `/review`, once on You |
| One tap | Review starts in 1 tap from Today (hero or pill); from Learn, Practice and You in ≤ 2 |
| Above the fold | At 320 × 700 with 200 % text, the Review pill is visible without scrolling |
| First run | A fresh store shows "Your first lesson" and "Start Lesson 1"; the words "Continue" and "20 new words" do not appear |
| Honest scroll | The hero button is fully visible at 390 × 844 with 0 scroll |
| Research | Version B beats version A by ≥ 20 points of first-tap success, or the pill is reconsidered (§2.4) |
| Back | Back from `/review` returns to `/home`; a refreshed `/review` has a working back control |

### Phase 3 — The session (5–7 days)

**Work.** Kind-specific exit and sheet, the keyboard-aware typed step, the rating
grid with large-text 2 × 2, the note echo with Undo, the scope line, the conflict
choice, Speed's single clock, and removal of the Quick timer.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| Exit copy | Three distinct header labels and three distinct sheet bodies; a practice exit names the loss and the unchanged schedule |
| No silent exit | Closing a practice run leaves no active session and no result; closing a lesson or review keeps the session resumable |
| Keyboard | With a simulated 336 px keyboard, the field, Check answer and the verdict are all inside the visual viewport on spelling and cloze |
| Ratings | At 320 px and 200 %, four tiles in 2 × 2, each ≥ 44 × 44, label untruncated; the accessible name carries the interval |
| Stability | Answering moves the prompt, tiles, note, action and dock by ≤ 1 px (`session-chrome.spec.ts`, `session-stability.spec.ts` unchanged) |
| Echo | After a rating, the note states the applied interval and exposes Undo; Undo restores the previous card and schedule |
| Speed/Quick | No per-card clock in Quick; one total clock in Speed; both blurbs agree |
| Scope | The session and its result both name the scope |
| Undo | Available for review; not offered where the engine cannot undo |

### Phase 4 — Learn and find/save (4–6 days)

**Work.** Verb rule on level and unit heroes, lesson rows opening detail, the
Practice grid, dictionary paging + URL state + row save, the word page,
the saved shelf, difficult reasons.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| Practice | All 9 modes visible without a scroll at 390 × 844 (grid) |
| Mode state | Listening with TTS off explains itself in the tile and in one press reaches Speech settings |
| Verb rule | Every button labelled Start/Continue starts a session; every row named by a place opens it |
| Search | A broad query reports a true total and pages in 50s; filters apply to the full set |
| URL state | A query survives refresh and Back from a word; an invalid param falls back to All |
| Save | One tap from a dictionary row or a word page; the toast names the word and offers Undo; a failed write reverts |
| Saved run | "Practise these N words" starts a run whose result names the saved scope, or the button is relabelled |
| Gloss | No screen concatenates Persian and English into one string; reasons are separate runs |

### Phase 5 — The record and settings (4–5 days)

**Work.** One Settings door, You's three figures, achievements reduction, the
statistics range, results rows, the settings re-order, the engine rail, the TTS
samples, the offline page.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| One door | Settings is reachable once from You |
| Results | Each session word opens its page; "Next lesson" starts the session |
| Statistics | The range control changes all four figures and the chart, or the "range" copy is gone |
| Achievements | Each card states progress once; the list is complete with 0 earned |
| Engine | The run shows 4 steps and a current step; a cancel before Writing leaves the library unchanged; the return confirm states the exact lost-answer count |
| Settings rows | 56 px minimum, 34 px tiles, one chapter per group, save errors inline |
| Speech | Both samples play from the page; a missing fa-IR voice is named, with no English fallback |

### Phase 6 — Trust surfaces and PWA (4–5 days)

**Work.** Restore ledger + receipt, backup states, storage notice levels, install
row, update bar, 404, redirect skeletons, lab tag.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| Restore | After a successful restore and reload, the Settings page shows a receipt with words, reviews and the backup's date; the marker leaves the URL when dismissed |
| Restore failure | The sheet names the reason; the library and file are unchanged |
| Backup | Export reports the file name; failure reports the storage message; no modal |
| Storage | Each of the three levels appears on its own surface; a notice never covers the dock or a primary action |
| Install | The Today row appears after the third session and not during one; Install and Not now are both 44 px |
| Update | A waiting worker produces one bar and one row; no reload happens during a session |
| 404 | The page uses v4 components, says "We can't find that page", has no "decks", and offers Today and Search |

### Phase 7 — Verification and handoff (2–3 days)

**Work.** Full gate, the six environments in §7, a screenshot set at 320/390/430
in Chromium and WebKit, the three journeys recorded end to end, and the
acceptance table signed off. No merge is part of this plan.

**Acceptance.**

| Criterion | Measure |
| --- | --- |
| Types | `npx tsc --noEmit` exits 0 |
| Design guard | `npm run check:design` exits 0 |
| Unit and surface | `npm test`, `npm run test:surfaces`, `npm run test:fixtures`, `npm run test:engine` exit 0 |
| Browser | `npm run test:e2e` has no new failures against the known-red list |
| Accessibility | 0 axe violations on 24 routes; 0 targets under 44 px; 0 focus-ring misses |
| Text | No clipped text at 320 px and 200 % on the 12 screens in the journey set |
| Offline | The three journeys each complete with the network off after one warm load |
| Regression | The behaviour baseline from Phase 0 matches, field for field |

---

## 7. Test checks

### 7.1 Environments

| # | Environment | What it proves |
| --- | --- | --- |
| E1 | iPhone Safari, browser tab, 390 × 844 | Dynamic toolbar, `100dvh` behaviour, keyboard, safe areas with a browser chrome |
| E2 | iPhone, installed PWA, standalone | Insets 59/34, no browser Back, opaque status bar, update bar |
| E3 | Android Chrome, 360 × 800 | Keyboard resizes the layout viewport, system Back, install prompt |
| E4 | Landscape, 844 × 390 | The session still fits, the dock clears the home indicator, lists scroll |
| E5 | Large text, 200 % browser text at 390 and 320 | Growth, wrapping, 2 × 2 ratings, no overlap |
| E6 | Offline, cold start after one warm load | Every route, a review, a lesson, the dictionary, the saved shelf |

No other engine is in scope for this plan.

### 7.2 The script (run in every environment that applies)

| # | Step | Pass |
| --- | --- | --- |
| 1 | Cold start, `/` | Splash leaves within 12 s; no blank frame; focused element is not a hidden control |
| 2 | Today, no queue | One primary action; the bar has one action; nothing below the hero competes |
| 3 | Start Lesson 1, reveal, answer, continue | Two presses per word at most; nothing moves when the answer lands |
| 4 | Tap the header's pause control | The sheet names Pause and the kept work; Keep going returns to the same card |
| 5 | Pause mid-lesson | Today says "Unfinished session · n of m"; Resume returns to the same step |
| 6 | Review 4 words, rate all four | Each rating echoes its interval; Undo on the last one restores the card |
| 7 | Open the same review on a 320 px screen at 200 % | 2 × 2 ratings; no clipped label; the stage scrolls; the dock stays put |
| 8 | Spelling step with the keyboard open | The field, Check answer and the verdict are visible; Return checks, then advances |
| 9 | Finish a lesson | Results opens; a word row opens the word; Next lesson starts the next session |
| 10 | Dictionary, Persian query | Real total; 50-more paging; row save with toast and Undo |
| 11 | Save from the word page, then `/saved` | The word is there; the primary names the run it starts (or says Open Practice) |
| 12 | Settings: export, restore, cancel, restore again | A sheet with both ledgers; a receipt after the reload; a failed restore changes nothing |
| 13 | Settings: engine switch (fixture) | 4-step rail; cancel before Writing changes nothing; the result names counts |
| 14 | Airplane mode, reload, run a review | Works; the offline line is quiet; no error toast |
| 15 | Install (E2, E3) and update | Install row appears once; a waiting worker shows one bar; no mid-session reload |
| 16 | Back button / gesture at each stack screen | Returns to the declared parent; a refreshed page still has a working back control |
| 17 | Unknown URL and `/library` | 404 with two actions; `/library` lands on Today with its layout reserved |
| 18 | Reduce motion on | No travel, no shimmer, no scale; content appears at once |

### 7.3 Automated checks

Run, in this order, and read the exit code of each:

```bash
npx tsc --noEmit
npm run check:design
npm test
npm run test:surfaces
npm run test:fixtures
npm run test:engine
npm run build:web
npm run test:boot
npm run test:e2e
```

Then the route audit used by the repo for engine coverage:

```bash
npx playwright test tests/e2e/a11y.spec.ts tests/e2e/shell.spec.ts \
  tests/e2e/phase8.spec.ts tests/e2e/phase13.spec.ts \
  tests/e2e/session-chrome.spec.ts tests/e2e/session-stability.spec.ts \
  tests/e2e/practice-feedback.spec.ts tests/e2e/review-start.spec.ts
```

**Specs whose contract must not weaken:**

- `a11y.spec.ts` — 24 routes, axe AA, 44 px targets, focus ring, 200 % text.
- `shell.spec.ts` — four destinations, exact names, `aria-selected`, dock
  geometry, the review link, deep links, refresh, the 1440 rail.
- `session-chrome.spec.ts` / `session-stability.spec.ts` — no movement on answer.
- `practice-feedback.spec.ts` — the verdict in its row, no option under the dock,
  installed-PWA insets.
- `review-start.spec.ts` — practice exit unblocks Review; a conflict asks first.
- `phase8.spec.ts:220` — Persian is an isolated RTL run with intact punctuation.
- `phase13.spec.ts` — 200 % text on six surfaces.

**New checks this plan needs (added with the phase that ships them):**

1. The 24-URL route manifest (Phase 0).
2. The hero figure grows ≥ 1.8× at 200 % (Phase 1).
3. The Review pill is above the fold at 320 × 200 % (Phase 2).
4. The exit sheet's copy per kind, and the stored state after each (Phase 3).
5. A simulated keyboard keeps Check answer in the visual viewport (Phase 3).
6. The rating grid is 2 × 2 at ≥ 150 % and every label is whole (Phase 3).
7. The note echoes the applied interval and Undo reverts the schedule (Phase 3).
8. A dictionary query survives refresh through the URL and pages past 60 (Phase 4).
9. A save shows one toast and one Undo, and a failed write reverts (Phase 4).
10. A restore shows a receipt after the reload (Phase 6).
11. No screen concatenates `lang="fa"` with English punctuation into one text
    node (Phase 4, a source rule like `tests/ui/*`).

### 7.4 Device notes

**iPhone Safari (E1).** The toolbar collapses on scroll, so the shell must not
move its fixed dock when the toolbar changes. Test the Today hero and the session
dock before and after a scroll down/up. The keyboard covers the layout viewport,
not the visual one: step 8 is the check that matters.

**Installed PWA (E2).** Insets are 59/34 on a 15 Pro. The app bar must start below
the status bar, the dock above the home indicator, and the last row must clear the
dock. There is no browser Back: every stack screen must keep its own back control
and its fallback. `tests/e2e/practice-feedback.spec.ts` already stubs these
insets; reuse it.

**Android Chrome (E3).** The keyboard resizes the layout viewport, so the dock
moves up by itself and the typed block must not jump twice. System Back must
close the sheet and then leave the screen; test both orders.

**Landscape (E4).** 844 × 390 leaves about 250 px between the bar and the dock.
The session must scroll, the four ratings must stay 44 px, and the hero button
must remain reachable. A sheet taller than the viewport scrolls its body, never
its handle.

**Large text (E5).** 200 % at 320 px is the tightest case. Check the Today hero,
the review card, the four ratings, the Practice grid, a dictionary row, results,
Settings and the exit sheet. No control may overlap, clip or leave the column.

**Offline (E6).** After one warm load, turn the network off and cold start. Run all
three journeys. Restore and export must fail with a sentence, not a blank screen;
the review must keep its schedule; the dictionary must keep its 6,080 words.

---

## 8. Handoff — what 5.0.0 shipped and what is still open

### 8.1 What shipped

Nine trust surfaces (Phase 6) on top of the six earlier phases: the Today hero and
the review pill, the four-destination dock and the 1440 rail, the one-card
session with 2 × 2 ratings at large text, the dictionary's URL-borne query and one
toast per save, the four-step engine switch, the restore receipt, the named export
file, the three storage levels with **Try again**, one install row, one update bar,
the new 404 and the redirect skeletons. No stored data changed: same keys, same v4
root, same backup object, no migration.

### 8.2 What was measured

Run in the plan's order on the release tree: `tsc` 0, `check:design` 0, unit 862
passed, surfaces 0, fixtures 0, engine 0, `build:web` 0, `test:boot` 0, dev-server
`test:e2e` 377 passed, the eight-spec route audit 124 passed, and the Phase 0
behaviour baseline matching on all four flows.

The sweep in `scripts/verify-5.0.mjs` ran 288 route runs (24 routes × 3 widths ×
2 text sizes × 2 engines) and found 0 axe violations, 0 focus-ring misses, 0
horizontal overflow, 2 undersized targets and 3 clipped text runs — all five at
320 px with 200 % text. They are listed, unfixed and open, in
`docs/release/5.0.0/README.md`.

### 8.3 Open for the owner's phone

E1 (iPhone Safari tab), E2 (installed PWA), E3 (Android Chrome) and E4 (landscape)
cannot be proven from a desktop browser. Each is named with its pass line in
`docs/release/5.0.0/README.md` and is open for Hadi to check.

---

## Appendix A — Coverage matrix

### A.1 The 24 route patterns

| # | Route | Section | Purpose in one line |
| --- | --- | --- | --- |
| 1 | `/` | 3.1 | Hold the first paint until the local library is ready |
| 2 | `/home` | 3.2 | One action for today |
| 3 | `/learn` | 3.3 | The path, the levels, the next lesson |
| 4 | `/practice` | 3.4 | Nine modes and one scope |
| 5 | `/profile` | 3.8 | The record and the settings door |
| 6 | `/review` | 3.2, 3.9.1 | The queue, the action, the record |
| 7 | `/session` | 3.5 | One question, one answer |
| 8 | `/results` | 3.6 | What happened and what next |
| 9 | `/dictionary` | 3.7 | Find a word, offline |
| 10 | `/word/[id]` | 3.7 | One word, its sound and its memory |
| 11 | `/saved` | 3.7 | The shelf the learner kept |
| 12 | `/difficult` | 3.7 | Why these words, and a run |
| 13 | `/level/[code]` | 3.3 | One level and its units |
| 14 | `/unit/[id]` | 3.3 | One unit and its lessons |
| 15 | `/lesson/[id]` | 3.3 | One lesson before it starts |
| 16 | `/settings` | 3.8 | Change behaviour, manage the library |
| 17 | `/settings/tts` | 3.8 | Two voices, predictable |
| 18 | `/settings/offline` | 3.8, 3.9.6 | What is on the device, and install |
| 19 | `/statistics` | 3.8 | Is this working, over a range |
| 20 | `/achievements` | 3.8 | Measured milestones |
| 21 | `/library` | 3.1 | Old links keep working |
| 22 | `/haptics-lab` | 3.10 | Device bench (dev only) |
| 23 | `/interaction-lab` | 3.10 | Device bench (dev only) |
| 24 | `+not-found` | 3.1 | A page that does not exist |

### A.2 The nine practice modes

| Mode | Section | Prompt | Control | Exit copy |
| --- | --- | --- | --- | --- |
| Quick Recall | 3.4, 3.5.3 | English word | Four Persian tiles | End practice |
| Reverse Recall | 3.4, 3.5.3 | Persian gloss | Four English tiles | End practice |
| Spelling | 3.4, 3.5.6 | Persian gloss + hint | Inline input + Check | End practice |
| Listening | 3.4, 3.5.8 | Audio only | Play, then four tiles | End practice |
| Word Matching | 3.4, 3.5.3 | Four pairs | Two columns, tap a pair | End practice |
| Fill in the Blank | 3.4, 3.5.6 | Sentence with a blank | Inline input + Check | End practice |
| Speed Challenge | 3.4, 3.5.1 | English word | Four tiles, one total clock | End practice |
| Difficult Words | 3.4, 3.7 | English word from misses | Four tiles | End practice |
| Mixed Practice | 3.4, 3.5 | The next step's prompt | The next step's control | End practice |

### A.3 System states covered

Entry and shell (splash, redirects, 404, storage notice, startup failure, loading),
navigation (four tabs, rail, dock, back, deep links), learning (levels, units,
lessons, intro, choice, spell, cloze, match, rate), review (queue, limit,
overdue, conflict, undo, resume, results), practice (nine modes, scope, TTS gate),
record (statistics, achievements), preferences (speech, sound, haptics, reduced
motion), data (backup, restore, recovery, scheduler switch, storage levels),
platform (offline cache, install, updates, labs).

---

## Appendix B — What must not change

| Area | Rule |
| --- | --- |
| Storage | Same keys, same chunking, same v4 root, same v4 backup object. No migration, no version bump in this plan. |
| Scheduler | Same FSRS-7 path, same rating weights, same daily review limit, same all-or-nothing switch. |
| Lesson composition | Same intro/choice/spell/cloze order, same two exposures per word. |
| Practice | Same nine modes and the same rule that practice never moves a due date. |
| Routes | All 24 patterns, same targets. `/library` redirects. `/` redirects. Labs redirect in production. |
| Icons | Phosphor Duotone, one registry, second tone from `iconSecondary`, Fill only for a state the owning component owns. |
| Offline | No new network dependency on any screen that works offline today. |
| Progress | No screen may write a schedule as a side effect of rendering. |

---

## Appendix C — Decisions taken, and the risks

| Decision | Why | Risk | Mitigation |
| --- | --- | --- | --- |
| Keep four tabs | 4.4's argument still holds: Today's hero is the review | Review becomes harder to find | The bar pill and the §2.4 test; the fallback is written down |
| The bar pill is a second door | It solves the below-the-fold problem without a fifth tab | Two actions in the bar on a review day | Cap the bar at two 44 px targets; the pill is text, not a glyph |
| Lesson rows open the detail | One rule for a row vs a button | One extra press to a named lesson | The hero starts the next lesson in one press; measure the taps |
| 2 × 2 ratings at large text | Four columns cannot hold 200 % text | The stage loses 88–100 px | The stage scrolls; the dock never moves; the interval is echoed |
| Saved practice scope | The label must match the action | A new internal scope value | It filters a practice pool only; it does not touch stored data or the scheduler |
| Restore receipt in the URL | The message must survive the reload | A query param on Settings | It is read once, removed on dismiss, and never reaches storage |
| No history entry for the exit sheet | Back stays unambiguous and deep links do not change | Back leaves the session while the sheet is open | Escape closes the sheet; the sheet is always dismissible by Keep going |
| No long-press anywhere | It is not discoverable on the web and not announced | Fewer shortcuts | Every action has a visible control |

### Open questions for the owner

1. Does the saved practice scope ship in 5.0, or does the button read "Open
   Practice" until it does?
2. Should the You tab keep the due figure as a link, or drop it?
3. Is the 7 / 30 / all-time range computable from the stored ledger without a new
   index? If not, the Statistics copy changes and the range waits.
4. Does the review limit belong in the session header, or only on `/review`?

---

## Appendix D — Evidence index

| Claim | Where it is proved or stated |
| --- | --- |
| 24 route patterns | `tests/e2e/a11y.spec.ts` `ROUTES` |
| Four destinations and the review link | `tests/e2e/shell.spec.ts` |
| Answering moves nothing | `tests/e2e/session-chrome.spec.ts`, `session-stability.spec.ts` |
| A practice exit unblocks Review | `tests/e2e/review-start.spec.ts` |
| Persian is an isolated RTL run | `tests/e2e/phase8.spec.ts:220` |
| 200 % text on six surfaces | `tests/e2e/phase13.spec.ts` |
| Installed-PWA insets | `tests/e2e/practice-feedback.spec.ts` |
| Known red and flaky specs | `docs/e2e-known-red.md` |
| Current navigation decision | `docs/navigation-v4.md` |
| Colour, type, spacing, surface rules | `docs/design-system.md` |
| Palette values | `theme/palette.js` |
| The 4.4 screenshot set | `docs/release/4.4.0/README.md` |

---

End of plan. No application code, test, version, logo or design-system document is
changed by this document.
