/**
 * Phase 1b — the eight components, as a surface contract.
 *
 * These are source checks, like the rest of `tests/ui`: they hold the rules that
 * must not drift (a 44 px target, the token layer instead of a raw value, the
 * focus ring coming from the page, Persian direction, safe-area use, Escape and
 * Back). The browser behaviour they describe is measured in
 * `tests/e2e/phase1b-skeletons.spec.ts` (the skeleton boxes) and by the existing
 * a11y / phase8 / phase13 sweeps.
 *
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import paletteModule from '../../theme/palette.js';

const palette = paletteModule as unknown as {
  colors: Record<string, string>;
  heights: Record<string, number>;
};
const heights = palette.heights;
const HIT = 44;

const source = (path: string): string =>
  readFileSync(join(process.cwd(), path), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/;

const COMPONENTS = [
  'components/AppBar.tsx',
  'components/ReviewPill.tsx',
  'components/ActionPill.tsx',
  'components/Stat.tsx',
  'components/NoticeLine.tsx',
  'components/Toast.tsx',
  'components/Sheet.tsx',
  'components/GlossRun.tsx',
];

test('the hit target is the token, not a number below it', () => {
  assert.ok(heights.hit >= HIT, `heights.hit is ${heights.hit}`);
});

test('every component paints only from the token layer', () => {
  for (const path of COMPONENTS) {
    const code = source(path);
    assert.equal(RAW_COLOUR.test(code), false, `${path} holds a raw colour`);
    // Type sizes are steps, not numbers.
    assert.equal(/(?:fontSize|lineHeight):\s*\d/.test(code), false, `${path} writes a raw type size`);
    assert.match(code, /from '\.\.\/theme\/tokens'/, `${path} does not read theme/tokens`);
  }
});

test('every component lets the page draw the focus ring', () => {
  const css = readFileSync(join(process.cwd(), 'global.css'), 'utf8');
  const rule = css.slice(css.indexOf(':focus-visible'));
  assert.match(rule, /outline-width:\s*2px/);
  assert.match(rule, /outline-offset:\s*-2px/);
  assert.match(rule, /outline-color:\s*theme\('colors\.primary'\)/);

  // A component that overrides the outline would hide the ring it depends on.
  for (const path of COMPONENTS) {
    const code = source(path);
    assert.equal(/\boutline(?:Width|Color|Offset|Style)?:/.test(code), false, `${path} overrides the ring`);
  }
});

test('AppBar: one title on the title step, 56 bar, two 44 slots', () => {
  const code = source('components/AppBar.tsx');
  assert.match(code, /variant="title"/);
  assert.match(code, /headingLevel=\{1\}/);
  assert.match(code, /minHeight:\s*heights\.appbar/);
  // A minHeight grows at 200 % text; a fixed height would clip the wrapped title.
  assert.equal(/(?:^|\s)height:\s*heights\.appbar/.test(code), false, 'the bar has a fixed height');
  assert.equal((code.match(/minHeight:\s*heights\.hit/g) ?? []).length, 2, 'the two slots');
  assert.match(code, /onBack/);
  assert.match(code, /action\?:/);
});

test('ReviewPill: count and action in one 44 control, hidden at zero, placed on Today only', () => {
  const code = source('components/ReviewPill.tsx');
  assert.match(code, /if \(count <= 0\) return null;/);
  assert.match(code, /minHeight:\s*heights\.hit/);
  assert.match(code, /accessibilityLabel=\{`\$\{label\} \$\{count\}/);
  assert.match(code, /backgroundColor:\s*roles\.accent/);

  // Phase 2 places it on Today and nowhere else: one door, one component.
  const placed: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.tsx?$/.test(entry.name)) {
        if (/from '.*ReviewPill'/.test(readFileSync(join(process.cwd(), full), 'utf8'))) {
          placed.push(full);
        }
      }
    }
  };
  walk('app');
  assert.deepEqual(placed, ['app/(tabs)/home.tsx'], `ReviewPill is placed on: ${placed.join(', ')}`);
});

test('ActionPill: the 52 primary, full width, with a busy state', () => {
  const code = source('components/ActionPill.tsx');
  assert.match(code, /minHeight:\s*heights\.button/);
  assert.equal(heights.button >= HIT, true);
  assert.match(code, /width:\s*'100%'/);
  assert.match(code, /accessibilityState=\{\{ disabled: inactive, busy \}\}/);
  assert.match(code, /ActivityIndicator/);
  assert.match(code, /backgroundColor: disabled \? roles\.control : roles\.accent/);
  assert.match(code, /aria-disabled=\{inactive\}/);
});

test('Stat: metric for large, display-s for small, caption below', () => {
  const code = source('components/Stat.tsx');
  assert.match(code, /typeStyle\('metric'\)/);
  assert.match(code, /typeStyle\('displayS'\)/);
  assert.match(code, /variant="caption"/);
  assert.match(code, /minHeight:\s*space\['6xl'\] \+ space\.xs/);
});

test('NoticeLine: one quiet line, 44 high, risks announce themselves', () => {
  const code = source('components/NoticeLine.tsx');
  assert.match(code, /minHeight:\s*heights\.hit/);
  assert.match(code, /accessible=\{!action\}/);
  assert.match(code, /accessibilityRole=\{risk \? 'alert' : 'text'\}/);
  assert.match(code, /warning: 'warning'/);
  assert.match(code, /danger: 'danger'/);
});

test('Toast: above the dock, safe-area aware, self-dismissing, reduced-motion safe', () => {
  const code = source('components/Toast.tsx');
  assert.match(code, /useSafeAreaInsets/);
  assert.match(code, /bottom: insets\.bottom \+ tabBar\.height \+ space\.sm/);
  assert.match(code, /const HOLD_MS = 4_000;/);
  assert.match(code, /pointerEvents="box-none"/);
  assert.match(code, /numberOfLines=\{2\}/);
  assert.match(code, /minHeight:\s*heights\.fieldTall/);
  // The animation goes through the one motion module and honours the preference.
  assert.equal(/Animated\.timing\(/.test(code), false, 'raw Animated.timing');
  assert.match(code, /reduced,/);
  assert.match(code, /useReducedMotion\(\)/);
});

test('Sheet: two actions at most, safe area and Escape/Back from the one sheet', () => {
  const code = source('components/Sheet.tsx');
  assert.match(code, /actions\.slice\(0, 2\)/);
  assert.match(code, /<BottomSheetModal/);

  // The behaviours the Sheet promises are the ones BottomSheetModal already owns.
  const sheet = source('components/BottomSheetModal.tsx');
  assert.match(sheet, /event\.key === 'Escape'/);
  assert.match(sheet, /onRequestClose=\{Platform\.OS === 'web' \? undefined : onClose\}/);
  assert.match(sheet, /viewport\.bottom \+ \(compact \? 12 : 16\)/);
});

test('GlossRun: Persian is its own isolated RTL run with a 1.6 line box', () => {
  const code = source('components/GlossRun.tsx');
  assert.match(code, /language="fa"/);
  assert.match(code, /dir: 'rtl'/);
  assert.match(code, /unicodeBidi: 'isolate'/);
  assert.match(code, /writingDirection: 'rtl'/);
  assert.match(code, /letterSpacing: 0/);
  assert.match(code, /GLOSS_LINE_RATIO = 1\.6/);
  assert.match(code, /Math\.ceil\(px \* GLOSS_LINE_RATIO\)/);
  assert.match(code, /textAlign: align === 'center' \? 'center' : 'left'/);
});

test('the eight skeleton routes draw a box, not a sentence', () => {
  const ROUTES: Record<string, string> = {
    'app/level/[code].tsx': 'LevelSkeleton',
    'app/unit/[id].tsx': 'UnitSkeleton',
    'app/lesson/[id].tsx': 'LessonSkeleton',
    'app/review.tsx': 'ReviewSkeleton',
    'app/saved.tsx': 'SavedSkeleton',
    'app/achievements.tsx': 'AchievementsSkeleton',
    'app/(tabs)/profile.tsx': 'ProfileSkeleton',
    'app/(tabs)/practice.tsx': 'PracticeSkeleton',
  };
  for (const [path, name] of Object.entries(ROUTES)) {
    const code = source(path);
    assert.match(code, new RegExp(`return <${name} />`), `${path} does not draw ${name}`);
    assert.match(code, /if \(!loaded \|\| skeletonForced\)/, `${path} lost its loading guard`);
    assert.equal(
      /Reading (level|unit|lesson|your review queue|your saved words|your milestones|your profile|your practice history)…/.test(
        code
      ),
      false,
      `${path} still prints its loader sentence`
    );
  }

  const skeletons = source('components/RouteSkeletons.tsx');
  assert.match(skeletons, /SkeletonGroup label="/);
  assert.match(skeletons, /testID="route-hero"/);
  for (const label of [
    'Reading level',
    'Reading unit',
    'Reading lesson',
    'Reading your review queue',
    'Reading your saved words',
    'Reading your milestones',
    'Reading your profile',
    'Reading your practice history',
  ]) {
    assert.ok(skeletons.includes(label), `no skeleton carries the label "${label}"`);
  }
  // The box heights are the measured ones; the preview test guards them.
  assert.match(skeletons, /export const HERO_BOX/);
  const seam = source('hooks/useRouteSkeletonTest.ts');
  assert.match(seam, /process\.env\.NODE_ENV === 'production'\) return false/);
});
