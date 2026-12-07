# Rollback, device checklist and PR readiness

## Rollback

**No learning data is touched by anything in this branch.** To undo it:

```bash
git checkout main          # the branch is unmerged; main never had this code
git branch -D feat/unified-interaction-engine
```

That is the whole procedure. There is no migration to reverse, no column to drop, no
stored key to rewrite, no cache to invalidate.

Why it is that simple, stated as facts rather than intentions:

| Thing that could make a rollback hard | State in this branch |
| --- | --- |
| Storage schema | unchanged — no file under `services/storage/` was edited |
| Stored settings | two **optional** fields added; an install that never wrote them reads the defaults, and reverting simply stops reading them |
| Learning ledger / FSRS-7 | untouched; the engine cannot import them (asserted by test) |
| Deck, card or review rows | untouched |
| Service worker cache name | unchanged by hand — it derives from the build's own hash |
| Dependencies | **no package added**; the icons are vendored source |
| Assets | no new binary asset |

Partial rollback is also available and was designed for: the compatibility layer
(`decideSwitchLayer`, the `HapticsEngine` shim) means a single screen can be moved
back to the old call shape without reverting the engine.

If a device turns out to be worse after this branch, the fastest safe revert of the
*behaviour* alone is the stored preference — haptics off works per-install and writes
nothing else. The animated icon mode cannot be re-enabled from storage: it was
deleted, not flagged, and returning to it means reverting this commit.

## The device checklist (for your thumb)

Run on the iPhone you validated the switch technique on, from the installed icon and
from Safari. Each line is a pass/fail you can see or feel, not a code review.

**Dock**
1. Press the tab you are already on. **No tick.** It must feel like nothing happened.
2. Press another tab. **One** tick, the destination icon is drawn still, the lens moves.
3. Press and drag across the dock, release on a tab. One tick at release, not during.
4. Press a tab and slide off it before releasing. No tick, no navigation.
5. Tab between dock items with a hardware keyboard. One tick per stop; no icon moves.

**Learning**
6. Rate a card. One tick, one tile response, no second pulse.
7. Answer a question. One tick on the option, then the outcome — the outcome tick
   must arrive *after* the answer is judged, not when the tile is pressed.
8. Get one right, then one wrong. The two must feel different.
9. Undo a rating. One tick, and the card returns.
10. Finish a session. One completion cue on the results screen, not on every render.

**Silence and disability**
11. Turn haptics off in Settings. Every control still works; nothing ticks.
12. Set Motion to "reduced". Screens enter still and the tab lens jumps; nothing blanks.
13. Nothing in Settings promises an animated icon any more.
14. Borrow a phone with Reduce Motion on. Follow-system must honour it even though
    the in-app preference says follow-system.
15. Disable a control (any screen with a disabled primary). It must not tick, not
    animate and not tint.

**Axes**
16. VoiceOver: the dock reads five tabs with selected state; the icons are not extra
    stops.
17. 200 % text: nothing clips in the dock, the rail or the rating row.
18. RTL: the dock order and the rail's icons mirror; no icon is upside down.

Anything that fails, the lab can name the channel and the reason — that is what the
bench is for.

## PR readiness

| Item | State |
| --- | --- |
| Branch | `feat/unified-interaction-engine`, off `d8bdb91` |
| Commits | one per phase, conventional subjects, path-scoped |
| Merged to main | **no** |
| Deployed | **no** |
| Existing tests weakened, skipped or deleted | **no** — 1 test rewritten because the behaviour it asserted (global 60 ms coalescing) no longer exists; its replacement asserts the stronger property |
| New tests | 5 unit suites for the engine, 7 icon assertions, 2 e2e navigation regressions, 1 boot test for the lab's absence |
| Unrelated files touched | none; the eight TTS files are byte-identical (hashes in `09-verification.md`) |
| Dependencies added | none |
| Docs | this directory, 12 files |

**Review order.** `03-event-contract.md` → `05-architecture.md` → the four engine
test suites → `HapticPressable` → `policy.ts` → the icons. The haptics rewrite reads
best after the contract, because half its diff is deleted gates.

**What a reviewer should be suspicious of**, named honestly:

1. `resolveChannels` is called during render. It is pure and cheap, but if it ever
   gains an effect, the render path changes shape. Keep it pure.
2. The dedupe exemption for `phase: 'pressed'`. Removing it silently loses the first
   cue of a fast tap; a test covers it.
3. The motion registry must return to zero controllers. A leaked registration means a
   hidden icon animating forever; a test asserts size 0 after unmount.
4. `TabIcon` is unused but present. Delete deliberately if nothing else wants it.
5. The keyboard rating path is intentionally un-migrated (`10-known-limitations.md`).
