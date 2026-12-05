# Migration plan — 3.2.0 flashcard app → 4.0 vocabulary platform

Stage Two only. Ordered so that every step leaves the app shippable.

## Phase 0 — Decisions and legal (blocking)

| # | Task | Owner | Blocks |
| --- | --- | --- | --- |
| 0.1 | Confirm redistribution rights for the Persian glosses and examples (b-amooz origin) | Hadi | Any public release |
| 0.2 | Approve the five-destination navigation and Settings moving into Profile | Hadi | Phase 2 |
| 0.3 | Approve the lesson size (12 words) and the 60-lesson structure | Hadi | Phase 3 |
| 0.4 | Approve "mastered" definition (21 days, 3 reps) and the non-proficiency copy | Hadi | Phase 3 |

If 0.1 cannot be cleared, 4.0 can still ship to the owner privately, but not publicly. Do not defer
this to launch week.

## Phase 1 — Engines behind the existing UI (S/M)

1. Port `lib/engines/curriculum` from the prototype, with the full 6,080-word data.
2. Port `memory`, `learning`, `practice`, `dictionary`, `intelligence` with unit tests.
3. Keep the current UI untouched; wire one hidden debug screen to prove the engines run in the app.
4. Ship nothing to users.

Exit criteria: all engine tests pass on device; practice firewall covered by a test.

## Phase 2 — Navigation and shells (M)

1. Add the Learn and Practice tabs; move Settings into Profile's stack.
2. Build Home's recommendation card and its documented rule order.
3. Add the Dictionary entry point.
4. Keep the old deck screens reachable behind a "Legacy decks" row for one release.

Exit criteria: five destinations, no dead ends, one-time explainer for the navigation change.

## Phase 3 — Learning loop on device (L)

1. Lesson session (intro → recall) using the v3 surfaces, one 12-word lesson at first.
2. Review session with FSRS ratings and undo.
3. Results screens for lesson/review/practice.
4. Resume after app kill (session persisted).

Exit criteria: a full lesson and a full review on iOS and Android, offline.

## Phase 4 — Content expansion (M)

1. Fill the production 60-lesson shape (12 lessons × 12 words per level, 3 units of 4) over 6,080 words.
2. Add Persian example translations only if licensed and reviewed.
3. Add IPA/part-of-speech only from a licensed source; otherwise keep the explicit "not in dataset"
   label.

Exit criteria: 60 lessons, no invented metadata, every word traceable to the source dataset.

## Phase 5 — Data migration and service worker (M)

1. Implement the idempotent migration from the nine v3 keys.
2. Add `memory:v4:*` keys; keep v3 keys intact.
3. Introduce `memory-v8` cache with a tested rollback to `memory-v7`.
4. Run on a copy of real data before release.

Exit criteria: v3 progress visible after upgrade, no data loss, rollback tested.

## Phase 6 — Accessibility and QA (M)

1. Screen-reader pass per destination.
2. axe in CI on the web build.
3. 200% zoom and text-spacing checks.
4. Real-device target sizes.
5. Usability test with 5–8 Persian speakers.

Exit criteria: no open AA failures; findings triaged.

## Phase 7 — Release (S)

1. Version `4.0.0`.
2. Release notes that name the navigation change and what happens to old decks.
3. Staged rollout; monitor crash-free rate and lesson completion.
4. Rollback plan: previous build plus `memory-v7` cache restore.

## Sequencing rules

- Do not start Phase 3 before Phase 1's practice firewall test exists; it is the rule most likely to
  be broken by a later shortcut.
- Do not delete v3 keys in 4.0. Deletion is a 4.1 decision after one release of real usage.
- Do not ship the prototype's `/gallery` or `/reset` routes.
- Do not copy prototype CSS into RN; copy decisions, rebuild surfaces.

## Effort shape (relative, not a schedule)

| Phase | Size | Why |
| --- | --- | --- |
| 0 | S | Decisions, but they gate everything |
| 1 | M | Pure code with tests, no UI risk |
| 2 | M | Navigation is user-visible and needs care |
| 3 | L | The actual product; most interaction states |
| 4 | M | Content work; depends on licensing |
| 5 | M | Data risk; needs rollback rehearsal |
| 6 | M | Independent, can run in parallel with 3–4 |
| 7 | S | Mechanical if 0–6 are done |

## Rollback

Every phase is additive. The only irreversible step is a storage migration, so it is written last
(Phase 5), tested against a copy, and designed to leave the old keys readable.
