/**
 * The contract tests.
 *
 * These are the ones that keep the engine honest as it grows: the vocabulary is
 * closed, every intent is fully specified, an event cannot carry content, and no
 * module under `services/interaction` can reach the app's commands.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  INTERACTION_INTENTS,
  INTERACTION_PRESETS,
  isLocalTarget,
  isOutcomeIntent,
  isSilentIntent,
  type InteractionEvent,
  type InteractionIntent,
} from './contract';

const ROOT = join(process.cwd(), 'services', 'interaction');

function sources(directory: string, out: string[] = []): string[] {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = join(directory, entry.name);
    if (entry.isDirectory()) {
      sources(full, out);
      continue;
    }
    if (!/\.ts$/.test(entry.name) || entry.name.includes('.test.')) continue;
    out.push(full);
  }
  return out;
}

const MODULES = sources(ROOT);

test('the intent vocabulary is closed at 26 members', () => {
  assert.equal(INTERACTION_INTENTS.length, 26);
  assert.equal(new Set(INTERACTION_INTENTS).size, 26, 'an intent is declared twice');
  // Alphabetical would be a different list; this order is the declaration order
  // and is what the docs quote, so a silent reordering is a documentation bug.
  assert.equal(INTERACTION_INTENTS[0], 'action.activate');
  assert.equal(INTERACTION_INTENTS[INTERACTION_INTENTS.length - 1], 'none');
});

test('every intent has a complete preset', () => {
  for (const intent of INTERACTION_INTENTS) {
    const preset = INTERACTION_PRESETS[intent];
    assert.ok(preset, `${intent} has no preset`);
    assert.ok(['none', 'neutral', 'accent', 'success', 'warning', 'error'].includes(preset.colour), intent);
    assert.equal(typeof preset.outcome, 'boolean', intent);
    assert.ok(preset.cooldown >= 0, intent);
    // 1.1.0: a preset names a haptic weight and a colour role. A motion recipe or
    // a motion priority reappearing here would mean the removed icon channel is
    // growing back, so the shape is pinned to these four fields.
    assert.deepEqual(Object.keys(preset).sort(), ['colour', 'cooldown', 'haptic', 'outcome'], intent);
  }
  // The registry has no row for an intent that is not in the vocabulary.
  assert.deepEqual(Object.keys(INTERACTION_PRESETS).sort(), [...INTERACTION_INTENTS].sort());
});

test('only outcome intents declare an outcome, and they are the only ones allowed one', () => {
  const withOutcome = INTERACTION_INTENTS.filter((intent) => INTERACTION_PRESETS[intent].outcome);
  assert.deepEqual(withOutcome, [
    'outcome.correct',
    'outcome.incorrect',
    'outcome.success',
    'outcome.warning',
    'outcome.error',
    'outcome.achievement',
  ]);
  for (const intent of withOutcome) assert.equal(isOutcomeIntent(intent), true);
  assert.equal(isOutcomeIntent('action.activate'), false);
  assert.equal(isOutcomeIntent('review.rate'), false);
});

test('silence is explicit: none and every haptic-null preset are silent', () => {
  assert.equal(isSilentIntent('none'), true);
  assert.equal(isSilentIntent('nav.drag.cancel'), true);
  assert.equal(isSilentIntent('action.activate'), false);
  // Silence must never be inferred from a missing field.
  for (const intent of INTERACTION_INTENTS) {
    const preset = INTERACTION_PRESETS[intent];
    if (preset.haptic === null) assert.equal(isSilentIntent(intent), true, intent);
  }
});

test('local targets accept identifiers and reject content', () => {
  for (const good of ['tab:home', 'rating:3', 'sheet:deck-options', 'row', 'practice.mode:quiz', 'session-footer']) {
    assert.equal(isLocalTarget(good), true, good);
  }
  for (const bad of [
    'bonjour le monde',
    'سلام',
    'the quick brown fox',
    'Tab:Home',
    '#hash',
    '',
    'a'.repeat(2) + ' ',
    'rating:3 answer',
  ]) {
    assert.equal(isLocalTarget(bad), false, bad);
  }
});

test('an event carries coordination data only — no content, no learning evidence', () => {
  const event: InteractionEvent = {
    id: 'i1',
    intent: 'review.rate',
    target: 'rating:3',
    modality: 'touch',
    phase: 'accepted',
    parentId: null,
    at: 12,
    outcome: null,
    permission: 'granted',
  };

  assert.deepEqual(Object.keys(event).sort(), [
    'at',
    'id',
    'intent',
    'modality',
    'outcome',
    'parentId',
    'permission',
    'phase',
    'target',
  ]);

  // Nothing in the serialised event can be mistaken for content or evidence.
  const json = JSON.stringify(event);
  assert.equal(json.includes('word'), false);
  assert.equal(json.includes('deck'), false);
  assert.equal(json.includes('rating"'), false);
  assert.equal(json.includes('ledger'), false);
});

test('the engine cannot reach the app commands: no forbidden import exists', () => {
  const forbidden = [
    "from '../store",
    "from '../../store",
    "from '../../data",
    "from '../data",
    "from '../services/engines",
    "from '../../services/engines",
    "from 'expo-router'",
    "from 'react-native'",
    'from "react-native"',
    "from '../services/storage",
    "from '../../services/storage",
    "from 'fs'",
  ];

  const offenders: string[] = [];
  for (const file of MODULES) {
    const source = readFileSync(file, 'utf8');
    for (const specifier of forbidden) {
      if (source.includes(specifier)) offenders.push(`${file}: ${specifier}`);
    }
  }
  assert.deepEqual(offenders, [], `the interaction core imported an app command: ${offenders.join(', ')}`);
});

test('the engine holds no module-level mutable cache that could grow', () => {
  // The dedupe cache lives inside `createDedupe`, and the diagnostics ring is
  // created by its factory; neither may be a bare module-level Map/Set/array.
  for (const file of MODULES) {
    const source = readFileSync(file, 'utf8');
    const topLevel = source
      .split('\n')
      .filter((line) => /^(const|let|var) /.test(line) && /new (Map|Set)\(|^const \w+: \w+\[\] = \[\]/.test(line));
    assert.deepEqual(topLevel, [], `${file} declares a module-level collection: ${topLevel.join(' | ')}`);
  }
});

test('the module set is the one the architecture documents', () => {
  // A new file in the core is an architectural change; this list is the review.
  const names = MODULES.map((file) => file.slice(ROOT.length + 1)).sort();
  assert.deepEqual(names, [
    'capabilities.ts',
    'channels/colour.ts',
    'channels/haptic.ts',
    'contract.ts',
    'coordinator.ts',
    'dedupe.ts',
    'diagnostics.ts',
    'index.ts',
    'policy.ts',
  ]);
  for (const file of MODULES) assert.ok(statSync(file).size > 0);
});

test('every intent the inventory names is present', () => {
  // The inventory in docs/ is the source of the vocabulary; this pins the ones
  // that have a real caller so a rename cannot silently orphan a control.
  const required: InteractionIntent[] = [
    'action.activate',
    'nav.goto',
    'nav.back',
    'overlay.open',
    'overlay.close',
    'filter.toggle',
    'setting.toggle',
    'review.rate',
    'review.undo',
    'answer.select',
    'session.start',
    'word.save',
    'word.remove',
    'outcome.correct',
    'outcome.incorrect',
    'outcome.achievement',
    'none',
  ];
  for (const intent of required) assert.ok(INTERACTION_INTENTS.includes(intent), intent);
});
