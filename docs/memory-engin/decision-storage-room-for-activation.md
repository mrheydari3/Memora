# Your library is nearly full — what that means for the new scheduler

For Hadi. No code, no phase numbers.

> **Update (Phase 9):** you chose route **A** and it is built — see
> [phase-9-storage-and-fsrs7.md](phase-9-storage-and-fsrs7.md). The ceiling is gone:
> the chunks (the bytes) live in IndexedDB and the root (the commit) stays in
> localStorage. The "B now, A only if a device fills" recommendation below is kept as
> the record of the reasoning; that page supersedes it.

## The short version

- Nothing is broken, and nothing is switched on. Your phone still schedules exactly
  as it always has.
- On a **full** library — every word in the curriculum, five years of answers — the
  new scheduler cannot be switched on in one go, because the switch has to rewrite
  the whole review history and there is not enough free space in the browser's
  5 MB store to hold the rewrite while it happens.
- There are two honest ways out, and they are different kinds of decision: one is
  engineering work (**A**), one is a product decision (**B**). Neither is free, and
  neither is needed today on a device that is not full.
- My recommendation is **B now, A only if a real device ever fills up**. The
  downside of B is stated below, plainly.

## What a full library can and cannot do today

What it can do: everything you already use — lessons, reviews, practice, statistics,
undo. The new scheduler is built and tested, and a small or medium library switches
in 7 steps without trouble.

What it cannot do: switch a **full** library to the new scheduler in one pass.

| at the worst case (6,080 words, 18,250 answers, five years) | bytes |
| --- | --- |
| free space in a 5 MB browser store | 674,000 |
| what a one-pass switch needs | 2,874,000 |
| short | **2,200,000** |

Almost all of that requirement is the answer history itself, which the switch has
to rewrite and keep a safe copy of. Tidying the store (which I did) took the
always-rewritten part from 520,000 bytes down to 15,000 — a real improvement, and
still nowhere near the 2.2 MB that is missing. I am telling you that rather than
rounding it into a success.

## Option A — move the library to IndexedDB, as its own phase

**What it is:** the browser has a second, much larger storage area (IndexedDB)
next to the 5 MB one the app uses. Moving the library there removes the ceiling:
a full library would have room to switch in one pass, and room to keep growing for
years.

**What it would take:**

- A second storage backend that keeps every guarantee the current one has: one
  atomic save that cannot half-happen, a check that another tab did not save first,
  a marker so cleanup never deletes work in progress, and a recovery snapshot that
  pins the old state.
- A one-way move of every existing library, with its own backup and a way back —
  the riskiest part, because it happens to real data on real devices.
- Two backends to keep working forever: IndexedDB on the web, the current storage
  on phones, because the native app uses a different store.
- Testing that a browser can fail in ways the current store cannot: a transaction
  that starts and never finishes, a second tab writing during the move, a browser
  that evicts storage under pressure.

**Cost, honestly:** about one phase of work, plus a second phase of testing on real
devices before it can be trusted. The failure modes are new, and they touch the one
thing that must never break — a learner's history. Your phone is unaffected either
way.

**What changes for a learner:** nothing they can see. That is the point, and also
the risk: there is no visible benefit until the library is full.

## Option B — accept a partly switched library

**What it is:** the switch runs in batches. On a full library it gets through part
of the words and stops when it runs out of room, saying so with numbers. The words
it switched use the new scheduler; the rest keep using the old one, in the same app,
side by side. Each word follows the scheduler it is actually on, and nothing gets
converted quietly.

**Measured on a full library (5 MB store):** 3,061 of 6,080 words switched, in 13
batches, then it stops. Every switched word works, every unswitched word works, and
the app keeps track of which is which.

**What a learner experiences:**

- The report says the truth: how many words moved, that review dates do not change
  today, and that future dates change for most words. A word rated Easy the first
  time comes back in about 49 days instead of 6 — that is the new scheduler as
  published.
- The library stays **partly switched until space frees up**. The app cannot free
  space by itself: it would need the learner to clear something (browser data is
  the only lever, and that is the library).
- Undo goes back to the safe copy taken before the first batch. That is a real
  restore, not a step-by-step rewind, so undoing after three batches costs the same
  as undoing after one — and there is no "undo the last batch only".
- The screens have to admit the split: some words on the old scheduler, some on the
  new, and a percentage. Anything less would mislead.

**Cost:** no storage work. The engineering is the confirmation screen, the
partly-switched state, and tests that a mixed library behaves. The cost is paid by
the learner in a half-converted library and in copy that has to explain why.

## The numbers side by side

| | today | A: IndexedDB | B: partial switch |
| --- | --- | --- | --- |
| full library switches in one pass | no (short 2.2 MB) | yes | no |
| words switched on a full library | 0 of 6,080 | 6,080 | 3,061, then stops |
| storage ceiling | 5 MB | hundreds of MB (browser-dependent) | 5 MB |
| work | — | one phase + device testing | one screen + mixed-state tests |
| risk to existing data | — | a one-way store move on real devices | none to stored data; a half-converted library |
| learner-visible change | — | none | a split library, explained |
| affects your phone | — | no | no |

## My recommendation

**Take B now, and keep A in reserve.** Wire the activation screen with the
partly-switched state and the honest report; ship that. If a real device ever sits
at the ceiling — not the synthetic worst case — do A as its own phase, with its own
backup and its own testing.

**The downside of B, named:** on a library that is genuinely full, the learner ends
up with two schedulers in one app for as long as the space stays short, and the fix
is not in their hands. If that is not acceptable, then A is the answer — but A is a
storage move on live data, and that is the riskier of the two.

What I would not do: claim the switch fits when it does not, or hide a partial
result behind a cheerful message.
