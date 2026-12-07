/**
 * The policy matrix.
 *
 * Every row here is a fact a person can experience: a control that is off, a
 * preference that was turned off, a phone with no haptics path, a reader who
 * asked for less motion. The old design could answer each of these in two places
 * that disagreed; these tests pin the one answer.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalisePreferences, resolveChannels, hasPhysicalCue, isReducedMotion, type FeedbackPreferences } from './policy';
import type { HapticCapability } from './capabilities';
import type { InteractionIntent } from './contract';

const PREFERENCES: FeedbackPreferences = {
  hapticsEnabled: true,
  animatedIconsEnabled: true,
  motionPreference: 'system',
  osReducedMotion: false,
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

test('a plain action is allowed on every channel, with the switch owning the cue on iOS web', () => {
  const decisions = decide('action.activate');
  assert.deepEqual(decisions.haptic, { status: 'allowed', reason: null, owner: 'switch' });
  assert.deepEqual(decisions.motion, { status: 'allowed', reason: null, owner: null });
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

test('silence is hereditary: a silent intent suppresses tactile, motion and colour', () => {
  const decisions = decide('none');
  assert.equal(decisions.haptic.reason, 'intent-silent');
  assert.equal(decisions.motion.reason, 'intent-silent');
  assert.equal(decisions.colour.reason, 'intent-silent');

  // An intent whose preset has no haptic keeps its motion but not its tick.
  const cancel = decide('nav.drag.cancel');
  assert.equal(cancel.haptic.reason, 'intent-silent');
  assert.equal(cancel.motion.reason, 'intent-silent');
});

test('a disabled control feedbacks nothing, whatever the preferences say', () => {
  const decisions = decide('review.rate', {}, 'ios-web-switch', true);
  assert.equal(decisions.haptic.reason, 'control-disabled');
  assert.equal(decisions.motion.reason, 'control-disabled');
  assert.equal(decisions.colour.reason, 'control-disabled');
});

test('the haptic preference governs tactile only', () => {
  const decisions = decide('review.rate', { hapticsEnabled: false });
  assert.equal(decisions.haptic.status, 'suppressed');
  assert.equal(decisions.haptic.reason, 'preference-off');
  // Motion is information about the interaction, not a haptic: it stays.
  assert.equal(decisions.motion.status, 'allowed');
  assert.equal(decisions.colour.status, 'allowed');
});

test('the animated-icons preference governs motion only', () => {
  const decisions = decide('review.rate', { animatedIconsEnabled: false });
  assert.equal(decisions.motion.reason, 'icons-disabled');
  // Turning icons off must not remove the tactile cue or the colour.
  assert.equal(decisions.haptic.status, 'allowed');
  assert.equal(decisions.colour.status, 'allowed');
});

test('OS reduced motion always wins, and the stored preference can ask for it too', () => {
  assert.equal(isReducedMotion({ ...PREFERENCES, osReducedMotion: true }), true);
  assert.equal(isReducedMotion({ ...PREFERENCES, motionPreference: 'reduced' }), true);
  assert.equal(isReducedMotion(PREFERENCES), false);

  const osReduced = decide('action.activate', { osReducedMotion: true });
  assert.equal(osReduced.motion.reason, 'reduced-motion');
  // A reader who asked for less motion still gets the sense of the control.
  assert.equal(osReduced.colour.status, 'allowed');

  const stored = decide('nav.goto', { motionPreference: 'reduced' });
  assert.equal(stored.motion.reason, 'reduced-motion');
  assert.equal(stored.haptic.status, 'allowed');
});

test('the two preferences never disable each other', () => {
  const bothOff = decide('action.activate', { hapticsEnabled: false, animatedIconsEnabled: false });
  assert.equal(bothOff.haptic.reason, 'preference-off');
  assert.equal(bothOff.motion.reason, 'icons-disabled');

  const hapticsOffOnly = decide('action.activate', { hapticsEnabled: false });
  assert.notEqual(hapticsOffOnly.motion.status, 'suppressed');

  const iconsOffOnly = decide('action.activate', { animatedIconsEnabled: false });
  assert.notEqual(iconsOffOnly.haptic.status, 'suppressed');
});

test('legacy stored settings resolve to enabled / follow-system', () => {
  assert.deepEqual(normalisePreferences(undefined, false), {
    hapticsEnabled: true,
    animatedIconsEnabled: true,
    motionPreference: 'system',
    osReducedMotion: false,
  });
  assert.deepEqual(normalisePreferences({}, false), {
    hapticsEnabled: true,
    animatedIconsEnabled: true,
    motionPreference: 'system',
    osReducedMotion: false,
  });
  assert.deepEqual(normalisePreferences({ hapticsEnabled: false, animatedIconsEnabled: false, motionPreference: 'reduced' }, true), {
    hapticsEnabled: false,
    animatedIconsEnabled: false,
    motionPreference: 'reduced',
    osReducedMotion: true,
  });
  // An unknown stored value is not a crash and not a reset.
  assert.equal(normalisePreferences({ motionPreference: 'sideways' as 'system' }, false).motionPreference, 'system');
});

test('outcome colour is information, so no preference may withhold it', () => {
  const decisions = decide('outcome.correct', { hapticsEnabled: false, animatedIconsEnabled: false });
  assert.equal(decisions.colour.status, 'allowed');
  assert.equal(decisions.haptic.reason, 'preference-off');
  assert.equal(decisions.motion.reason, 'icons-disabled');
});

test('physical cue detection excludes navigations that are only a lens move', () => {
  assert.equal(hasPhysicalCue('action.activate'), true);
  assert.equal(hasPhysicalCue('outcome.correct'), false, 'an outcome is not a press cue');
  assert.equal(hasPhysicalCue('nav.drag.cancel'), false);
  assert.equal(hasPhysicalCue('none'), false);
});
