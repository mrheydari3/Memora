import assert from 'node:assert/strict';
import test from 'node:test';
import {
  cacheNamesFor,
  cacheStatusLabel,
  installModeFor,
  isIosSafari,
  isStandaloneDisplay,
  offlineAvailabilityFor,
} from './offline-core';

test('one cache pair is namespaced by the build version', () => {
  assert.deepEqual(cacheNamesFor('abc123'), {
    shell: 'memora-v4-shell-abc123',
    runtime: 'memora-v4-runtime-abc123',
  });
  assert.notEqual(cacheNamesFor('abc123').shell, cacheNamesFor('abc124').shell);
  assert.equal(cacheNamesFor('bad/version value').shell, 'memora-v4-shell-badversionvalue');
});

test('iOS Safari is distinguished from other iOS browsers and desktop browsers', () => {
  assert.equal(
    isIosSafari(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
    ),
    true
  );
  assert.equal(
    isIosSafari(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0 Mobile/15E148 Safari/604.1'
    ),
    false
  );
  assert.equal(
    isIosSafari(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15'
    ),
    false
  );
  assert.equal(
    isIosSafari(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
      5
    ),
    true
  );
});

test('standalone detection uses the current display mode and iOS navigator flag', () => {
  assert.equal(isStandaloneDisplay({ displayModes: { standalone: true } }), true);
  assert.equal(isStandaloneDisplay({ displayModes: { 'minimal-ui': true } }), true);
  assert.equal(isStandaloneDisplay({ navigatorStandalone: true }), true);
  assert.equal(isStandaloneDisplay({ referrer: 'android-app://com.memora' }), true);
  assert.equal(isStandaloneDisplay({ displayModes: { standalone: false } }), false);
});

test('the install section only offers a prompt when one exists', () => {
  assert.equal(
    installModeFor({ web: true, installed: false, canPrompt: true, iosSafari: true, hintDismissed: false }),
    'ios-hint'
  );
  assert.equal(
    installModeFor({ web: true, installed: false, canPrompt: true, iosSafari: false, hintDismissed: false }),
    'prompt'
  );
  assert.equal(
    installModeFor({ web: true, installed: false, canPrompt: false, iosSafari: false, hintDismissed: false }),
    'browser'
  );
  assert.equal(
    installModeFor({ web: true, installed: false, canPrompt: false, iosSafari: true, hintDismissed: true }),
    'ios-browser'
  );
  assert.equal(
    installModeFor({ web: true, installed: true, canPrompt: true, iosSafari: true, hintDismissed: false }),
    'installed'
  );
  assert.equal(
    installModeFor({ web: false, installed: false, canPrompt: false, iosSafari: false, hintDismissed: false }),
    'native'
  );
});

test('development previews and unsupported browsers never claim an available cache', () => {
  assert.equal(
    offlineAvailabilityFor({ web: true, hasServiceWorker: true, production: false }),
    'preview'
  );
  assert.equal(
    offlineAvailabilityFor({ web: true, hasServiceWorker: true, production: true }),
    'available'
  );
  assert.equal(
    offlineAvailabilityFor({ web: true, hasServiceWorker: false, production: true }),
    'unsupported'
  );
  assert.equal(
    offlineAvailabilityFor({ web: false, hasServiceWorker: false, production: true }),
    'unsupported'
  );
});

test('status labels distinguish pending, failed and cached states', () => {
  assert.equal(cacheStatusLabel('ready'), 'Cached');
  assert.equal(cacheStatusLabel('checking'), 'Checking');
  assert.equal(cacheStatusLabel('failed'), 'Failed');
  assert.equal(cacheStatusLabel('unsupported'), 'Unavailable');
  assert.equal(cacheStatusLabel('disabled'), 'Off');
});
