# Batch 10 — the three real-device defects

Hadi installed the app on his iPhone and compared the home-screen install
(standalone) with Safari on the same phone in the same minute. Three defects were
reported; this note records what was reproduced, what was fixed, and what could
not be exercised off a phone.

## 1. The app bar drew an empty band in standalone

**Not conditional, not hidden by a check.** The only `display-mode` reads in the
app are the install state (`services/install.ts:30-32`); nothing branches on
standalone to render or hide the app bar, and the bar is the same DOM in both
display modes.

**Reproduction.** The export was built (`npm run build:web`), served with
`scripts/serve-dist.mjs`, and opened in two Chromium windows at 390x844: a
normal tab, and `--app=http://127.0.0.1:3107/`, which reports
`matchMedia('(display-mode: standalone)').matches === true`. Both windows render
the mark, the wordmark and the two actions. Chromium does not reproduce the
empty band.

**Cause, as far as it can be established here.** `components/v3/FloatingHeader.tsx`
paints the bar as two absolutely positioned material layers (`BlurView` with
`backdrop-filter` and the ink-wash `View`) followed by the content row. Only the
row's DOM order keeps it above them; nothing gives it a stacking level, and the
bar itself is `overflow: hidden`. WebKit promotes a `backdrop-filter` layer to
its own compositing layer, which is where a following sibling without an
explicit level can be painted underneath — the band draws, its content does not.
That is the only structure in the tree that can hide the row while leaving the
band visible, and it is the one place the fix is safe and invisible.

**Fix.** The content row gets `zIndex: 1` (`components/v3/FloatingHeader.tsx`),
so it is above both material layers in every engine, regardless of how the
blur layer is composited.

## 2. The dock covered the end of the page

The body reserved `spacing.tabClearance` (112px), a constant tuned on a browser
tab where the dock sits 12px off the bottom edge. The dock is
`tabBar.height` (68px) plus a 1px rim high, and `LiquidTabBar` places it
`max(insets.bottom, floatGap)` above the bottom edge. On a phone with a
home-indicator inset the dock starts ~102px up while the body still reserved
112px, leaving roughly 10px — the last row read as if it ended at the dock.

**Fix.** `components/Screen.tsx` now computes the clearance from the dock:

    max(spacing.tabClearance,
        tabBar.height + max(insets.bottom, v3.appBar.floatGap) + spacing.screen)

which is 112px on a browser tab (unchanged) and 122px with a 34px inset. All five
tab routes pass `tabClearance`, so all five end above the dock: measured end of
scroll in the export at 390x844 is 30px above the dock on every one of them, and
the formula leaves 18px with a 34px home-indicator inset.

## 3. The greeting named the wrong level

The greeting read `state.prefs.level` (`app/(tabs)/home.tsx`), the level chosen
in Settings, while the learner was still finishing A1. A stale C1 preference
therefore described an A1 lesson.

**Fix.** The greeting now names the learner's position: the level of the lesson
in the unfinished session, else the level of the lesson started most recently,
else the chosen level — so a learner with no history is still described by their
pick. In the seeded case (C1 chosen, A1 lessons) the greeting reads
`A1 Beginner`.

## The new guard

`tests/boot/phase11-standalone.spec.ts` runs the export and asserts:

- the window reports `display-mode: standalone`;
- the app bar, its brand mark and both actions are visible and inside the bar's
  band;
- at the true end of scroll, every tab's last row is at least 8px above the
  dock (measured 30px in the export at 390x844 with zero insets);
- with C1 stored and A1 lessons, the greeting reads `A1 Beginner`.

Locally the spec opens a real Chromium app window (`--app=<url>`, headful). In
headless CI it delivers the same signal through the media query the app reads
and says so on stdout; it cannot open an app window without a display.

**What it cannot do.** Chromium has no notch, no home indicator and no WebKit
compositor. The spec emulates the standalone signal and a 390x844 viewport with
zero insets; the 34px home-indicator value, the iOS status-bar overlay and the
WebKit blur layer order can only be checked on the phone. The header fix in
particular is a layer-order correction that no desktop engine reproduces.
