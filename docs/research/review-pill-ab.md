# Review pill: one combined action, or two separate ones?

Status: a decision note for the plan owner.
Baseline: `main` at `a0bd404`, branch `docs/review-pill-ab`. Sections refer to
[ui-redesign-5.0.md](../ui-redesign-5.0.md). Nothing here changes code, tests,
theme or components.

## 1. The question, and why it is asked now

Should 5.0 carry the review action and the due count in one combined pill in the
Today app bar (`Review 4`), or keep them apart: the number as the hero figure,
the action as the hero button, a quieter repeat below?

Today they are separate — the hero prints `4 words ready` and its button reads
`Review 4 words` (§1.3 B2). Version B of §2.4 puts a bar pill on top.

It matters now because Phase 1 builds the `ReviewPill` (§5.8) and Phase 2 wires
the bar, the hero and the quiet row, then writes the criteria that judge them
(§6, Phase 2); after that the bar is shell, held by `shell.spec.ts` and
`review-start.spec.ts`. The plan also asserts two things that cannot both hold
(section 2).

## 2. What the plan's own reasoning says

§2.4 sets the bar: A (hero plus quiet row) against B (hero plus bar pill), five
participants each; B ships only if first-tap success moves 20 points and nobody
taps the pill expecting a new destination. §6 repeats it in Phase 2.

Twenty points on five people is one person: 3 of 5 against 4 of 5. Were the
builds equally easy, such a gap arises by chance with a one-sided probability
between 0.90 and 1.00 (Fisher's exact test): a difference the sample cannot tell
from noise. Settling 60% against 80% at 80% power needs about 78 people per arm.
The 60–80% is a placeholder, since §2.4 reports no baseline (guess: 50% to 80%).

The threshold prices one side only. §1.3 B2 asks for one print of the due count
per screen, and §6 Phase 2 makes it a row: the count appears once on Today. A
combined pill prints it again. §2.5 rule 4 allows one bar action; §4.3 note 1
allows two on a review day. Neither cost is in §2.4.

One detail: print the size the review will run, not the raw due count — the hero
uses `reviewSessionSize` (`services/engines/recommendation.ts`, `stats.ts`), and
the two differ when more is due than the limit allows.

## 3. Testing it on a phone, with the data Memora really has

One event log per session of use, on the device, capped, read in the dev bench. A session opens on the first Today paint and closes when a review starts
or after 30 seconds in the background (a definition, not a measurement).

Events, one line each: `visit_start` (time, the hero number, the arm), `door`
(hero, pill or quiet row), `review_start` (first card paints), `review_end`
(cards done, queue cleared or not). No words, answers or ids.

Storage: one key in the existing UI namespace, beside
`memora:install:ios-hint-dismissed` (`services/install.ts`), holding the last 100
visits. It sits outside the v4 root, and the backup carries the root only
(`V4Backup`, `backup.ts`), so an export never holds it. No analytics service is
used and no request is made.
Two caveats: §0.2 forbids storage-key changes, read here as the learning root;
§2.4 adds no counter, so the log is an addition Phase 2 must agree to.

| Number | How | What it answers |
| --- | --- | --- |
| Review-start rate | starts ÷ sessions where Today showed a queue | whether the door works |
| Time to the first card | median and p90 of start minus open, per door | §2.4's 5 s and 10 s |
| Taps per session | taps between Today and the first card | more than one is a fail |

Sessions needed, two-proportion formula at 80% power: about 78 sessions per arm
for 20 points, 135 for 15, 290 for 10 (baseline 60–80% — a guess). At one review
a day that is two and a half months per arm for the first, over nine for the
last; one person's sessions are not independent, so the true figure is larger.
The log cannot call a winner inside a release cycle; it can hold a floor — alarm
if the start rate falls 15 points below last month, or the median time to the
first card passes 10 seconds. The winner call belongs to the §2.4 test at about
80 per arm, or to a stated judgement.

## 4. Three other real options

**Ship it and watch.** Cost: a component already listed (§5.8), a second bar
control, the log. Risk: two prints of the count against B2 and the Phase 2 row,
two bar targets against §2.5 rule 4, no way back inside the release.

**Behind a local switch.** Cost: a Settings row, another key (a second deviation
from §0.2), two states to keep green, an accessibility sweep over both. Risk: set
once and never touched, and the data describes the owner, not the learner.

**Keep it separate.** Cost: the door lives in the hero and moves when the hero
changes; the quiet row is the other entry, and §3.2 shows it only when the hero
is not a review. Risk: if the hero button falls below the fold, the P0 the pill
was for (§1.2 A4) returns — and Phase 2 asserts the pill above the fold at
320 × 700 and 200%, the hero button only at 390 × 844.

## 5. Recommendation

Keep them separate. The hero already carries `Review N` in every state where a
review can start (§3.2), so the pill repeats a visible door; in the resume state
it opens the conflict sheet, not a review. The pill also cannot sit alongside B2
and the Phase 2 row, and §2.4's bar cannot be cleared by §2.4's sample.

Instead: one print in the hero, the quiet row only when the hero is not a review,
and the Phase 2 above-the-fold assertion widened to the hero button at
320 × 700 and 200%, where the entry sits.

What would change my mind: that assertion failing, then ship the pill or the
switch; a §2.4 test at about 80 per arm with B 20 points ahead and no destination
mis-taps; or the hero ceasing to be the review when a queue exists.

## 6. Limits

I read the plan, `recommendation.ts`, `stats.ts`, `install.ts`, `backup.ts` and
the two specs; I ran neither the app nor the specs. The 330–380 px
hero, the 320 × 700 assertion and the five-participant sample are the plan's
figures, not mine. The baseline and the daily rate are guesses.