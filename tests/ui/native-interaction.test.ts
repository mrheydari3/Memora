/**
 * UI shell contracts for the polish pass, read as source.
 *
 * The web's native feel and the held press are both behaviour that a browser
 * would otherwise perform for us (selection, the native menu, a long tap), so
 * they are asserted where they are defined: the injected rules in
 * `components/NativeInteraction.tsx` and the three handlers in
 * `components/haptics/useLongPress.ts`.
 *
 * The browser-level proof lives in `tests/e2e/native-interaction.spec.ts`; this
 * file keeps the shape of the rules from drifting silently.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();

function source(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

test('the shell turns off selection, the callout and the native menu', () => {
  const feel = source('components/NativeInteraction.tsx');

  assert.ok(/user-select: none;/.test(feel), 'the page canvas must not select');
  assert.ok(/-webkit-user-select: none;/.test(feel), 'WebKit needs its own prefix');
  assert.ok(/-webkit-touch-callout: none;/.test(feel), 'no iOS callout on a hold');
  assert.ok(/-webkit-user-drag: none;/.test(feel), 'nothing drags out of the page');
  assert.ok(/addEventListener\('contextmenu'/.test(feel), 'the browser menu is suppressed');
  assert.ok(/addEventListener\('dragstart'/.test(feel), 'a drag is refused');
  assert.ok(/addEventListener\('selectstart'/.test(feel), 'Safari keeps a last word');
});

test('a text field keeps selection, the caret and the paste menu', () => {
  const feel = source('components/NativeInteraction.tsx');

  // The exception list is a selector, so it survives a new field being added.
  assert.ok(
    /\[contenteditable\]:not\(\[contenteditable='false'\]\)/.test(feel),
    'editable nodes are the exception'
  );
  assert.ok(/input,\s*\ntextarea,\s*\nselect,/.test(feel), 'every field type is named');
  assert.ok(/user-select: text;/.test(feel), 'a field selects its own text');
  assert.ok(
    /if \(editableHost\(event\.target\)\) return;/.test(feel),
    'each handler leaves an editable target alone, which is what keeps paste working'
  );
});

test('the shell adds no key handler, so keyboard navigation is untouched', () => {
  const feel = source('components/NativeInteraction.tsx');
  assert.ok(!/keydown|keyup|keypress/.test(feel), 'no keyboard listener belongs here');
  assert.ok(/Platform\.OS !== 'web'/.test(feel), 'native is never patched');
});

test('the mount is one component in the root layout', () => {
  const layout = source('app/_layout.tsx');
  const feel = source('components/NativeInteraction.tsx');
  assert.ok(/import \{ NativeInteraction \} from '\.\.\/components\/NativeInteraction';/.test(layout));
  assert.ok(/<NativeInteraction \/>/.test(layout), 'it must actually be mounted');
  assert.ok(/return null;/.test(feel), 'it draws nothing');
});

test('a row offers the held action only when it has one', () => {
  const row = source('components/v4/index.tsx');
  assert.ok(/onLongPress=\{canHold \? openActions : undefined\}/.test(row), 'no job, no hold');
  assert.ok(
    /intent: 'chooser\.open', target: 'row:actions', modality: 'gesture'/.test(row),
    'the hold states one intent, on the shared layer'
  );
});
