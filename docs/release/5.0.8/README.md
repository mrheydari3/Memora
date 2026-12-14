# 5.0.8 — a progress bar with no value

| | |
| --- | --- |
| Gates | tsc 0 · design 0 · unit **877** · surfaces 16 · fixtures 13 · engine 169 · build 0 · boot 37 · sweep **288 route runs, 0 findings** · dev e2e **389** |
| Branch | `release/5.0.8` |
| PR | #79 — 13 checks green (typecheck, design tokens, unit, storage and concurrency, surfaces and fixtures, memory engine, engine integrity, production build, boot and offline, e2e dev server, e2e production export, cross-browser chromium + webkit, Vercel) |
| Merge | `7d06123` — *Merge release/5.0.8: a progress bar with a value* |
| Deployment | `dpl_BrsT8iXGetB21s7XoX6TKHV7QsjL` — **READY**, promoted to production |
| Live | https://memora-hazel-nine.vercel.app — `/`, `/session`, `/settings` all 200; Settings reads **Version 5.0.8** in WebKit at 393 × 852 |

A bug round over the live app: every route at 320 × 568, 393 × 852 and
430 × 932, Chromium and WebKit, with a seeded library so the states that matter
were reachable (a run in progress, a revealed card, a rating step, a message on
screen, a saved word, a level page, every Settings page, a bad id). The hunt
changed nothing; the list came first.

Most of the app came back clean: no clipped text, no dead end, no scroll trap, no
console error, no failed request, no tap target under 44 × 44 px, no contrast
under 4.5:1, no stale counter, and nothing lost on a reload. One fault was clear
and contained; one needs a decision from Hadi.

## Fix — a meter now says where it is

**What was wrong.** `Meter` passed `accessibilityValue` to the platform view.
React Native Web drops that prop, so on web the element the learner's screen
reader reached was a `progressbar` with a name and no value: `aria-valuenow` was
null on the session meter, on the daily goal and on every level meter. A screen
reader could say "Session progress" but not "1 of 3"; a voice-control user had no
position to aim at.

**What changed.** The same element now sets `aria-valuemin`, `aria-valuemax` and
`aria-valuenow` from the percentage it already drew. One computed value feeds the
visible bar and assistive tech, so they cannot disagree. `ProgressRail` keeps no
value on purpose: it is a step tick, not a measurement.

**Evidence.** `tests/e2e/bug-round.spec.ts` → *the session and the daily goal
report a meter value*: a three-step review, `aria-valuemin` 0, `aria-valuemax`
100 and `aria-valuenow` 0 on the first card, then 33 after one rating, then the
goal meter on Today with its own 0–100 range. On 5.0.7 the same locator returned
`aria-valuenow` null and the spec failed.

Screenshot: `after-meter.png` (WebKit, 393 × 852, the session screen the value
belongs to).

## Found, not fixed — the storage row covers the fourth answer

**What is wrong.** When storage is full, or a save fails, or a schedule has to be
repaired, Memora says so in a row that floats above the session dock. A live
session's body is a fixed stage and takes no rows in its flow, and a four-option
practice card is taller than the row's band: the row sits over the bottom of the
last answer. In WebKit at 393 × 852 the answer's bottom is 696 px and the row's
top is 686 px, so 10 px of the fourth choice is under the message, and that part
of the target cannot be tapped. `notice-overlap-before.png` shows it.

**Why it is not fixed here.** Paying for the row in the stage's bottom padding
does clear it — `notice-overlap-reserved-space.png` shows all four answers above
the row — but the stage then loses the row's full height: with a 132 px row the
answer list ends 144 px above the dock instead of reaching it, and
`practice.spec.ts` ("choice options fill the phone body…") fails on its own rule
that the list fills the body to within 64 px of the footer. Both rules are right;
the row's place is the decision:

- keep the row floating and let the card shrink while it is up (the fix above,
  with the body-fill rule relaxed for that state), or
- draw the row in the page (above the header, not above the dock) so it costs a
  short scroll instead of card height, or
- let a session be the one screen that shows the message only after the card is
  answered, where nothing sits under it.

No code is shipped for this. The screenshots are here so the choice is concrete.

## Also noted

- **WebKit screenshots of the glass rows.** In Playwright's WebKit the page text
  shows through the app bar and tab bar, and the Profile tab labels collide with
  page text. The prefixed `backdrop-filter` is present and supported, and the
  same build shows clean glass in Safari on the phone. Treated as a Playwright
  WebKit rendering artefact, not a product fault.
- **"In review" vs "learning".** Today calls a word in review while Learn's card
  calls the same word learning. Wording, not behaviour; it needs Hadi's voice.
