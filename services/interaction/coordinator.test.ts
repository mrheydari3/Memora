/**
 * The coordinator's behavioural contract.
 *
 * These are the guarantees the brief calls non-negotiable, each asserted against
 * a real coordinator with recording drivers rather than a mock of the module:
 * one cue per accepted interaction, no cue at all for a silent or disabled
 * control, no duplicate command, no success before a real outcome, and a failed
 * channel that cannot touch the action.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCoordinator, type InteractionEnvironment } from './coordinator';
import { createHapticChannel } from './channels/haptic';
import { createMotionChannel, type MotionPlay } from './channels/motion';
import { createColourChannel } from './channels/colour';
import { createDedupe } from './dedupe';
import { createDiagnostics, DIAGNOSTIC_RING_SIZE } from './diagnostics';
import type { FeedbackPreferences } from './policy';
import type { HapticEvent } from '../haptics-core';

const IOS_WEB: InteractionEnvironment = {
  capability: 'ios-web-switch',
  preferences: {
    hapticsEnabled: true,
    animatedIconsEnabled: true,
    motionPreference: 'system',
    osReducedMotion: false,
  },
};

const ANDROID_WEB: InteractionEnvironment = {
  capability: 'android-web-vibration',
  preferences: IOS_WEB.preferences,
};

function harness(options: {
  environment?: InteractionEnvironment;
  preferences?: Partial<FeedbackPreferences>;
  playThrows?: boolean;
} = {}) {
  const hapticCalls: HapticEvent[] = [];
  const motionCalls: Array<{ target: string; play: MotionPlay }> = [];
  const diagnostics = createDiagnostics();

  const environment: InteractionEnvironment = {
    capability: options.environment?.capability ?? IOS_WEB.capability,
    preferences: { ...(options.environment?.preferences ?? IOS_WEB.preferences), ...(options.preferences ?? {}) },
  };

  const motion = createMotionChannel();
  // Two destinations are registered, so a test can prove one press cannot reach
  // the other target's controller.
  const unregisterHome = motion.register('tab:home', {
    play: (play) => motionCalls.push({ target: 'tab:home', play }),
    settle: () => undefined,
    cancel: () => undefined,
  });
  const unregisterReview = motion.register('tab:review', {
    play: (play) => motionCalls.push({ target: 'tab:review', play }),
    settle: () => undefined,
    cancel: () => undefined,
  });

  let clock = 0;
  const coordinator = createCoordinator({
    environment: () => environment,
    haptic: createHapticChannel({
      play: (event) => {
        if (options.playThrows) throw new Error('hardware refused');
        hapticCalls.push(event);
        return true;
      },
    }),
    motion,
    colour: createColourChannel(),
    diagnostics,
    dedupe: createDedupe({ now: () => clock }),
    now: () => clock,
  });

  return {
    coordinator,
    hapticCalls,
    motionCalls,
    diagnostics,
    advance: (by: number) => {
      clock += by;
    },
    unregister: () => {
      unregisterHome();
      unregisterReview();
    },
  };
}

test('one accepted interaction produces exactly one cue per channel', () => {
  const { coordinator, hapticCalls, motionCalls } = harness({ environment: ANDROID_WEB });

  const result = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });

  assert.equal(result.rejected, null);
  assert.equal(result.duplicate, false);
  assert.equal(hapticCalls.length, 1);
  assert.equal(motionCalls.length, 0, 'the button has no motion controller registered');
  // One canonical event, with the lifecycle already at acceptance.
  assert.equal(result.event.phase, 'accepted');
  assert.equal(result.event.permission, 'granted');
  assert.equal(hapticCalls[0], 'selection');
});

test('a press that is still down gets no tactile cue yet', () => {
  const { coordinator, hapticCalls, motionCalls } = harness({ environment: ANDROID_WEB });

  const pressed = coordinator.deliver({
    intent: 'action.activate',
    target: 'button',
    modality: 'touch',
    phase: 'pressed',
  });

  assert.equal(hapticCalls.length, 0, 'no cue while the finger is down');
  assert.equal(pressed.channels.haptic.reason, 'press-incomplete');
  assert.equal(motionCalls.length, 0);

  const accepted = coordinator.deliver({
    intent: 'action.activate',
    target: 'button',
    modality: 'touch',
    parentId: pressed.event.id,
  });
  assert.equal(hapticCalls.length, 1, 'acceptance is the one cue');
  assert.equal(accepted.event.parentId, pressed.event.id);
});

test('a press that is still down starts no animation; acceptance plays it once', () => {
  const { coordinator, motionCalls } = harness({ environment: ANDROID_WEB });

  const pressed = coordinator.deliver({
    intent: 'nav.goto',
    target: 'tab:home',
    modality: 'touch',
    phase: 'pressed',
  });
  assert.equal(motionCalls.length, 0, 'press-in must not start the destination animation');
  assert.equal(pressed.channels.motion.reason, 'press-incomplete');

  const accepted = coordinator.deliver({
    intent: 'nav.goto',
    target: 'tab:home',
    modality: 'touch',
    parentId: pressed.event.id,
  });
  assert.equal(accepted.duplicate, false);
  assert.equal(accepted.channels.motion.status, 'dispatched');
  assert.equal(motionCalls.length, 1, 'one tap plays one animation, not one per phase');
  assert.equal(motionCalls[0].target, 'tab:home');
});

test('a second delivery inside the cooldown is a duplicate and dispatches nothing', () => {
  const { coordinator, hapticCalls, diagnostics, advance } = harness({ environment: ANDROID_WEB });

  const first = coordinator.deliver({ intent: 'nav.goto', target: 'tab:home', modality: 'touch' });
  advance(10);
  const second = coordinator.deliver({ intent: 'nav.goto', target: 'tab:home', modality: 'touch' });

  assert.equal(first.duplicate, false);
  assert.equal(second.duplicate, true);
  assert.equal(hapticCalls.length, 1, 'the repeat must not buzz');
  assert.equal(second.channels.haptic.reason, 'duplicate');
  assert.equal(diagnostics.snapshot().counters.duplicates, 1);

  advance(100);
  const third = coordinator.deliver({ intent: 'nav.goto', target: 'tab:home', modality: 'touch' });
  assert.equal(third.duplicate, false, 'after the cooldown it is a new interaction');
});

test('an action a person may repeat at once opts out of dedupe', () => {
  const { coordinator, hapticCalls, advance } = harness({ environment: ANDROID_WEB });

  coordinator.deliver({ intent: 'review.undo', target: 'undo', modality: 'touch', dedupe: false });
  advance(5);
  coordinator.deliver({ intent: 'review.undo', target: 'undo', modality: 'touch', dedupe: false });

  assert.equal(hapticCalls.length, 2, 'two deliberate undos are two interactions');
});

test('no success before a real outcome', () => {
  const { coordinator, hapticCalls, motionCalls } = harness({ environment: ANDROID_WEB });

  const refused = coordinator.deliver({
    intent: 'outcome.success',
    target: 'session',
    modality: 'outcome',
    outcome: null,
  });

  assert.equal(refused.rejected, 'no-outcome');
  assert.equal(hapticCalls.length, 0);
  assert.equal(motionCalls.length, 0);
  assert.equal(refused.event.phase, 'rejected');

  const real = coordinator.outcome({ intent: 'outcome.success', target: 'session', outcome: 'success' });
  assert.equal(real.rejected, null);
  assert.equal(hapticCalls.length, 1, 'a real outcome is worth one cue');
});

test('an outcome is never suppressed by the previous outcome of the same kind', () => {
  const { coordinator, hapticCalls } = harness({ environment: ANDROID_WEB });

  coordinator.outcome({ intent: 'outcome.correct', target: 'session', outcome: 'correct' });
  coordinator.outcome({ intent: 'outcome.correct', target: 'session', outcome: 'correct' });

  assert.equal(hapticCalls.length, 2, 'two correct answers are two real events');
});

test('a silent intent produces no cue of any kind', () => {
  const { coordinator, hapticCalls, diagnostics } = harness({ environment: ANDROID_WEB });

  const result = coordinator.deliver({ intent: 'none', target: 'button', modality: 'touch' });

  assert.equal(hapticCalls.length, 0);
  assert.equal(result.channels.haptic.reason, 'intent-silent');
  assert.equal(result.channels.motion.reason, 'intent-silent');
  assert.equal(result.channels.colour.reason, 'intent-silent');
  // The iOS switch overlay is mounted only for an owner of `switch`, so `none`
  // here is what makes "no overlay for a silent control" structural.
  assert.equal(result.channels.haptic.owner, 'none');
  assert.equal(diagnostics.snapshot().records.length, 1);
});

test('a disabled control produces no cue and no colour', () => {
  const { coordinator, hapticCalls } = harness({ environment: ANDROID_WEB });

  const result = coordinator.deliver({
    intent: 'review.rate',
    target: 'rating:3',
    modality: 'touch',
    disabled: true,
  });

  assert.equal(hapticCalls.length, 0);
  assert.equal(result.channels.haptic.reason, 'control-disabled');
  assert.equal(result.channels.colour.reason, 'control-disabled');
});

test('on iOS web the haptic status is system-managed, never dispatched', () => {
  const { coordinator, hapticCalls } = harness({ environment: IOS_WEB });

  const result = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });

  assert.equal(result.channels.haptic.status, 'system-managed');
  assert.equal(result.channels.haptic.owner, 'switch');
  assert.equal(hapticCalls.length, 0, 'the switch ticks; this engine must not also fire');
});

test('an unsupported browser is honest about it and stays silent', () => {
  const { coordinator, hapticCalls } = harness({
    environment: { capability: 'unsupported', preferences: IOS_WEB.preferences },
  });

  const result = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });

  assert.equal(result.channels.haptic.status, 'unsupported');
  assert.equal(result.channels.haptic.reason, 'unsupported-platform');
  assert.equal(hapticCalls.length, 0);
});

test('a throwing driver cannot touch the interaction', () => {
  const { coordinator } = harness({ environment: ANDROID_WEB, playThrows: true });

  const result = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });

  // The event is still canonical, still accepted, and reports the failure.
  assert.equal(result.event.phase, 'accepted');
  assert.equal(result.channels.haptic.status, 'failed');
  assert.equal(result.rejected, null);
});

test('motion reaches only the target that was interacted with', () => {
  const { coordinator, motionCalls } = harness({ environment: ANDROID_WEB });

  coordinator.deliver({ intent: 'nav.goto', target: 'tab:home', modality: 'touch' });

  assert.equal(motionCalls.length, 1);
  assert.equal(motionCalls[0].target, 'tab:home');
  assert.equal(motionCalls[0].play.recipe, 'destination');
});

test('reduced motion withholds the animation but keeps the sense of the control', () => {
  const { coordinator, motionCalls } = harness({
    environment: { capability: 'android-web-vibration', preferences: { ...IOS_WEB.preferences, osReducedMotion: true } },
  });

  const result = coordinator.deliver({ intent: 'nav.goto', target: 'tab:home', modality: 'touch' });

  assert.equal(motionCalls.length, 0);
  assert.equal(result.channels.motion.reason, 'reduced-motion');
  assert.equal(result.channels.colour.status, 'dispatched', 'colour is not motion');
});

test('a target outside the closed namespace is refused before any channel runs', () => {
  const { coordinator, hapticCalls, motionCalls } = harness({ environment: ANDROID_WEB });

  const result = coordinator.deliver({ intent: 'action.activate', target: 'bonjour le monde', modality: 'touch' });

  assert.equal(result.rejected, 'invalid-target');
  assert.equal(hapticCalls.length, 0);
  assert.equal(motionCalls.length, 0);
});

test('the lifecycle closes with a measurable duration', () => {
  const { coordinator, diagnostics, advance } = harness({ environment: ANDROID_WEB });

  const result = coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });
  advance(120);
  coordinator.settle(result.event);

  const record = diagnostics.snapshot().records[0];
  assert.equal(record.phase, 'settled');
  assert.equal(record.durationMs, 120);
});

test('cancelling a press dispatches nothing and records the cancellation', () => {
  const { coordinator, hapticCalls, diagnostics } = harness({ environment: ANDROID_WEB });

  const pressed = coordinator.deliver({
    intent: 'action.activate',
    target: 'button',
    modality: 'touch',
    phase: 'pressed',
  });
  coordinator.cancel(pressed.event);

  assert.equal(hapticCalls.length, 0);
  assert.equal(diagnostics.snapshot().records[0].phase, 'cancelled');
});

test('the diagnostic ring is bounded under a long session', () => {
  const { coordinator, diagnostics } = harness({ environment: ANDROID_WEB });

  for (let index = 0; index < 500; index += 1) {
    coordinator.deliver({ intent: 'action.activate', target: `target:${index}`, modality: 'touch' });
  }

  const snapshot = diagnostics.snapshot();
  assert.equal(snapshot.records.length, DIAGNOSTIC_RING_SIZE);
  assert.equal(snapshot.records[0].target, 'target:499', 'newest first');
});

test('counters accumulate rather than overwrite', () => {
  const { coordinator, diagnostics, advance } = harness({ environment: ANDROID_WEB });

  coordinator.deliver({ intent: 'action.activate', target: 'one', modality: 'touch' });
  advance(100);
  coordinator.deliver({ intent: 'action.activate', target: 'two', modality: 'touch' });

  const counters = diagnostics.snapshot().counters;
  assert.equal(counters.accepted, 2);
  assert.equal(counters.hapticsDispatched, 2);
  assert.equal(counters.coloursApplied, 2);
});

test('a device claim is never promoted by the engine', () => {
  const { coordinator, diagnostics } = harness({ environment: IOS_WEB });
  coordinator.deliver({ intent: 'action.activate', target: 'button', modality: 'touch' });
  assert.equal(diagnostics.snapshot().deviceVerified, false);
});

test('an unregistered target is not an error', () => {
  const { coordinator, unregister, motionCalls } = harness({ environment: ANDROID_WEB });
  unregister();

  const result = coordinator.deliver({ intent: 'nav.goto', target: 'tab:home', modality: 'touch' });

  assert.equal(result.rejected, null);
  assert.equal(motionCalls.length, 0);
  // A static fallback is a valid answer, so this is a suppression, not a failure.
  assert.equal(result.channels.motion.status, 'suppressed');
});
