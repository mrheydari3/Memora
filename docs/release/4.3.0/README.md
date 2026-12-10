# 4.3.0 "Quiet Focus" — before and after

Presentation-only release. Screenshots come from the production export
(`npm run build:web`) with the repository's seeded browser fixture: 28 introduced
words, 28 reviews, 4 due and 4 overdue. No storage notice is visible.

- `before/` is a build of `main` at `99d26e5` (4.2.0), the branch point.
- `after/` is a build of `release/4-3-0-quiet-focus` (4.3.0).
- Both sets use the same fixture, the same routes and the same viewport sizes, so
  a pair differs only by the release.
- Chromium at 390 × 844 and 1440 × 900 for all eleven changed screens.
- WebKit at 390 × 844 for home, session, practice and profile.

Regenerate both sets with `scripts/capture-quiet-focus.mjs`. Run it inside a
worktree at the base commit for `before`, and in the release tree for `after`:

```bash
WIDTHS=390,1440 ENGINES=chromium,webkit \
  node --import ./scripts/ts-resolve.mjs scripts/capture-quiet-focus.mjs before-clean /tmp/out
```

## Pairs

| Screen | Chromium 390 | Chromium 1440 | WebKit 390 |
| --- | --- | --- | --- |
| Home | `home.png` | `home.png` | `home.png` |
| Learn | `learn.png` | `learn.png` | — |
| Review | `review.png` | `review.png` | — |
| Practice | `practice.png` | `practice.png` | `practice.png` |
| Profile | `profile.png` | `profile.png` | `profile.png` |
| Statistics | `statistics.png` | `statistics.png` | — |
| Dictionary | `dictionary.png` | `dictionary.png` | — |
| Saved | `saved.png` | `saved.png` | — |
| Word | `word.png` | `word.png` | — |
| Session | `session.png` | `session.png` | `session.png` |
| Difficult | `difficult.png` | `difficult.png` | — |
