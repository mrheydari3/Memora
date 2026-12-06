# Release gate

**Status:** the branch is **GO for merge review** and **NO-GO for immediate
deploy** pending the owner's decision and one real iPhone/Safari/PWA check. The
decision and the exact merge/deploy steps are in
[audit/release-readiness.md](audit/release-readiness.md).

Memora 4.0 is a static web/PWA build: no account, server, secret or cloud
database. Native Android/iOS packaging is out of scope.

## Verified web evidence (2026-12-06)

Clean install on the pushed tree, then:

| Gate | Result |
| --- | --- |
| `npm ci` | exit 0; 643 packages |
| `npx tsc --noEmit` | 0 errors |
| `npm test` | **377/377** |
| `npm run test:surfaces` | **11/11**; 54 surfaces / 22 routes |
| `npm run test:fixtures` | **13/13** |
| `npm run check:design` | clean, **61 files** |
| `npm run test:e2e` | **119/119** Chromium |
| `npm run test:boot` | **18/18** exported build |
| `npm run build:web` | exit 0; 90 files / 15,744 KiB |
| `npm run deploy:prepare` | exit 0; 35 files / 5,248 KiB |
| Firefox/WebKit smoke | **22/22** (11 each) |
| Production flow | **3/3** |

The production flow covers fresh-install Home, lesson, review, mid-session
reload, Results, Statistics, Settings, a cold deep link and an offline cold load.
Axe is clean on 18 routes at 390 and 22 routes at 1440; targets are at least
44×44 CSS px. The 36-bug register is 34 fixed, 1 intentional, 1 not
reproducible, 0 conditional-open.

Full evidence: [audit/final-report.md](audit/final-report.md),
[audit/regression-report.md](audit/regression-report.md) and
[audit/release-readiness.md](audit/release-readiness.md).

## Not verified

- Real iPhone/iPad Safari and standalone PWA installation.
- A real screen reader (VoiceOver/TalkBack/NVDA).
- A throttled or unstable physical network.
- Vercel's hosted build and any public-origin post-deploy smoke.
- Native packages, store submission or a physical Android/iOS device.

These are limitations, not evidence of a failed gate. They are why a merge is
justified before a public deploy.
