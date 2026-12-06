import test from 'node:test';
import assert from 'node:assert/strict';

import { parseSettingsValue } from './settingsValue';

test('missing settings are distinct from malformed settings', () => {
  assert.deepEqual(parseSettingsValue(null), { status: 'missing' });
  assert.deepEqual(parseSettingsValue('{not json'), {
    status: 'corrupt',
    raw: '{not json',
  });
  assert.deepEqual(parseSettingsValue('[]'), { status: 'corrupt', raw: '[]' });
});

test('valid settings retain their stored values for the store to merge', () => {
  const raw = JSON.stringify({ ttsEnabled: false, soundEnabled: false });
  const result = parseSettingsValue(raw);
  assert.equal(result.status, 'valid');
  if (result.status !== 'valid') return;
  assert.equal(result.settings.ttsEnabled, false);
  assert.equal(result.settings.soundEnabled, false);
});
