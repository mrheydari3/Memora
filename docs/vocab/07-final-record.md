# 07 — The final vocabulary record

The vocabulary is frozen at R5. This file is the record of what exists, how it
is built, and what may never change again.

## Ids

Every card id is `en-<level>-<nnnn>`:

- `<level>` is `a1`, `a2`, `b1`, `b2` or `c1`, minted at the card's level;
- `<nnnn>` is four digits, dense per level from `0001`, with no gap and no
  repeat;
- an id is never reused, never renumbered and never moved to another level.

The last id of each level is `en-a1-0929`, `en-a2-0884`, `en-b1-0856`,
`en-b2-1536` and `en-c1-1541`. The level label records where the card was
minted. A later level correction changes the card's `level` field, not its id.
A learning record is addressed by the id alone, so this rule is what keeps saved
progress valid for ever.

The id fingerprint is a SHA-256 over `id:level` for every entry, in curriculum
order (A1 → C1, ids ascending), joined by `\n`:

`7b64c35e51f1c22aa6f92b24857914e56049e30cf837964db0f80ec6823b33ab`

`data/englishVocab/freeze.test.ts` fails if the digest, the per-level counts,
the first or last id, or a card's level changes.

## Counts

| Level | Cards | Last id |
| --- | ---: | --- |
| A1 | 929 | `en-a1-0929` |
| A2 | 884 | `en-a2-0884` |
| B1 | 856 | `en-b1-0856` |
| B2 | 1,536 | `en-b2-1536` |
| C1 | 1,541 | `en-c1-1541` |
| **Total** | **5,746** | |

The course built from this pack has 481 lessons and 122 units.

## Pack hash

`/content/v2/manifest.json` carries schema 2 and pack hash:

`c46a69e23924663df09edaa70b8ad9873d190b271c77996980003e3d97fa7203`

The hash covers every delivered card — id, level, front, gloss, both examples
and the grammar row — plus every chunk file and level pack. The freeze test
rebuilds the plan from the source and asserts this exact hash, so the composed
cards and the shipped pack are byte-for-byte equal.

The full build writes 247 content files (3,073,905 B). The service worker is
`memora-v4-shell-5674df366c3b` with 18 precached shell paths.

## How the content is built

The shipped card is composed at import by `data/englishVocab/examples/index.ts`:

```
generated base (a1.ts … c1.ts)
  → examples layer   (second sentence, keyed by id)
  → spelling layer   (British front, recorded American variant, sentences)
  → gloss layer R4   (rewritten Persian, keyed by id)
```

There is no hand edit inside a generated file. R3 wrote the base files once from
`docs/vocab/target/target-list.csv`; every change after that lives in a layer.
Re-running the composition reproduces the shipped pack hash above, so no
regeneration step is needed.

Sources: Oxford 3000 (2,966 rows), Oxford 5000 (1,993, 4,937 unique), the theme
checklist (99 rows) and 722 phrases. The 1,119 provisional cards (A1 38, A2 60,
B1 60, B2 226, C1 735) carry the R4 gloss and the R3-read examples; the remaining
4,627 cards keep their carried content.

## What is open

Nothing in the vocabulary. The id space, counts, layers and pack hash are final.

## The rule

Ids never change again. Content corrections go into the id-keyed layers only:
front and American variant in `spelling/`, sentences in `examples/`, Persian in
`glosses/`. A new pack changes its hash; a phone that holds the old pack drops
stale local data and starts fresh. There is no migration code, and none is
needed.

The gate record for the final state is in `05-apply.md`.
