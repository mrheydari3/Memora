# Known limitations

Everything here is a real limit of the Stage One deliverable. None of it is hidden in the UI.

## 1. Content

| Limit | Detail | Consequence |
| --- | --- | --- |
| 720 of 6,080 words | 144 per level, a deterministic subset extracted verbatim | The prototype is not a complete curriculum; the UI states both numbers |
| Prototype scale | 12 lessons × 12 words per level (3 units of 4) = 144 words; 60 lessons, 15 units total | Production needs the same shape over 6,080 words; the shape is proven, the scale is not |
| No IPA | The dataset has no transcriptions | The UI labels "IPA not in dataset" instead of inventing one |
| No part of speech or topic | Not present on any entry | Lessons are sequential; no thematic grouping was fabricated |
| English examples only | No Persian example translations exist | Recall prompts use the Persian gloss alone |
| Licensing unresolved | Persian glosses/examples originate from b-amooz; redistribution permission unverified | **Blocks public distribution** until reviewed; flagged in About and in the approval checklist |
| No frequency data | Not in the dataset | Lesson order is source order, not frequency order |

## 2. Product scope

- No accounts, sign-in, sync or multi-device continuity. Progress is one browser's localStorage.
- No placement test. The starting level is a preference and the copy says so.
- No four-skills assessment. Listening/speaking are not measured; pronunciation audio is device
  speech, not feedback on the learner's speech.
- No notifications, reminders, widgets or widgets-style streak pressure.
- No social features, leaderboards or sharing.
- No teacher/class features.
- No export to Anki, CSV or PDF. Backup is a JSON file of the prototype's own state.
- No dark/light switch: Nocturne Focus is dark-only by specification.

## 3. Technical

| Limit | Detail |
| --- | --- |
| Not the production app | Isolated Vite/React app; no React Native primitives exercised |
| No service worker | Deliberately absent so it cannot interfere with production caches on the same origin |
| Not installable | No manifest or install prompt; the Offline screen says installation is Stage Two |
| One browser engine tested | Chromium via Playwright; Safari, Firefox, iOS and Android untested |
| Bundle not split | One 503 kB JS chunk; Vite warns above 500 kB |
| Speech depends on the device | Voices, accents and offline availability vary; the UI degrades to a labelled state |
| Persian search | Folds Arabic yeh/kaf, ZWNJ and harakat; does **not** transliterate Latin input ("kitab" finds nothing) |
| No domain unit tests | Scheduling and session rules are exercised through the UI walkthrough, not a unit suite |
| Storage is per origin | Opening the prototype on a different host or port starts from scratch |

## 4. Verification gaps

Closed since the first handoff: automated axe audit (0 violations across 15 surfaces × 2 widths) and a
200% text-size pass (0px overflow at 1440/1024/768/390). Still open:

- No screen-reader session was run (VoiceOver, NVDA, TalkBack).
- No browser page-zoom variant: the 200% pass doubles the root font, which is not identical to
  Chrome/Firefox page zoom scaling px lengths.
- No text-spacing (WCAG 1.4.12) check.
- No real user testing; the usability document is an expert review.
- No performance measurement on a real device; no Lighthouse score.
- No visual review by a second person. Layout was verified by measurement (overflow, column width,
  target size) and by reading CSS, not by looking at every screen.
- The walkthrough covers one path per flow, not every exercise type or practice mode.

## 5. Explicit non-claims

- No efficacy claim: nothing here shows that Memora improves proficiency, exam results or CEFR level.
- No claim that "mastered" means the learner knows the word in use; it means FSRS scheduled it at
  ≥ 21 days stability after ≥ 3 successful reviews.
- No claim that the prototype is production-ready, accessible-certified or performance-optimised.
- No claim that the research in `competitive-research.md` is exhaustive; it is desk research with
  sources, limited to what those sources say.
