/**
 * The 5.0 token layer — `theme/scale.ts`.
 *
 * Phase 1 is a rename, so the test is narrow on purpose:
 *   - the six named type steps exist, and their web value is a `rem` pair;
 *   - the spacing, motion and colour-role names exist;
 *   - no colour value is written in the scale — every role points at a palette
 *     entry, and the palette stays the only file with a raw colour.
 *
 * The growth check (200 % text) runs in `tests/e2e/type-scale.spec.ts`, where a
 * browser can measure the computed size.
 *
 * Run: npm test
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import paletteModule from '../../theme/palette.js';
import { motion, roles, space, typeScale, typePx, typeStyle } from '../../theme/scale';

const palette = paletteModule as unknown as { colors: Record<string, string> };

const SIX_STEPS = ['display', 'displayS', 'metric', 'title', 'body', 'caption'] as const;
const RAW_COLOUR = /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d/;

test('every type step is a rem pair', () => {
  assert.deepEqual(Object.keys(typeScale).sort(), [...SIX_STEPS].sort());
  for (const name of SIX_STEPS) {
    const step = typeScale[name];
    assert.match(step.rem, /^\d+(?:\.\d+)?rem$/, `${name}.rem`);
    assert.match(step.lineRem, /^\d+(?:\.\d+)?rem$/, `${name}.lineRem`);
    // The px reference is the same size, so the token cannot drift from design.
    assert.equal(step.px, Number.parseFloat(step.rem) * 16, `${name}.px`);
    assert.equal(step.linePx, Number.parseFloat(step.lineRem) * 16, `${name}.linePx`);
  }
});

test('typeStyle follows the platform and typePx stays fixed', () => {
  // This test process has no `document`, so typeStyle takes the native branch;
  // the web value is the same step's rem pair, which is asserted above.
  assert.equal(typeStyle('body').fontSize, 15);
  assert.equal(typeScale.body.rem, '0.9375rem');
  assert.equal(typeScale.body.lineRem, '1.375rem');
  assert.equal(typePx('body').fontSize, 15);
  assert.equal(typePx('body').lineHeight, 22);
});

test('the spacing scale holds the 5.0 steps', () => {
  for (const step of ['2xs', 'xs', 'sm', 'md', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl']) {
    assert.ok(typeof (space as Record<string, number>)[step] === 'number', `space.${step}`);
  }
  // The mapping to today's names: sm=tight, md=gutter, lg=screen, 2xl=section.
  assert.equal(space.sm, 12);
  assert.equal(space.md, 16);
  assert.equal(space.lg, 20);
  assert.equal(space['2xl'], 28);
});

test('motion keeps the durations the app already uses, and names the eases', () => {
  assert.equal(motion.duration.instant, 0);
  assert.equal(motion.duration.fast, 160);
  assert.equal(motion.duration.base, 260);
  assert.equal(motion.duration.slow, 420);
  assert.equal(motion.duration.exit, 160);
  const eases = motion.ease as unknown as Record<string, string>;
  for (const ease of ['standard', 'enter', 'exit']) {
    assert.match(eases[ease], /^cubic-bezier\(/, `ease.${ease}`);
  }
  assert.equal(motion.spring.press.speed, 45);
  assert.equal(motion.spring.lens.speed, 20);
});

test('every colour role exists and points at a palette value', () => {
  const paletteValues = new Set(Object.values(palette.colors));
  for (const role of Object.keys(roles) as (keyof typeof roles)[]) {
    assert.ok(paletteValues.has(roles[role]), `${role} is not a palette colour: ${roles[role]}`);
  }
});

test('the scale writes no raw colour, and no file outside theme does', () => {
  const scale = readFileSync(join(process.cwd(), 'theme/scale.ts'), 'utf8');
  // Strip block comments before looking, so the doc lines can name a colour idea.
  const code = scale.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(RAW_COLOUR.test(code), false, 'theme/scale.ts holds a colour literal');

  const offenders: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
        const text = readFileSync(full, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        if (RAW_COLOUR.test(text)) offenders.push(full);
      }
    }
  };
  for (const root of ['app', 'components']) walk(join(process.cwd(), root));
  assert.deepEqual(offenders, [], `raw colour outside theme/: ${offenders.join(', ')}`);
});
