# Batch 5 evidence — the rest of storage, the goal copy, and the recovery panel

Branch `repair/v4-production-hardening`, from `eaf26e7`. No new dependency, no route, dock or design
change, no weakened test.

## Storage defects

| ID | Fix | Proof | Red |
| --- | --- | --- | --- |
| D-1.6 | A restore trims unreferenced progress generations after its verified swap. The generation the recovery snapshot pins is kept, because deleting it would break the way back; a newer restore releases it and the next trim collects it | `backup.test.ts`: restore over a chunked root with an extra orphan generation — orphan gone, pinned generation kept | yes: "the unreferenced generation is collected" failed |
| D-1.7 | Field-level settings merge on write (`services/storage/settingsMerge.ts`), inside `withStorageLock('memora-v4-settings')`, with the store adopting the merged result | `settingsMerge.test.ts`, 7 cases | yes: module did not exist; the merge was missing |
| D-1.8 | Save pause after three consecutive non-conflict failures, returning `stage: 'backoff'` without touching storage; lifts on a smaller state or an explicit `force` | `persistence.test.ts`: six failing saves — attempts stop growing after the third, a smaller state resumes | yes: no `resetLearningSaveBackoff` export, attempts grew |
| D-1.10 | The synchronous catch removes the temp root best-effort before falling through | `persistence.test.ts`: sync root swap fails and async path fails too — no temp key left | yes |
| D-1.11 | Reads that could throw before the swap now return `failed` with a reason (`restoreV4Backup`, `replaceRootAtomically`, `recoverSnapshot`) | `backup.test.ts`: a storage double that throws on every read — restore resolves `failed`, does not reject | yes: "Got unwanted rejection" |

D-1.11's compensating write had already disappeared in Batch 4, when the restore became one atomic
swap; the remaining throw path was the unguarded read, which is what this batch closes.

### Why settings merge and not a revision

A settings revision would tell a tab that it lost, but not stop it from losing: the tab would still
have written its stale object. Merging only the fields this tab changed prevents the loss. A revision
would also change the stored shape every existing read depends on, and would need a migration for a
defect that the merge closes without one. Live adoption of external changes on the `storage` event was
not added: it would rewrite the page under the learner mid-toggle, and the read-merge-write is what
the defect needs.

## Goal copy

The goal is rendered only on Home. Profile and Statistics never read `dailyNewGoal` or
`goalRemaining`; the only "left today" in the app is the review allowance, which is an enforced limit.
The strings the brief remembered ("New words left today", `newToday / dailyNewGoal`) exist only in
`prototype/`, which is not shipped.

`goalCopy()` in `services/engines/stats.ts` is now the single generator:

| State | Headline | Badge |
| --- | --- | --- |
| 3 of 20 | 3 of 20 new words | 17 to the goal |
| 19 of 20 | 19 of 20 new words | 1 to the goal |
| 20 of 20 | 20 new words today | Goal met |
| 25 of 20 | 25 new words today | Goal met |

The met state keeps the existing caption line: "The goal is a target, not a limit — keep going if you
have time." Nothing says left, remaining or quota. The badge is deliberately compact: it shares a row
with the reviews count at 320px and 200% text, where "17 words to the goal" does not fit. Proof:
`goalCopy.test.ts`, 4 cases, red before the function existed; `phase8.spec.ts` keeps the badge inside
the viewport at 320px and 200% text.

## Recovery panel in a browser

Built export served from `dist` on `127.0.0.1:4173`, opened in the packaged Chromium with a seeded
snapshot (248 words, Dec 5, 1:00 PM).

| File | What it shows |
| --- | --- |
| `screenshots/phase11/recovery-line-390.png` | Data chapter at 390, recovery row between Export and Restore |
| `screenshots/phase11/recovery-confirm-390.png` | Confirm chapter at 390 |
| `screenshots/phase11/recovery-line-1440.png` | Data chapter at 1440 |
| `screenshots/phase11/recovery-confirm-1440.png` | Confirm chapter at 1440 |

Measurements: no horizontal overflow at either width (`scrollWidth - clientWidth = 0`); every
interactive control at least 44px in both dimensions; no row text clipped (`scrollWidth <= clientWidth`
per text node); both confirm rows 350px wide inside 390 and fully inside the viewport.

Focus order follows the page: Go back, Text-to-Speech, haptic switch, sound switch, Offline & install,
Export backup, Recover previous progress, Restore backup, Go back to this snapshot, Keep my current
progress. The two confirmation actions come after the row that opened them, primary first.

The panel uses the same chapter label, pane radius, 64px lines, icon tiles, chevron and warning tone as
the rest of the Data chapter. No design change was needed; nothing in the panel was restyled.

## Gates

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` | 0 |
| `npm test` | 433 domain + 3 service-worker, fail 0 |
| `npm run test:surfaces` | 11 |
| `npm run test:fixtures` | 13 |
| `npm run check:design` | clean, 62 files |
| `npm run test:boot` | 21 passed |
| `npm run test:e2e` | 121 passed, 0 failed (ran alone) |
| `npm run build:web` | exported, worker `memora-v4-shell-feb1dd830864`, 17 precached |

## What is left in storage

None of the five storage defects. Remaining known limits are outside them:

- `navigator.locks` is the only cross-tab serialisation; without it the swap and the settings merge
  each keep a one-`await` window, as documented on the root path.
- The save pause uses record count as its cheap size proxy; it never measures bytes by serialising.
- A settings field written by two tabs at once resolves to the last writer. That is intentional: the
  merge protects fields, not individual keystrokes.
- Real iPhone/Safari/PWA validation (`G-2`) is still unavailable on this host.
