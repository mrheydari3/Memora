/**
 * The header's frosted band — the source-level half of the contract.
 *
 * The browser spec (`tests/boot/phase11-header-glass.spec.ts`) measures the
 * exported app: the layer exists, matches the dock's filter, sits between the
 * body and the bar, and moves nothing. This checks the code that produces it,
 * including the one thing a browser cannot prove here — that the app bar itself
 * still contains no filter, because that construct is what failed on iOS WebKit.
 *
 * Both chrome surfaces are one recipe: `glass.blurHeader` refraction and the
 * `glass.appBar` wash. A second recipe anywhere fails this file.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

/** Code only: the doc comments discuss the removed construct on purpose. */
function code(path: string): string {
  return source(path)
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');
}

const GLASS = 'components/v3/HeaderGlass.tsx';
const HEADER = 'components/v3/FloatingHeader.tsx';
const SCREEN = 'components/Screen.tsx';
const DOCK = 'components/LiquidTabBar.tsx';

test('the frosted band is drawn by one component, in the dock material', () => {
  const glass = code(GLASS);

  // The same refraction the tab bar asks for, from the same token.
  assert.ok(glass.includes('BlurView'), 'the band must be a real backdrop filter');
  assert.ok(glass.includes('intensity={glass.blurHeader}'), 'the dock intensity token is used');
  assert.ok(glass.includes('tint="dark"'), 'the dock tint is used');
  assert.ok(glass.includes('StyleSheet.absoluteFill'), 'the filter fills the layer');

  // Same shape as the bar it sits under, and nothing that would move it.
  assert.ok(glass.includes('v3.appBar.radius'), "the bar's bottom curve is reused");
  assert.ok(/height/.test(glass), 'the layer is sized from the bar');
  assert.ok(/position: 'absolute'/.test(glass), 'the layer is out of flow');
  assert.ok(/overflow: 'hidden'/.test(glass), 'the filter is clipped to the curve');

  // Decoration: no target, no name.
  assert.ok(glass.includes('pointerEvents="none"'), 'the band can swallow a pointer');
  assert.ok(glass.includes('aria-hidden'), 'the band joins the accessible tree');
});

test('the band adds no motion, so Reduce motion has nothing to switch off', () => {
  const glass = code(GLASS);
  for (const forbidden of [
    /Animated/,
    /useEffect/,
    /useRef/,
    /useState/,
    /setTimeout/,
    /requestAnimationFrame/,
    /from '\.\.\/\.\.\/motion/,
    /useReducedMotion/,
    /interpolate/,
  ]) {
    assert.equal(forbidden.test(glass), false, `the frosted band contains ${forbidden}`);
  }
});

test('the band takes its colours from tokens, never from a literal', () => {
  const glass = code(GLASS);
  assert.equal(/#[0-9a-fA-F]{3,8}\b/.test(glass), false, 'the band hard-codes a hex');
  assert.equal(/rgba?\(/.test(glass), false, 'the band hard-codes a colour');
  assert.ok(glass.includes('glass.'), 'the band reads the glass tokens');
});

test('the bar is the dock surface: the wash, the hairline, no filter of its own', () => {
  const header = code(HEADER);

  // The construct that failed on WebKit stays out of the bar.
  assert.equal(/BlurView/.test(header), false, 'a filter came back inside the app bar');
  assert.equal(/backdrop/.test(header), false, 'the bar filters its own backdrop');
  assert.equal(/absoluteFill/.test(header), false, 'a full-bleed layer came back inside the bar');
  assert.equal(/backgroundImage|linear-gradient/.test(header), false, 'the bar grew a gradient again');

  // The dock's wash and the dock's rim, from the same tokens.
  assert.ok(header.includes('glass.appBar'), 'the bar is painted with the dock wash');
  assert.ok(header.includes('rims.soft'), 'the bar keeps the dock hairline token');

  // One edge, one pixel — the same pixel the band grows by, so the two end
  // together. Both surfaces read the constant, so neither can drift to 0 or 2.
  assert.ok(header.includes('borderBottomWidth: HEADER_RIM'), 'the bar lost its one-pixel edge');
  assert.ok(header.includes("from './HeaderGlass'"), 'the bar and the band no longer share the rim');
  assert.equal(
    /export const HEADER_RIM = 1;/.test(code(GLASS)),
    true,
    'the shared rim is not one pixel'
  );

  // The content row is still the bar's only child, in flow.
  assert.ok(header.includes('{children}'), 'the bar still paints its children');
});

test('both chrome surfaces read the same two tokens', () => {
  const dock = code(DOCK);
  const glass = code(GLASS);
  const header = code(HEADER);

  assert.ok(dock.includes('intensity={glass.blurHeader}'), 'the dock lost its intensity token');
  assert.ok(dock.includes('glass.appBar'), 'the dock lost its wash token');
  for (const [name, file] of [
    ['dock', dock],
    ['header glass', glass],
    ['bar', header],
  ] as const) {
    assert.ok(
      file.includes('glass.blurHeader') || file.includes('glass.appBar'),
      `${name} does not read the shared glass tokens`
    );
  }
});

test("the shell lays the band between the body and the bar, at the bar's level minus one", () => {
  const screen = code(SCREEN);

  assert.ok(/import \{ HeaderGlass \}/.test(screen), 'the shell does not draw the band');
  assert.ok(/<HeaderGlass height=\{headerHeight\} \/>/.test(screen), 'the band is not sized by the bar');
  // Rendered after the body (so the filter samples settled content) and only
  // when there is a bar.
  assert.ok(
    screen.indexOf('<HeaderGlass') > screen.indexOf('testID="screen-scroll"'),
    'the band is rendered before the body it should frost'
  );

  // The header wrapper keeps an explicit level above the band, which is the
  // ordering that keeps the mark and the actions painted.
  assert.ok(/zIndex: 20/.test(screen), 'the header lost its stacking level');
  assert.ok(/zIndex: 19/.test(code(GLASS)), 'the band has no level of its own');

  // The body's padding is untouched by this change.
  assert.ok(
    /paddingTop: headerHeight \+ spacing\.screen/.test(screen),
    'the body padding changed with the band'
  );
});
