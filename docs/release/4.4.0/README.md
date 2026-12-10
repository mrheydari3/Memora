# 4.4.0 "Clear Path" — before and after

Navigation and copy release. Screenshots come from the production export
(`npm run build:web`) with the repository's seeded browser fixture: 28 started
words, 28 reviews, 4 ready and 4 overdue. No storage notice is visible.

- `before/` is the same export built from `main` at `f48da7c` (4.3.0), in a
  detached worktree.
- `after/` is the export of `release/4-4-0-clear-path` (4.4.0).
- Both sets use the same fixture, the same routes, the same engines and the same
  viewport sizes, so a pair differs only by the release.
- Chromium at 320 × 844, 390 × 844 and 1440 × 900; WebKit at 390 × 844 as the
  second-engine sample. Both engines were audited at every width separately by
  `scripts/cross-browser.mjs`, which is the check that carries the guarantee.

Regenerate both sets with `scripts/capture-quiet-focus.mjs`. Run it inside a
worktree at the base commit for `before`, and in the release tree for `after`:

```bash
WIDTHS=320,390,1440 ENGINES=chromium,webkit \
  node --import ./scripts/ts-resolve.mjs scripts/capture-quiet-focus.mjs after /tmp/out
```

## Pairs

| Screen | Chromium 390 | Chromium 1440 | WebKit 390 |
| --- | --- | --- | --- |
| Today (was Home) | `home.png` | `home.png` | `home.png` |
| Learn | `learn.png` | `learn.png` | `learn.png` |
| Words to review (was the Review tab) | `review.png` | `review.png` | `review.png` |
| Practice | `practice.png` | `practice.png` | `practice.png` |
| You (was Profile) | `profile.png` | `profile.png` | `profile.png` |
| Statistics | `statistics.png` | `statistics.png` | `statistics.png` |
| Dictionary | `dictionary.png` | `dictionary.png` | `dictionary.png` |
| Saved | `saved.png` | `saved.png` | `saved.png` |
| Difficult | `difficult.png` | `difficult.png` | `difficult.png` |
| Word | `word.png` | `word.png` | `word.png` |
| Lesson | `lesson.png` | `lesson.png` | `lesson.png` |
| Level | `level.png` | `level.png` | `level.png` |
| Session | `session.png` | `session.png` | `session.png` |
| Results | `results.png` | `results.png` | `results.png` |
| Unit | `unit.png` | `unit.png` | `unit.png` |
| Achievements | `achievements.png` | `achievements.png` | `achievements.png` |
| Settings | `settings.png` | `settings.png` | `settings.png` |
| Settings · offline | `settings-offline.png` | `settings-offline.png` | `settings-offline.png` |
| Settings · voice | `settings-tts.png` | `settings-tts.png` | `settings-tts.png` |

The 320 px pairs are kept in each set for the overflow and target check, and the
session shot is reached the way a learner reaches it: press the review button on
`/review` and wait for the card.

## What was measured on this tree

| Gate | 4.3.0 at `f48da7c` | 4.4.0 |
| --- | --- | --- |
| `npx tsc --noEmit` | 0 | 0 |
| `npm run check:design` | clean, 80 files | clean, 80 files |
| `npm test` · `test:surfaces` · `test:fixtures` · `test:engine` | exit 0 | exit 0 |
| `npm run test:boot` (production export) | 37 passed | 37 passed |
| export e2e (`BASE_URL` = `serve-dist`) | 260 passed, 4 failed, 10 skipped | 261 passed, 4 failed, 10 skipped |
| `scripts/cross-browser.mjs`, Chromium + WebKit | 0 violations, 0 failures | 0 violations, 0 failures |
| dev e2e (`npm run test:e2e`) | 261 passed, 1 failed | 262 passed, 1 failed |
| export bytes (entry chunk) | 1 959.6 KiB | 1 958.3 KiB |
| export bytes (all JS) | 3 512.1 KiB | 3 510.8 KiB |

The four export failures are the same four at both ends — `phase6:89`,
`phase7:11`, `startup:11`, `startup:27` — and `phase7:11` is the single dev-run
failure. All five are recorded in `docs/e2e-known-red.md` with the baseline they
were measured on, and `phase7:11` passes alone at `--workers=1`.

The 390 px matrix in `phase8.spec.ts` (22 routes × axe × 44 px targets) failed
once with the app's own 12 s startup error while the machine built the export;
the same test passed alone at `--workers=1` in 47 s, and passed in both the
export and the cross-browser runs. It is contention, not a change.
