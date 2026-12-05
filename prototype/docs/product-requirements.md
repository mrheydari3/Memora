# Product requirements — Memora 4.0 (Stage One scope)

## 1. Product statement

Memora 4.0 is a dedicated English → Persian vocabulary platform for Persian speakers. It ships a
fixed A1–C1 curriculum, schedules with FSRS-6, and works offline with no account. It is not a
general flashcard app and not a four-skills language course.

## 2. Goals

| G | Goal | How the prototype demonstrates it |
| --- | --- | --- |
| G1 | One obvious next action | Home has a documented recommendation order and one primary button |
| G2 | A guided A1–C1 path with no deck building | Learn: level → unit → lesson → session, 60 lessons |
| G3 | Honest scheduling | FSRS-6 intervals shown on rating keys; undo; parameters as facts |
| G4 | Practice that cannot fake progress | Practice writes only mistake events; checked by a walkthrough assertion |
| G5 | Local-first and offline | One localStorage record; no network calls; offline flow tested |
| G6 | Nocturne Focus preserved | Palette generated from `theme/palette.js`; zero hand-written colour values |
| G7 | English UI, Persian content | UI strings English; Persian only for glosses, examples and prompts |
| G8 | Phone, tablet, desktop | Dock < 900px, rail ≥ 900px; 72 measured route/viewport combinations |

## 3. Non-goals (explicitly out of scope for Stage One)

- Production implementation, deployment, or a merge to `main`.
- Accounts, sync, social features, payments, analytics.
- A placement test, CEFR certification, or any proficiency claim.
- New vocabulary content beyond what the repository already contains.
- Light theme, new branding, new accent colour.
- Audio recording or pronunciation scoring.

## 4. Personas

1. **A1 beginner, phone, 8 minutes a day.** Needs one button, short lessons, Persian meanings, no
   setup decisions.
2. **B2 learner returning after a break.** Needs an overdue backlog that is honest, a capped queue,
   and a way to see what is coming.
3. **C1 learner on desktop.** Needs density: 760px column, rail navigation, statistics, weak words,
   keyboard control.
4. **Reviewer (Hadi).** Needs scenarios, a component gallery, a storage reset, and documentation that
   states limits instead of hiding them.

## 5. Functional requirements

### 5.1 Curriculum engine
- FR-C1 Bundled A1–C1 data only; no user-created decks.
- FR-C2 Every entry exposes exactly what the data contains: `id`, English, Persian, example, level.
- FR-C3 Lessons are deterministic slices of 12 words; 12 lessons per level; 60 total.
- FR-C4 Any level is open at any time; the starting level is a preference.
- FR-C5 Lesson overview states word count, structure and estimated time before starting.

### 5.2 Learning engine
- FR-L1 A lesson has 12 intro steps and 12 recall steps; the denominator is fixed at creation.
- FR-L2 Progress advances on Continue, never on submit.
- FR-L3 A wrong answer shows the correct answer and the Persian gloss before advancing.
- FR-L4 Exiting asks first; the session resumes at the same step.
- FR-L5 A completed lesson updates memory records and records one lesson result.

### 5.3 Memory engine
- FR-M1 FSRS-6 via `ts-fsrs@5.4.1`, preset retention 0.90, steps 1m/10m.
- FR-M2 Rating keys show real interval previews.
- FR-M3 A rating applies once; a repeated tap is ignored.
- FR-M4 Undo restores the previous memory record and removes the log entry.
- FR-M5 Mastery requires Review state, ≥ 21 days stability, ≥ 3 reps, and is labelled as recall of
  one word, not proficiency.

### 5.4 Practice engine
- FR-P1 Nine modes, each with a purpose line and an instruction sheet.
- FR-P2 Scope by level or all.
- FR-P3 Practice must not change any memory record's due date (verifiable assertion).
- FR-P4 Practice records mistake events and a practice summary.

### 5.5 Dictionary engine
- FR-D1 Instant search over English and Persian with Arabic yeh/kaf and ZWNJ folding.
- FR-D2 Filters by level and by memory state.
- FR-D3 Word details show only facts present in the data; absent fields are labelled absent.
- FR-D4 Bookmark from dictionary, lesson or details.

### 5.6 Intelligence engine
- FR-I1 Home recommendation order documented and implemented in one module:
  resume → offline → overdue → due → welcome-back (≥ 3 days) → new words → weak words → complete.
- FR-I2 Weak-word ranking from lapses, wrong recalls and practice mistakes.
- FR-I3 Every statistic labelled by evidence type (measured / observed / estimated / coverage).

### 5.7 Platform
- FR-X1 Local-first: one namespaced record, no network at runtime.
- FR-X2 Offline: all learning functions available; speech may not be.
- FR-X3 Backup export/import with validation; invalid files change nothing.
- FR-X4 No service worker in the prototype (so it cannot affect production caches).

## 6. Non-functional requirements

| Area | Requirement | Evidence |
| --- | --- | --- |
| Accessibility | WCAG 2.2 AA intent; keyboard path for every flow | `accessibility.md`, contrast measured |
| Responsive | No horizontal overflow 320–1440px | 81 measurements (9 routes × 9 widths), all pass |
| Targets | ≥ 24×24 CSS px | Measured: zero violations in content areas |
| Performance | Usable on a mid phone; no layout shift on load | 503 kB JS / 146 kB gzip; single bundle, no remote fonts |
| Privacy | No analytics, no accounts, no network calls | No fetch in source; storage key documented |
| Isolation | No production key, cache, route or config touched | `scripts/reset.mjs` scan |

## 7. Acceptance for Stage One

1. Prototype runs from a documented command on 127.0.0.1:5184.
2. All five destinations and both session kinds are reachable and interactive.
3. Typecheck and production build pass.
4. Walkthrough: 25 checks, 0 failures, 0 skips.
5. Responsive: 81 measurements, 0 failures.
6. Accessibility: axe-core 0 violations (15 surfaces × 2 widths); 200% text-size pass with 0px
   overflow at four widths.
6. Wireframes and docs exist and are consistent with the built screens.
7. No production file modified.

## 8. Success metrics for Stage Two (defined now, measured later)

- Lesson completion rate and step-7 drop-off.
- Review return rate at the first scheduled interval.
- Share of sessions finished within the stated time estimate.
- Rate of "undo" usage per review (a proxy for rating confusion, not failure).
- Words reaching mastery per 100 introduced.

None of these are measured in Stage One; no number in this package is a usage claim.
