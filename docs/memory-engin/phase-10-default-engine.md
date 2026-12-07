# Phase 10 — FSRS-7 is the scheduler

Status: merged to `main`.

The switch is gone. Memora runs FSRS-7 the way it runs the rest of the app: with
no configuration and no ceremony. What used to be an opt-in in Settings is now a
launch step, and the chapter in Settings reports the state instead of asking for
a tap.

## What happens on first launch of an older library

1. **Read.** The stored library is read and hydrated — chunks first, because a
   chunked root carries counts, not words.
2. **Check.** If every word is already on FSRS-7, nothing is written.
3. **Move.** Otherwise the same all-or-nothing migration Settings used to run:
   every word's answers are replayed through FSRS-7, a copy of the library is
   taken, the new state is written in one commit, and the result is read back and
   verified. Due dates, counters, review rows and lessons are preserved exactly;
   only the model state of each word is re-derived. ADR 0002 still holds: an
   FSRS-6 stability is never copied into an FSRS-7 record.
4. **Report.** The four steps — checking, rebuilding, writing, verifying — run in
   a notice at the top of the screen. On success it clears; the chapter in
   Settings then reads **New scheduler — On**.

If the move cannot complete, the library is left exactly as it was and the notice
says why, in words and in MB:

- **No room:** "Switching this device to FSRS-7 needs about X MB of room for all
  N words, and Y MB is free. Nothing was changed…"
- **A word cannot be rebuilt:** "N of M words cannot be rebuilt from their
  answers, so the library was left on the scheduler it already uses. Nothing was
  changed (…no rated answer is stored for this word…)."
- **The copy cannot be saved:** the same sentence with the bytes it needed and
  the bytes that were free, plus the browser's own reason.

The launch step asks the planner **before writing anything**: a library with even
one word that cannot be rebuilt is never started, so there is no copy to restore,
no extra revision and no churn on a store that cannot switch. The refusal is read
from a read-only plan, so "left exactly as it was" is a fact rather than a
rollback. The same all-or-nothing executor still exists for the case where the
store changes between planning and writing; it restores byte for byte, and a
rollback re-reads the store so the tab's next save is not a conflict.

None of these is a fallback to a number nobody can see: the library stays on its
current record and keeps working.

Two deliberate deferrals:

- **A session in progress.** A launch with a live session does not move the
  library. The copy the move relies on holds no running session (the recovery
  contract), so restoring it mid-session would drop the learner's place. The move
  waits for the next launch without one.
- **Nothing stored yet.** An empty library gets the marker written directly: the
  first answer schedules on FSRS-7 from the start.

Deactivation still exists and is still honest about what it is: Settings →
Memory engine → **Return to the previous scheduler** restores the copy saved
before the switch and says how many answers given since are not in it. After a
return, the chapter offers the switch again, which is the only state in which a
manual switch is needed.

## The quota-unit bug that had to be fixed first

The switch refused at full-library size (`F4`, 6,080 words) with "the current
library could not be preserved", in Chromium as well as WebKit. The copy of the
library is a copy of the *root*, which lives in localStorage's 5 MiB, but the
room check was measured against the IndexedDB budget reported by
`navigator.storage.estimate()`. A monolithic 3.3 MB root therefore passed a check
against gigabytes and then failed the local write.

Fixed by measuring local bytes as local bytes, moving a monolithic library into
the chunked layout before its copy is taken (same state, so nothing about the
library changes), and reporting the numbers on every failure path. Details and
the WebKit evidence are in
[phase-9-activation-ui.md](phase-9-activation-ui.md#why-the-first-attempt-on-the-phone-could-not-succeed).

One more staleness bug surfaced while making the move automatic: the storage
layer cached the root it saw at process start, so the screen that painted right
after a move kept showing the pre-move library until a reload. Reads now prefer
the live root (`loadLearningSnapshot`), and the store re-reads through
`readLatestLearningState` after the move.

## Where it lives

- `services/storage/engineDefault.ts` — `ensureDefaultEngine`: the launch step,
  its outcomes (`already-active`, `activated`, `deferred`, `refused`,
  `rolled-back`, `failed`) and the plain-words phases.
- `store/useLearningStore.ts` — runs it during hydration, before the first screen
  reads a due date, and re-reads the store when it moved.
- `components/StorageNotice.tsx` — the engine row has its own line and test id,
  so a full-storage notice and the move's message can both be visible.
- `app/settings/index.tsx` — reports **New scheduler — On/Partly**; the switch
  row appears only after a deactivation.

## Gates

`tsc` clean; unit **496**; engine **158**; storage suites **110** (including the
four new default-engine tests: move, idempotence, refusal, empty library);
surfaces **11**; fixtures **13**; design clean; e2e **129/129** on the dev server
and **26/26** boot/offline on the export; cross-browser clean. No test deleted or
skipped. Two tests changed with the feature, and only their expectations:

- `tests/e2e/phase9-activation.spec.ts` — used to drive the opt-in flow; now
  asserts the launch move, the **On** chapter, the way back, and the rollback
  notice for a library that cannot move wholly. The behaviour it guards is the
  same; the entry point is not.
- The quota-notice test in `flows.spec.ts` reads `storage-save-notice` exactly as
  before; the engine's row was given its own id so the save notice is no longer
  displaced.
