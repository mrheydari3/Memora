/**
 * Capability detection.
 *
 * The matrix matters because two paths used to detect it separately: the haptic
 * service chose a driver by `Platform.OS`, and the switch layer chose a rollout by
 * user agent. A device that was "web" to one and "not iOS web" to the other could
 * end up with a live overlay over a dead engine.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { describeCapability, detectCapability, hasVibration, isIosWeb, ownerFor, type WebProbe } from './capabilities';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const IPAD_AS_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36';
const DESKTOP = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';

test('native platforms are detected before any browser probe', () => {
  assert.equal(detectCapability({ platform: 'ios' }), 'native-ios');
  assert.equal(detectCapability({ platform: 'android' }), 'native-android');
  // A native build that somehow reports a browser probe is still native.
  assert.equal(detectCapability({ platform: 'ios', probe: { userAgent: IPHONE } }), 'native-ios');
});

test('iOS web is a user agent or an iPad reporting a Mac', () => {
  assert.equal(isIosWeb({ userAgent: IPHONE }), true);
  assert.equal(isIosWeb({ userAgent: IPAD_AS_MAC, platform: 'MacIntel', maxTouchPoints: 5 }), true);
  // A real Mac reports no touch points and must not get switch overlays.
  assert.equal(isIosWeb({ userAgent: IPAD_AS_MAC, platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(isIosWeb({ userAgent: DESKTOP, platform: 'MacIntel', maxTouchPoints: 0 }), false);
});

test('android and desktop web take the vibration path when the API exists', () => {
  assert.equal(detectCapability({ platform: 'web', probe: { userAgent: ANDROID, vibrate: () => true } }), 'android-web-vibration');
  assert.equal(detectCapability({ platform: 'web', probe: { userAgent: DESKTOP, vibrate: () => true } }), 'android-web-vibration');
});

test('a browser with no haptics is unsupported, and says so', () => {
  // The Mac that opens the app with no Vibration API is the common case.
  assert.equal(detectCapability({ platform: 'web', probe: { userAgent: DESKTOP } }), 'unsupported');
  // iOS takes the switch path before the vibration check, because Safari has no
  // Vibration API at all and that must not read as "unsupported".
  assert.equal(detectCapability({ platform: 'web', probe: { userAgent: IPHONE } }), 'ios-web-switch');
});

test('the probe only trusts a function, not a present property', () => {
  assert.equal(hasVibration({ vibrate: undefined }), false);
  assert.equal(hasVibration({ vibrate: true }), false);
  assert.equal(hasVibration({ vibrate: () => true }), true);
});

test('owners are unambiguous and there is no fourth path', () => {
  assert.equal(ownerFor('ios-web-switch'), 'switch');
  assert.equal(ownerFor('android-web-vibration'), 'engine');
  assert.equal(ownerFor('native-ios'), 'engine');
  assert.equal(ownerFor('native-android'), 'engine');
  assert.equal(ownerFor('unsupported'), 'none');
});

test('every capability has a sentence that does not overclaim', () => {
  const capabilities = ['ios-web-switch', 'android-web-vibration', 'native-ios', 'native-android', 'unsupported'] as const;
  for (const capability of capabilities) {
    const sentence = describeCapability(capability);
    assert.ok(sentence.length > 20, capability);
    // No sentence may promise a haptic API where the platform has none.
    if (capability === 'ios-web-switch') {
      assert.ok(sentence.includes('switch'));
      assert.equal(/iOS haptic API/i.test(sentence), false);
    }
  }
});

test('a probe of the live navigator is safe where there is none', () => {
  // Node has no navigator, which is the same shape as a native render.
  const probe: WebProbe = {};
  assert.equal(detectCapability({ platform: 'web', probe }), 'unsupported');
});
