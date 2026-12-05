# Approval checklist — Stage One → Stage Two gate

## 1. What is being approved

A Stage One package: repository audit, competitive and learning research, product requirements,
architecture, information architecture, user journeys, wireframes, a running high-fidelity
interactive prototype, a design-system gallery, and verification evidence. No production code was
changed.

## 2. Evidence you can check yourself

```bash
cd prototype/memora-v4
npm install
npm run dev            # http://127.0.0.1:5184
npm run typecheck      # 0 errors
npm run build          # production build
npm run verify:flows   # 32 interaction checks
npm run verify:responsive  # 81 measurements, 9 widths
npm run verify:a11y    # axe-core, 15 surfaces × 2 widths
npm run verify:zoom    # 200% text size, 4 widths
npm run wireframes     # regenerate memora-v4/wireframes/index.html
node scripts/reset.mjs # isolation scan
```

| Claim | Where it is proven |
| --- | --- |
| Prototype runs and every destination is reachable | dev server + walkthrough |
| Practice cannot change scheduling | walkthrough “practice leaves every schedule untouched” |
| Undo restores the review record | walkthrough “undo removes the review and restores the record” |
| A session resumes after reload at the same step | walkthrough checks 25–26 |
| Every practice mode builds a real session | walkthrough check 27 |
| Offline still works | walkthrough checks 20–21 |
| No horizontal overflow 320–1440px | `responsive-verification.md` (81 measurements) |
| No automated accessibility violations | `npm run verify:a11y` — 0 violations, 0 serious/critical |
| Legible and unclipped at 200% text size | `npm run verify:zoom` — PASS at 4 widths |
| Palette preserved exactly, no hand-written colour | `design-system.md`; generated tokens |
| Production untouched | `scripts/reset.mjs`; baseline in `repository-audit.md` |

## 3. Decisions that need Hadi's approval

| # | Decision | Recommendation | Why it matters |
| --- | --- | --- | --- |
| A1 | Five destinations; Settings moves inside Profile | Approve | Changes navigation for existing users; needs a one-time explainer |
| A2 | Sequential 12-word lessons — 12 lessons per level in 3 units of 4 (60 lessons, 15 units across five levels) | Approve | The dataset has no topics; inventing them would be fabrication |
| A3 | FSRS preset stays internal (0.90 retention, 1m/10m, four ratings) | Approve | Matches Anki's default; a user-tuned retention slider creates 400-review days |
| A4 | Practice never writes FSRS state; only mistake events | Approve | The core integrity rule of the product |
| A5 | "Mastered" = Review state, ≥21 days stability, ≥3 reps | Approve | Conservative and testable; must not be read as proficiency |
| A6 | Onboarding says "starting preference, not a placement result" | Approve | Protects against a false CEFR claim |
| A7 | Dictionary searches English and Persian; no Latin transliteration | Approve | Honest scope; transliteration needs a new data source |
| A8 | No service worker, no install prompt in the prototype | Approve | Keeps production caches safe on the same origin |
| A9 | Prototype-only routes `/gallery` and `/reset` ship in Stage One only | Approve | Useful for review; must not reach production |
| A10 | Stage Two begins with engines + tests, not UI | Approve | Lowest-risk order; UI port follows once rules are locked |

## 4. One blocking issue

**Content licensing.** The Persian glosses and example sentences come from the bundled b-amooz
dataset. Redistribution permission is unverified. This does not block building Stage Two, but it
**blocks any public release** of the curriculum. It is listed as Phase 0.1 in `migration-plan.md` and
surfaced in the prototype's About screen.

## 5. Known gaps accepted with this package

- 720 of 6,080 words, in the production shape (12 lessons × 12 words per level, 3 units of 4).
- No IPA, part of speech, topics or Persian example translations (none exist in the data).
- Automated axe audit and a 200% text-size pass now pass; no screen-reader session and no browser
  page-zoom variant were run.
- No user testing; the usability document is an expert review.
- Chromium only; no Safari/Firefox/iOS/Android verification.
- Prototype is Vite/React, not Expo; native layout remains unproven.

Full list: `known-limitations.md`.

## 6. If you want changes

Say which numbered decision (A1–A10) or which screen, and the prototype can be revised before any
production work starts. Revision is cheap now and expensive after Phase 3.

## 7. Sign-off

To start Stage Two, reply with exactly:

```
APPROVE PROTOTYPE — PROCEED TO PRODUCTION
```

Any other reply — including approval with conditions — keeps this at Stage One and Stage Two does not
start. If you approve with conditions, list them and the prototype will be revised first.

## 8. What happens after approval

1. Phase 0 decisions are closed (including the licensing question).
2. Phase 1 ports the six engines behind the existing UI with tests; nothing user-visible changes.
3. Phase 2 changes navigation, with a one-time explainer for existing users.
4. Nothing is merged to `main` and nothing is deployed until you review each phase.
