/**
 * Accessibility sweep for the live Memora build.
 *
 *   node scripts/a11y-sweep.mjs [base-url]
 *
 * Opens every route in §2.3 of docs/ui-redesign-5.0.md — 24 route patterns, one
 * addressable URL each — at 390 x 844 and again at 320 x 700, in Chromium, and
 * reports five mechanical problems per page: a control smaller than 44 x 44, text
 * under 4.5:1 against its painted background, an element past the viewport width,
 * Persian text that is not rendered right-to-left, and a focusable control whose
 * style does not change when it takes focus.
 *
 * It only reads: no click, no typing, no form submit, no sign-in. Each page gets a
 * fresh browser context, so nothing carries from one route to the next. The app
 * still creates its own local stores as it boots; the sweep never writes to them.
 * A route that will not open is logged and the run continues.
 *
 * Exit codes: 0 clean, 1 problems found, 2 the browser did not start.
 */

import { chromium } from '@playwright/test';

const BASE = (process.argv[2] ?? 'https://memora-hazel-nine.vercel.app').replace(/\/+$/, '');

/** §2.3's 24 route patterns, one addressable URL each. */
const ROUTES = [
  '/', '/home', '/learn', '/practice', '/profile', '/review',
  '/session', '/results', '/dictionary', '/word/en-a1-0001', '/saved', '/difficult',
  '/level/A1', '/unit/u-a1-1', '/lesson/l-a1-01', '/settings', '/settings/tts',
  '/settings/offline', '/statistics', '/achievements', '/library', '/haptics-lab',
  '/interaction-lab', '/this-page-does-not-exist',
];

const VIEWPORTS = [{ width: 390, height: 844 }, { width: 320, height: 700 }];
const CHECKS = ['tap', 'contrast', 'overflow', 'persian', 'focus'];

/** Runs in the page. Self-contained: Playwright serialises this function. */
export function auditPage() {
  const problems = [];
  const FA = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
  const CONTROLS =
    'a[href],button,input,select,textarea,[role="button"],[role="link"],[role="tab"],' +
    '[role="switch"],[role="checkbox"],[role="option"],[tabindex]:not([tabindex="-1"])';
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const box = (el) => el.getBoundingClientRect();
  const shown = (el) => {
    const r = box(el);
    const css = getComputedStyle(el);
    return (
      r.width > 0 && r.height > 0 && css.display !== 'none' &&
      css.visibility !== 'hidden' && Number(css.opacity) > 0.05
    );
  };
  const name = (el) => {
    const label = clean(el.getAttribute('aria-label') || el.textContent);
    return `${el.tagName.toLowerCase()}${label ? ` "${label.slice(0, 36)}"` : ''}`;
  };
  const controls = Array.from(document.querySelectorAll(CONTROLS)).filter(
    (el) => shown(el) && !el.closest('[aria-hidden="true"],[inert]')
  );

  // 1. Touch targets — 44 x 44, with half a pixel of slack for subpixel layout.
  for (const el of controls) {
    const r = box(el);
    if (r.width < 43.5 || r.height < 43.5) {
      problems.push({ check: 'tap', el: name(el), detail: `${Math.round(r.width)}x${Math.round(r.height)} px` });
    }
  }

  // 2. Contrast — the text colour against the paint behind it.
  const rgb = (value) => {
    const n = (value || '').match(/[\d.]+/g);
    return n && n.length >= 3 ? { r: +n[0], g: +n[1], b: +n[2], a: n[3] === undefined ? 1 : +n[3] } : null;
  };
  const channel = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
  const luma = (c) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b);
  const blend = (top, under) => ({
    r: top.r * top.a + under.r * (1 - top.a),
    g: top.g * top.a + under.g * (1 - top.a),
    b: top.b * top.a + under.b * (1 - top.a),
    a: 1,
  });
  // The nearest positioned child of `node` that is not the branch holding the
  // text, covers the text box and paints a colour. react-native-web draws a
  // selected chip's fill this way: beside the label, not above it.
  const painter = (node, target, branch) => {
    const r = box(target);
    for (const child of node.children) {
      if (child === branch) continue;
      const css = getComputedStyle(child);
      const fade = Number(css.opacity);
      if (css.position === 'static' || css.visibility === 'hidden' || !(fade > 0.02)) continue;
      const c = box(child);
      if (c.width === 0 || c.height === 0) continue;
      if (!(c.left <= r.left + 1 && c.top <= r.top + 1 && c.right >= r.right - 1 && c.bottom >= r.bottom - 1)) continue;
      const paint = rgb(css.backgroundColor);
      if (paint && paint.a > 0) return { ...paint, a: paint.a * fade };
    }
    return null;
  };
  const backdrop = (el) => {
    const layers = [];
    let branch = el;
    for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
      const css = getComputedStyle(node);
      // A gradient or an image cannot be measured without pixels.
      if (css.backgroundImage !== 'none') return null;
      const inner = painter(node, el, branch);
      branch = node;
      if (inner && inner.a > 0) layers.push(inner);
      const own = rgb(css.backgroundColor);
      if (own && own.a > 0) {
        layers.push(own);
        if (own.a >= 1) break;
      }
    }
    if (!layers.length) return { r: 0, g: 0, b: 0, a: 1 };
    let out = layers[layers.length - 1];
    for (let i = layers.length - 2; i >= 0; i -= 1) out = blend(layers[i], out);
    return out;
  };

  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = clean(node.textContent);
    const el = node.parentElement;
    if (!text || !el || el.closest('svg,[aria-hidden="true"]')) continue;

    // 3. Persian direction — every run of Persian letters is checked in place.
    if (FA.test(text) && getComputedStyle(el).direction !== 'rtl') {
      problems.push({ check: 'persian', el: name(el), detail: `direction: ${getComputedStyle(el).direction}` });
    }

    if (seen.has(el) || !shown(el)) continue;
    seen.add(el);
    const ink = rgb(getComputedStyle(el).color);
    const paint = backdrop(el);
    if (!ink || !paint) continue;
    const solid = ink.a < 1 ? blend(ink, paint) : ink;
    const light = Math.max(luma(solid), luma(paint));
    const dark = Math.min(luma(solid), luma(paint));
    const ratio = (light + 0.05) / (dark + 0.05);
    if (ratio < 4.5) problems.push({ check: 'contrast', el: name(el), detail: `${ratio.toFixed(2)}:1` });
  }

  // 4. Horizontal overflow — the document, then what sticks out of it.
  const docWidth = document.documentElement.scrollWidth;
  if (docWidth > window.innerWidth + 1) {
    const far = Array.from(document.querySelectorAll('body *'))
      .filter((el) => shown(el) && box(el).right > window.innerWidth + 1)
      .slice(0, 3)
      .map(name);
    problems.push({ check: 'overflow', el: far.join(' / ') || 'the document', detail: `${docWidth}px in ${window.innerWidth}px` });
  }

  // 5. Focus style — focus the control and look for a painted change, on the
  // control or on its parent, where a wrapper ring usually lands.
  const style = (node) => {
    if (!node) return '-';
    const c = getComputedStyle(node);
    return [c.outlineStyle, c.outlineWidth, c.outlineColor, c.outlineOffset, c.boxShadow,
      c.borderTopColor, c.borderBottomColor, c.backgroundColor, c.color,
      c.textDecorationLine, c.transform, c.filter].join('|');
  };
  for (const el of controls) {
    if (el.disabled || el.tabIndex < 0) continue;
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const before = `${style(el)}#${style(el.parentElement)}`;
    try {
      el.focus({ focusVisible: true });
    } catch {
      el.focus();
    }
    if (before === `${style(el)}#${style(el.parentElement)}`) {
      problems.push({ check: 'focus', el: name(el), detail: 'no style change on focus' });
    }
    el.blur();
  }

  return problems;
}

function printTable(tag, problems) {
  const lines = [`\n${tag}`, `  ${'CHECK'.padEnd(9)} ${'ELEMENT'.padEnd(38)} DETAIL`];
  if (!problems.length) lines.push('  no problems');
  for (const p of problems.slice(0, 20)) {
    const el = p.el.length > 37 ? `${p.el.slice(0, 36)}…` : p.el;
    lines.push(`  ${p.check.padEnd(9)} ${el.padEnd(38)} ${p.detail}`);
  }
  if (problems.length > 20) lines.push(`  … and ${problems.length - 20} more`);
  console.log(lines.join('\n'));
}

const totals = Object.fromEntries(CHECKS.map((check) => [check, 0]));
const failures = [];
let pages = 0;
let browser;
try {
  browser = await chromium.launch();
} catch (error) {
  console.error(`Could not start Chromium: ${error.message.split('\n')[0]}`);
  process.exit(2);
}

for (const viewport of VIEWPORTS) {
  for (const route of ROUTES) {
    const tag = `${route} @ ${viewport.width}x${viewport.height}`;
    const context = await browser.newContext({ viewport, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    const page = await context.newPage();
    try {
      const response = await page.goto(BASE + route, { waitUntil: 'load', timeout: 30000 });
      if (response && response.status() >= 400) throw new Error(`HTTP ${response.status()}`);
      await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
      await page.waitForTimeout(400);
      if ((await page.locator('body').innerText().catch(() => '')).trim().length < 20) {
        throw new Error('the page painted no text');
      }
      const problems = await page.evaluate(auditPage);
      pages += 1;
      for (const problem of problems) totals[problem.check] += 1;
      printTable(tag, problems);
    } catch (error) {
      failures.push({ tag, reason: error.message.split('\n')[0] });
      console.log(`\n${tag}\n  route failed to open: ${failures.at(-1).reason}`);
    } finally {
      await context.close();
    }
  }
}

await browser.close();

const total = Object.values(totals).reduce((sum, n) => sum + n, 0);
const summary = [
  '\nSUMMARY',
  ...CHECKS.map((check) => `  ${check.padEnd(9)} ${String(totals[check]).padStart(4)}`),
  `  ${'total'.padEnd(9)} ${String(total).padStart(4)}`,
  `  pages ${pages} · failed ${failures.length}`,
];
if (failures.length) {
  summary.push('', 'ROUTES THAT DID NOT OPEN');
  for (const failure of failures) summary.push(`  ${failure.tag} — ${failure.reason}`);
}
summary.push('', total ? 'FAIL — problems found.' : 'PASS — no problems found.');
console.log(summary.join('\n'));

process.exitCode = total ? 1 : 0;
