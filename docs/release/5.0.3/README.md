# 5.0.3 — the Memory engine chapter reports the scheduler once

One row removed. On the live 5.0.2 Settings page, Hadi crossed out the row
"Return to the previous scheduler" (description "Restores the copy saved before
the switch; answers given after it are not in that copy") and wrote "remove".
Nothing else changes: the same page, the same order, the same 56 px rows, the
same Nocturne Focus look and the same logo.

## What changed

The Memory engine chapter (`app/settings/index.tsx`) now reads as the state the
library is in:

- A library on FSRS-7 shows the **New scheduler** row alone, with its `On` or
  `Partly` value.
- A library that kept the previous scheduler still shows **Switch to the new
  scheduler**, so the choice is reversible in the one direction the page offers.

The confirmation card that the row opened, its handler and the page's local step
variant go with it. They were reachable only through that row.

## What did not change

- **No stored data is touched.** No migration, no deletion. The copy saved before
  the switch stays where it was, and so does every word, review and due date.
- **The engine default code is untouched.** `services/storage/engineDefault.ts`
  still returns `opted-out` for a library whose learner chose the previous
  scheduler, and that path is now covered by an e2e test that seeds that state
  and reloads.
- **No test was deleted or loosened.** The two tests that drove the removed row
  now assert it is absent, and one keeps its subject by seeding the state the row
  used to leave behind.

## Evidence

`tests/e2e/settings-rows.spec.ts` (runs at 320 px and 393 px in Chromium and
WebKit) now also asserts that the rendered Settings text does not contain
"Return to the previous scheduler", in a row, a heading or a card.

`tests/e2e/phase9-activation.spec.ts` asserts the Memory engine chapter holds
exactly one row at both widths, that the confirmation id `engine-return-count`
cannot appear, and that the stored library is still on FSRS-7 with a record for
every word.

WebKit, 393 × 852, production export — the chapter holds one row:

![The Memory engine chapter with only the new scheduler row](verify/memory-engine-393-webkit.png)
