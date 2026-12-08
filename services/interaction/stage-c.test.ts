/**
 * Stage C regressions for the interaction coordinator.
 *
 * Each test is the reproduction from the defect registry, kept next to the code
 * it guards: a cooldown armed by a cue nobody saw (STAB-017), a map of open
 * events that only an unused call could clear (STAB-018), and diagnostics that
 * counted one tap twice (STAB-019).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoordinator, type InteractionEnvironment } from './coordinator';
import { createHapticChannel } from './channels/haptic';
import { createColourChannel } from './channels/colour';
import { createDedupe } from './dedupe';
import { createDiagnostics } from './diagnostics';
import type { HapticEvent } from '../haptics-core';

function harness(environment: InteractionEnvironment) {
  const hapticCalls: HapticEvent[] = [];
  const diagnostics = createDiagnostics();
  let clock = 0;
  const coordinator = createCoordinator({
    environment: () => environment,
    haptic: createHapticChannel({
      play: (event) => {
        hapticCalls.push(event);
        return true;
      },
    }),
    colour: createColourChannel(),
    diagnostics,
    dedupe: createDedupe({ now: () => clock }),
    now: () => clock,
  });
  return { coordinator, diagnostics, hapticCalls, advance: (by: number) => { clock += by; } };
}

test('STAB-017 a delivery no channel could cue does not arm the cooldown', () => {
  // Haptics off, and nav.drag.start carries no colour: nothing reaches the
  // learner. The old order recorded the key before policy ran, so the next real
  // press was reported as a duplicate and stayed silent.
  const { coordinator, advance } = harness({
    capability: 'ios-web-switch',
    preferences: { hapticsEnabled: false },
  });

  const first = coordinator.deliver({ intent: 'nav.drag.start', target: 'drag', modality: 'touch' });
  advance(10);
  const second = coordinator.deliver({ intent: 'nav.drag.start', target: 'drag', modality: 'touch' });

  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, false, 'the second press is not a repeat of a cue nobody got');
  assert.notEqual(second.channels.colour.reason, 'duplicate');
});

test('STAB-017 a delivery that does cue still arms the cooldown', () => {
  const { coordinator, advance, hapticCalls } = harness({
    capability: 'ios-web-switch',
    preferences: { hapticsEnabled: true },
  });

  const first = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });
  advance(10);
  const second = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });

  // iOS-web haptics are managed by the system, not played by us, so the cue that
  // arms the cooldown here is the colour — and it did reach the learner.
  assert.notEqual(first.channels.haptic.status, 'suppressed');
  assert.equal(first.channels.colour.status, 'dispatched');
  assert.equal(second.duplicate, true);
  assert.equal(second.channels.haptic.reason, 'duplicate');
});

test('STAB-018 open events stay bounded when nothing settles them', () => {
  const { coordinator } = harness({ capability: 'ios-web-switch', preferences: { hapticsEnabled: true } });

  for (let index = 0; index < 200; index += 1) {
    // `dedupe: false` is what a repeatable action passes; production never calls
    // settle(), so nothing else would remove these entries.
    coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch', dedupe: false });
  }

  assert.ok(coordinator.openSize() <= 64, `open events must be bounded, saw ${coordinator.openSize()}`);
});

test('STAB-019 a still-down press is not an accepted interaction', () => {
  const { coordinator, diagnostics } = harness({
    capability: 'ios-web-switch',
    preferences: { hapticsEnabled: true },
  });

  coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch', phase: 'pressed' });
  assert.equal(diagnostics.snapshot().counters.accepted, 0, 'the press-in is not acceptance');

  coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch', phase: 'accepted' });
  assert.equal(diagnostics.snapshot().counters.accepted, 1, 'one tap is one accepted interaction');
});
