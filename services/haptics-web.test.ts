/**
 * Unit tests for the switch layer's decision matrix.
 *
 * These prove *who is allowed* to mount the native switch overlay. They cannot
 * prove that a switch produces a tick — that is hardware, and the report says so
 * in the same words.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  HAPTIC_SWITCH_ROLLOUT,
  currentWebHapticProbe,
  decideSwitchLayer,
  describeSwitchLayer,
  isIosWeb,
} from './haptics-web';

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Safari/621.1.15';
const IPAD_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/621.1.15 (KHTML, like Gecko) Version/27.2 Safari/621.1.15';
const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

const iphone = { userAgent: IPHONE_UA, platform: 'iPhone', maxTouchPoints: 5 };
const mac = { userAgent: MAC_UA, platform: 'MacIntel', maxTouchPoints: 0 };
const ipad = { userAgent: IPAD_UA, platform: 'MacIntel', maxTouchPoints: 5 };
const android = { userAgent: ANDROID_UA, platform: 'Linux armv8l', maxTouchPoints: 5 };

const base = {
  platform: 'web',
  probe: iphone,
  hapticsEnabled: true,
  inLab: true,
} as const;

test('iPhone and iPad are iOS web; a Mac and an Android phone are not', () => {
  assert.equal(isIosWeb(iphone), true);
  assert.equal(isIosWeb(ipad), true, 'iPadOS reports a desktop UA but keeps touch points');
  assert.equal(isIosWeb(mac), false);
  assert.equal(isIosWeb(android), false);
  assert.equal(isIosWeb({}), false, 'no navigator at all is not iOS');
});

test('the shipped rollout reaches every iOS web press, lab or not', () => {
  // Flipped from 'lab' after the owner confirmed the ticks on his iPhone in
  // Safari and from the installed icon, so the shipped value now serves real
  // buttons. The lab-only state is still pinned below, because narrowing the
  // rollout back to it must remain a one-word edit.
  assert.equal(HAPTIC_SWITCH_ROLLOUT, 'all');
  assert.deepEqual(decideSwitchLayer({ ...base, inLab: true }), {
    active: true,
    reason: 'active',
  });
  assert.deepEqual(decideSwitchLayer({ ...base, inLab: false }), {
    active: true,
    reason: 'active',
  });
  assert.deepEqual(decideSwitchLayer({ ...base, inLab: false, rollout: 'lab' }), {
    active: false,
    reason: 'awaiting-validation',
  });
});

test('flipping the rollout to all reaches every iOS web press', () => {
  const decision = decideSwitchLayer({ ...base, inLab: false, rollout: 'all' });
  assert.deepEqual(decision, { active: true, reason: 'active' });
});

test('the native shell never mounts a web switch', () => {
  for (const platform of ['ios', 'android']) {
    assert.deepEqual(decideSwitchLayer({ ...base, platform }), {
      active: false,
      reason: 'native-platform',
    });
  }
});

test('every other browser stays on the existing driver', () => {
  for (const probe of [mac, android]) {
    assert.deepEqual(decideSwitchLayer({ ...base, probe, rollout: 'all' }), {
      active: false,
      reason: 'not-ios-web',
    });
  }
});

test('the preference wins over the rollout', () => {
  for (const rollout of ['lab', 'all'] as const) {
    assert.deepEqual(
      decideSwitchLayer({ ...base, hapticsEnabled: false, rollout }),
      { active: false, reason: 'preference-off' },
      `rollout ${rollout} must not override a disabled preference`
    );
  }
});

test('the preference wins over the platform, so disabled is disabled everywhere', () => {
  assert.equal(
    decideSwitchLayer({ ...base, platform: 'ios', hapticsEnabled: false }).reason,
    'native-platform'
  );
  assert.equal(decideSwitchLayer({ ...base, hapticsEnabled: false }).active, false);
});

test('every reason has a sentence a person can read', () => {
  const reasons = [
    'active',
    'native-platform',
    'not-ios-web',
    'preference-off',
    'awaiting-validation',
  ] as const;
  for (const reason of reasons) {
    const text = describeSwitchLayer(reason);
    assert.ok(text.length > 20, `${reason} needs a real sentence`);
  }
  assert.equal(new Set(reasons.map(describeSwitchLayer)).size, reasons.length);
});

test('the live probe reads the platform it runs on, and never throws', () => {
  // Node may expose a `navigator` of its own; what matters is that the probe
  // reads whatever is there, and that a non-iOS platform is never mistaken for
  // one. On a browser this returns the real user agent.
  const probe = currentWebHapticProbe();
  assert.equal(typeof probe, 'object');
  assert.equal(isIosWeb(probe), false, 'this host is not an iPhone');
  assert.equal(
    decideSwitchLayer({ platform: 'web', probe, hapticsEnabled: true, inLab: true }).reason,
    'not-ios-web'
  );
});
