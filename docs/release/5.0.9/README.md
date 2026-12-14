# 5.0.9 — the storage row moves into the dock

| | |
| --- | --- |
| Gates | tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · cross-browser 6 (Chromium + WebKit on the export) · dev e2e **392** |
| Branch | `release/5.0.9` |
| PR | #80 — 13 checks green after the lockfile fix below |
| Merge | `f6f2c41` — *Merge release/5.0.9: the storage row moves into the dock* |
| Deployment | `dpl_iJ1rdvuftKeFw2DgsNvnQXiygFZh` — **READY**, promoted to production |
| Live | https://memora-hazel-nine.vercel.app — `/`, `/session`, `/settings` all 200; Settings reads **Version 5.0.9** in WebKit at 393 × 852 |

## The lockfile, and why the first CI run was red

The version bump rewrote every `5.0.8` in `package-lock.json`, including the
`y18n` dependency, so `npm ci` asked for a tarball that does not exist and all
twelve jobs failed on the install step. Only the package's own two version fields
change now; `y18n` is back at 5.0.8. `npm ci` runs clean locally and in CI.

5.0.8 found this fault and left it for Hadi, because the first fix broke a rule
that was already in the product. Hadi said to decide. This is the decision.

## The fault

When storage is full, or a save fails, or a schedule needs a repair, Memora says
so in a row. On a phone a scrolling page draws that row inside its body, so it
takes its own room. A live session is not a scrolling page: its body is a fixed
stage over a dock, and the shell drew the row floating above the dock. A
four-option practice card is taller than that band, so the row sat on the bottom
of the fourth answer. In WebKit at 393 × 852 the answer's bottom was 696 px and
the row's top was 686 px: 10 px of the choice was under the message, and that
part of the target could not be tapped.

## What was rejected

Paying for the row out of the stage's bottom padding clears it, but the card is
then 40 px shorter than it should be: the answer list ended 144 px above the
footer instead of reaching it, and `practice.spec.ts` — *choice options fill the
phone body* — failed on its own limit of 64 px. That rule is right: the card
fills the body. So the row had to move, not the card.

## The change

`SessionDock` reserves one line from the first frame for the step's note, so a
verdict can land without moving the button under it. That line is where the
storage row goes now.

- `StorageNotice` has a third variant, `dock`. It draws one row as a single
  line: the same icon, the same words, `Try again` at 44 × 44, the message cut
  with an ellipsis. No background band, no floating layer. The row that explains
  the failure wins the line (a write failure, then a repair, then the engine's
  own message).
- `SessionDock` renders it in the reserved note slot. While the row is up, the
  dock reserves the slot even on a revealed rating card, whose note would
  otherwise collapse.
- `app/session.tsx` passes the row when there is one, and tells the shell this
  page draws it, so the floating copy stands down on a phone. A wide screen keeps
  the floating row it has.
- A verdict keeps the line while it is up: a wrong answer still says "Not quite"
  instead of being replaced by a storage message. The row returns on the next
  step. Nothing is covered in either state.

The card keeps its height, the four answers stay whole, and the dock's geometry
is the geometry it already had.

**At 200 % text** the full sentence cannot fit in one line of the dock, and the
shell treats a cut word as a fault (`phase13` measures it), while the four answers
still have to fit above the dock. So the dock uses a shorter label at that size
— "Storage is full", "Could not save", "Schedule repaired" — and the full
sentence stays the row's accessible name, so a screen reader still hears all of
it. Nothing is cut, and the dock does not grow.

## Evidence

`tests/e2e/session-notice.spec.ts` — *the storage row and the last answer do not
overlap* — seeds a two-card practice run, makes every write after boot fail,
answers the first card, and then checks three things at three sizes: the row is
inside the dock, every answer sits inside the list, and no answer's bottom
reaches the row's top.

| Size | Row inside the dock | Answers clear of the row |
| --- | --- | --- |
| 393 × 852 | yes | 4 of 4 |
| 320 × 568 | yes | 4 of 4 |
| 393 × 852 at 200 % text | yes | 4 of 4 |

On 5.0.8 all three cases fail (the row's top is above the dock's top, and the
fourth answer reaches into it). On 5.0.9 they pass in Chromium and in WebKit.

Screenshots: `before.png` (5.0.8 in production, WebKit, 393 × 852) and
`after.png` (this build, same seed, same size).

## Found, not fixed

- WebKit screenshots show page text through the glass rows; Safari on the phone
  does not. Judged a Playwright artefact, not a product fault.
- Today says "in review" where Learn says "learning". Wording only; it needs
  Hadi's voice.
