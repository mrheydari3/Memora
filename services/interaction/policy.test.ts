/**
 * The policy matrix.
 *
 * Every row here is a fact a person can experience: a control that is off, a
 * preference that was turned off, a phone with no haptics path. The old design
 * could answer each of these in two places that disagreed; these tests pin the
 * one answer.
 *
 * Interaction Engine 1.1.0: the motion channel is gone, so the matrix has two
 * columns. The animated-icon preference and both reduced-motion branches went
 * with it — a screen or tab that must hold still is a rendering decision now
 * (`motion/index.ts`), not an engine one, and the tests for it live beside the
 * motion helpers rather than here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalisePreferences, resolveChannels, hasPhysicalCue, type FeedbackPreferences } from './policy';
import type { HapticCapability } from './capabilities';
import type { InteractionIntent } from './contract';

const PREFERENCES: FeedbackPreferences = {
  hapticsEnabled: true,
};

function decide(
  intent: InteractionIntent,
  overrides: Partial<FeedbackPreferences> = {},
  capability: HapticCapability = 'ios-web-switch',
  disabled = false
) {
  return resolveChannels({
    intent,
    phase: 'accepted',
    disabled,
    capability,
    preferences: { ...PREFERENCES, ...overrides },
  });
}

test('an interaction is decided on exactly two channels', () => {
  const decisions = decide('action.activate');
  // The removal is structural, not a flag: no decision exists for a motion
  // channel any more, so a caller cannot ask for one or read one.
  assert.deepEqual(Object.keys(decisions).sort(), ['colour', 'haptic']);
});

test('a plain action is allowed on every channel, with the switch owning the cue on iOS web', () => {
  const decisions = decide('action.activate');
  assert.deepEqual(decisions.haptic, { status: 'allowed', reason: null, owner: 'switch' });
  assert.deepEqual(decisions.colour, { status: 'allowed', reason: null, owner: null });
});

test('the owner follows the capability, never the caller', () => {
  assert.equal(decide('action.activate', {}, 'native-ios').haptic.owner, 'engine');
  assert.equal(decide('action.activate', {}, 'native-android').haptic.owner, 'engine');
  assert.equal(decide('action.activate', {}, 'android-web-vibration').haptic.owner, 'engine');
  assert.equal(decide('action.activate', {}, 'ios-web-switch').haptic.owner, 'switch');
});

test('an unsupported browser reports unsupported, not a broken preference', () => {
  const decisions = decide('action.activate', {}, 'unsupported');
  assert.equal(decisions.haptic.status, 'unsupported');
  assert.equal(decisions.haptic.reason, 'unsupported-platform');
  assert.equal(decisions.haptic.owner, 'none');
});

test('silence is hereditary: a silent intent suppresses tactile and colour feedback', () => {
  const decisions = decide('none');
  assert.equal(decisions.haptic.reason, 'intent-silent');
  assert.equal(decisions.colour.reason, 'intent-silent');

  // An intent whose preset has no haptic keeps its colour but not its tick.
  const cancel = decide('nav.drag.cancel');
  assert.equal(cancel.haptic.reason, 'intent-silent');
  assert.equal(cancel.colour.reason, 'intent-silent');
});

test('a disabled control feedbacks nothing, whatever the preferences say', () => {
  const decisions = decide('review.rate', {}, 'ios-web-switch', true);
  assert.equal(decisions.haptic.reason, 'control-disabled');
  assert.equal(decisions.colour.reason, 'control-disabled');
});

test('the haptic preference governs tactile only', () => {
  const decisions = decide('review.rate', { hapticsEnabled: false });
  assert.equal(decisions.haptic.status, 'suppressed');
  assert.equal(decisions.haptic.reason, 'preference-off');
  // Colour is information about the interaction, not a haptic: it stays.
  assert.equal(decisions.colour.status, 'allowed');
});

test('legacy stored settings resolve to enabled', () => {
  assert.deepEqual(normalisePreferences(undefined), { hapticsEnabled: true });
  assert.deepEqual(normalisePreferences({}), { hapticsEnabled: true });
  assert.deepEqual(normalisePreferences({ hapticsEnabled: false }), { hapticsEnabled: false });
  // An unknown stored value is not a crash and not a reset.
  assert.deepEqual(
    normalisePreferences({ hapticsEnabled: 'sideways' } as unknown as { hapticsEnabled?: boolean }),
    { hapticsEnabled: true }
  );
});

test('outcome colour is information, so no preference may withhold it', () => {
  const decisions = decide('outcome.correct', { hapticsEnabled: false });
  assert.equal(decisions.colour.status, 'allowed');
  assert.equal(decisions.haptic.reason, 'preference-off');
});

test('physical cue detection excludes navigations that are only a lens move', () => {
  assert.equal(hasPhysicalCue('action.activate'), true);
  assert.equal(hasPhysicalCue('outcome.correct'), false, 'an outcome is not a press cue');
  assert.equal(hasPhysicalCue('nav.drag.cancel'), false);
  assert.equal(hasPhysicalCue('none'), false);
});
