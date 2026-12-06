# Release gate

**Status:** merged into `main` as **`d8ec884`** and deployed to production; the
public origin passed an eight-point smoke check on 2026-12-06. Two later
commits, `3913333` (drawn tab icons) and `65d2934` (narrower phone dock), are
also live. A real iPhone/Safari standalone-PWA check and a real screen-reader
pass remain open. The decision record and rollback are in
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
| `npm run check:design` | clean, **62 files** |
| `npm run test:e2e` | **121/121** Chromium |
| `npm run test:boot` | **18/18** exported build |
| `npm run build:web` | exit 0; 90 files / 15,800 KiB |
| `npm run deploy:prepare` | exit 0; 35 files / 5,304 KiB |
| Firefox/WebKit smoke | **22/22** (11 each) |
| Production flow | **3/3** |
| Live post-deploy smoke | **8/8** on `memora-hazel-nine.vercel.app` |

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
- Native packages, store submission or a physical Android/iOS device.

The hosted Vercel build and the public-origin smoke are now verified, so they
are no longer limitations. What remains above is device- and assistive-tech
coverage, not evidence of a failed gate.
