/**
 * The restored motion contract.
 *
 * The animated icons were removed, and the motion that was left was lightened
 * with them: the page entrance became a mount-only fade at `motion.fast`, the
 * list stagger became four 24 ms steps, and the dock lens stopped springing its
 * width. The icons stay static, but the page transitions and the button press
 * were asked back the way they felt before the Interaction Engine, so this test
 * pins the pre-engine values (`ce21f09`, the head before `782119a`) in the files
 * that own them.
 *
 * Read as source rather than imported: `motion/` imports react-native, which the
 * Node unit runner cannot load. Every number asserted here is one a person feels,
 * so a silent change fails a test instead of passing a review.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

/** The motion token block from the palette of record, as key → written value. */
function motionTokens(): Record<string, string> {
  const palette = source('theme/palette.js');
  const block = palette.slice(palette.indexOf('const motion = {'));
  const body = block.slice(0, block.indexOf('};'));
  const tokens: Record<string, string> = {};
  for (const match of body.matchAll(/^\s{2}([a-zA-Z]+):\s*(.+?),?$/gm)) tokens[match[1]] = match[2];
  return tokens;
}

test('the page entrance is the pre-engine one: replayed on focus, 260 ms, 8 px rise', () => {
  const screen = source('components/Screen.tsx');

  // A tab you come back to must enter again, so the shell watches focus and
  // counts passes rather than keying the reveal to the mount.
  assert.ok(/useIsFocused/.test(screen), 'the shell must know when it takes focus');
  assert.ok(/const \[pass, setPass\] = useState\(0\)/.test(screen));
  assert.ok(/setPass\(\(value\) => value \+ 1\)/.test(screen), 'focus must replay the entrance');
  assert.ok(
    /useReveal\(pass, \{ distance: 8, duration: motion\.base \}\)/.test(screen),
    'the body rises 8px over motion.base again, not a mount-only fade at motion.fast'
  );

  const tokens = motionTokens();
  assert.equal(tokens.base, '260', 'motion.base is the entrance duration');
  assert.equal(tokens.fast, '160', 'motion.fast stays the exit/short step');
});

test('the list stagger is the 40 ms cadence again, capped at eight steps', () => {
  const reveal = source('motion/Reveal.tsx');
  assert.ok(/step = 40,/.test(reveal), 'RevealItem steps 40 ms again');
  assert.ok(/cap = 8,/.test(reveal), 'eight steps, not four');
  assert.ok(/duration = motion\.base,/.test(reveal), 'each item enters over motion.base');

  const index = source('motion/index.ts');
  assert.ok(
    /export function staggerDelay\(index: number, step = 40, cap = 8\)/.test(index),
    'the shared stagger helper must agree with the component'
  );
  assert.ok(
    /return Math\.min\(Math\.max\(0, index\), cap\) \* step;/.test(index),
    'the arithmetic is unchanged: capped index times step'
  );
});

test('the dock lens is the pre-engine pair of springs, width included', () => {
  const index = source('motion/index.ts');
  assert.ok(/const LENS_SPRING = \{ speed: 28, bounciness: 0 \} as const;/.test(index));
  assert.ok(/export function springLiquidLayoutTo/.test(index), 'the width spring is back');
  assert.ok(/\.\.\.motion\.liquidSpring/.test(index), 'and it reads the lens spring token');

  const tokens = motionTokens();
  assert.equal(tokens.liquidSpring, '{ speed: 20, bounciness: 9 }', 'the measured lens spring');

  const dock = source('components/LiquidTabBar.tsx');
  assert.ok(/springLiquidTo\(lensX, targetX\);/.test(dock), 'the lens still travels sideways');
  assert.ok(/springLiquidLayoutTo\(lensW, targetWidth\);/.test(dock), 'and settles its width');
  assert.ok(
    /if \(!lensReady \|\| prefersReducedMotion\(\)\) \{/.test(dock),
    'Reduce motion still parks the lens with no animation at all'
  );
});

test('button press feedback is the pre-engine spring, started on the press frame', () => {
  const tokens = motionTokens();
  assert.equal(tokens.spring, '{ speed: 45, bounciness: 0 }', 'the shared press spring');
  assert.ok(
    /usePressFeedback\(\{ scale: 0\.975 \}\)/.test(source('components/Button.tsx')),
    'the action button keeps its 0.975 press'
  );
  assert.ok(
    /usePressFeedback\(\{ scale: 0\.92 \}\)/.test(source('components/IconButton.tsx')),
    'the icon button keeps its 0.92 press'
  );

  // The visual response must not queue behind the engine's bookkeeping: the
  // press-in handler runs the control's own feedback before it dispatches.
  const pressable = source('components/haptics/HapticPressable.tsx');
  const visual = pressable.indexOf('onPressIn?.(event)');
  const engine = pressable.indexOf('deliverInteraction({', visual);
  assert.ok(visual > 0, 'the press-in handler still calls the control');
  assert.ok(engine > visual, 'the animation starts before the engine is consulted');
});

test('the held press waits 500 ms and stands down for a scroll or a moving finger', () => {
  const hook = source('components/haptics/useLongPress.ts');

  assert.ok(/export const LONG_PRESS_DELAY = 500;/.test(hook), 'the brief\'s threshold');
  assert.ok(/export const LONG_PRESS_MOVE_TOLERANCE = 8;/.test(hook), 'scrolling is not holding');
  assert.ok(/addEventListener\('scroll'/.test(hook), 'a scrolling page cancels the hold');
  assert.ok(/addEventListener\('pointermove'/.test(hook), 'a moving finger cancels the hold');
  // The listeners exist only while one hold is in progress, so a resting list
  // costs nothing.
  assert.ok(/if \(!holding\.current\) return;/.test(hook), 'a stale timer cannot fire');
  assert.ok(/detach\.current\?\.\(\);/.test(hook), 'the listeners are removed again');
});

test('a long press never also runs the ordinary press', () => {
  const hook = source('components/haptics/useLongPress.ts');
  const pressable = source('components/haptics/HapticPressable.tsx');

  // Fired holds and gesture-abandoned holds both swallow the release.
  assert.ok(/suppressed\.current = true;/.test(hook));
  assert.ok(
    /const claimed = suppressed\.current;/.test(hook),
    'consume() reports and clears the claim once'
  );

  const guard = pressable.indexOf('if (pressGuard?.()) return;');
  const dispatch = pressable.indexOf('deliverInteraction({', guard);
  const action = pressable.indexOf('onPress?.(event);', guard);
  assert.ok(guard > 0, 'the press handler asks the control\'s own hold first');
  assert.ok(dispatch > guard, 'no cue is delivered for a swallowed press');
  assert.ok(action > guard, 'the control does not act twice');

  // The gesture lives with the row, because the settle is painted on the row's
  // own animated node; the boundary is what refuses the second action.
  const row = source('components/v4/index.tsx');
  assert.ok(
    /pressGuard=\{onLongPress \? longPress\.consume : undefined\}/.test(row),
    'the row hands its own claim to the boundary'
  );
  assert.ok(
    /const longPress = useLongPress\(\{/.test(row),
    'the row owns the gesture and its animated settle'
  );
});

test('reduce motion silences the hold cue and keeps the held action', () => {
  const hook = source('components/haptics/useLongPress.ts');
  const gate = hook.indexOf('if (!prefersReducedMotion()) {');
  const timer = hook.indexOf('timer.current = setTimeout(');
  assert.ok(gate > 0, 'the settle is gated on the preference');
  assert.ok(timer > gate, 'the action is scheduled outside that gate, so the gesture stays');
  assert.ok(
    /springTo\(hold, 0\);/.test(hook),
    'the cue returns through the shared spring, which is silent when reduced'
  );
});

test('the Reduce motion switch still silences the restored motion', () => {
  const index = source('motion/index.ts');

  assert.ok(/export function setReducedMotionPreference/.test(index), 'the app switch is wired');
  assert.ok(/if \(storedReduced\) return true;/.test(index), 'the app setting is read before the OS query');
  assert.ok(
    /setReducedMotionPreference\(motionPreference === 'reduced'\)/.test(source('app/_layout.tsx')),
    'the root layout keeps the stored preference in the motion layer'
  );

  // Every helper honours it: the restored entrance, the lens springs and the
  // press spring are all short-circuited to their end state.
  const gates = index.match(/options\.reduced \?\? prefersReducedMotion\(\)/g) ?? [];
  assert.ok(gates.length >= 5, `expected every helper to gate on the preference, found ${gates.length}`);
  assert.ok(/if \(!enabled \|\| prefersReducedMotion\(\) \|\|/.test(index), 'reveals hold still too');
});
