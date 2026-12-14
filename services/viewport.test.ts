/**
 * The viewport rule, tested where it is decided.
 *
 * The geometry these cases describe cannot be produced on this machine: a real
 * installed iOS window is what reports zero insets over an opaque status bar and
 * a viewport short of the screen. What can be pinned down is the decision those
 * numbers must produce, which is the part that was wrong.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { dockClearance, resolveViewportInsets, type ViewportMetrics } from './viewport';

const FULL: ViewportMetrics = {
  layoutHeight: 844,
  screenHeight: 844,
  rootHeight: 844,
  visualHeight: 844,
  visualOffsetTop: 0,
};

/** The installed window Hadi's screenshot measures: 852 screen, 793 page. */
const SHORT: ViewportMetrics = {
  layoutHeight: 793,
  screenHeight: 852,
  rootHeight: 793,
  visualHeight: 793,
  visualOffsetTop: 0,
};

const IPHONE = { top: 59, bottom: 34 };
const NONE = { top: 0, bottom: 0 };

test('a browser tab and a native window keep the platform insets as reported', () => {
  assert.deepEqual(resolveViewportInsets(NONE, FULL, false), { top: 0, bottom: 0, reserved: 0 });
  assert.deepEqual(resolveViewportInsets(IPHONE, FULL, false), {
    top: 59,
    bottom: 34,
    reserved: 0,
  });
});

test('an installed window that reaches the screen edge honours both insets', () => {
  assert.deepEqual(resolveViewportInsets(IPHONE, FULL, true), {
    top: 59,
    bottom: 34,
    reserved: 0,
  });
});

test('zero insets over a short viewport are left at zero, never invented', () => {
  // The bar keeps y=0 because the platform claims no top inset; the status bar
  // is the system's own region (`index.html` asks for an opaque one). The dock
  // keeps the design's float gap, because the 59pt band underneath is not ours.
  assert.deepEqual(resolveViewportInsets(NONE, SHORT, true), {
    top: 0,
    bottom: 0,
    reserved: 59,
  });
});

test('an inset the viewport already excluded is not paid a second time', () => {
  // The window reports the home-indicator inset *and* a page that stops 59pt
  // above the screen: padding for the inset again would float the dock 34pt off
  // a gap the platform has already taken.
  const resolved = resolveViewportInsets(IPHONE, { ...SHORT, layoutHeight: 827 }, true);
  assert.equal(resolved.reserved, 25);
  // 25 < 34: the page still covers part of the safe area, so the inset stands.
  assert.equal(resolved.bottom, 34);

  const fullyExcluded = resolveViewportInsets(IPHONE, SHORT, true);
  assert.equal(fullyExcluded.reserved, 59);
  assert.equal(fullyExcluded.bottom, 0);
});

test('a keyboard-shaped viewport does not silently drop the inset', () => {
  // A keyboard shrinks `visualViewport`, never the layout viewport; the dock is
  // anchored to the layout viewport, so the decision never moves while typing.
  const typing: ViewportMetrics = { ...FULL, visualHeight: 520, visualOffsetTop: 0 };
  assert.deepEqual(resolveViewportInsets(IPHONE, typing, true), {
    top: 59,
    bottom: 34,
    reserved: 0,
  });
});

test('unmeasured windows fall back to the platform insets', () => {
  const unmeasured: ViewportMetrics = {
    layoutHeight: null,
    screenHeight: null,
    rootHeight: null,
    visualHeight: null,
    visualOffsetTop: null,
  };
  assert.deepEqual(resolveViewportInsets(IPHONE, unmeasured, true), {
    top: 59,
    bottom: 34,
    reserved: 0,
  });
});

test('the dock clearance is the drawn bar, the safe area and one gutter step', () => {
  // A browser tab: no home indicator, so the bar and one gutter step.
  assert.equal(dockClearance(70, 0, 20), 90);
  // A phone: the same bar, lifted by the home indicator. The page has to give
  // the indicator's height back or the last row finishes under the bar.
  assert.equal(dockClearance(70, 34, 20), 124);
  assert.equal(
    dockClearance(70, 34, 20) - dockClearance(70, 0, 20),
    34,
    'the two cases differ by exactly the inset'
  );
  // A negative measurement is never a negative box.
  assert.equal(dockClearance(-5, -1, 20), 20);
  // The rule names its parts, in order.
  assert.equal(dockClearance(68.4, 33.6, 20), 122);
});
