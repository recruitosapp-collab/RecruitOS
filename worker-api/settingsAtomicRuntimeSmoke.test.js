import test from 'node:test';
import assert from 'node:assert/strict';
import { runSettingsAtomicSmoke } from './settingsAtomicRuntimeSmoke.js';

test('isolated settings Worker smoke contract passes all ten synthetic cases', async () => {
  const result = await runSettingsAtomicSmoke();
  assert.equal(result.kind, 'RECRUITOS_SETTINGS_ATOMIC_SMOKE');
  assert.equal(result.passed, 10);
  assert.equal(result.failed, 0);
  assert.equal(result.upstreamRequestCount, 0);
  assert.equal(result.noUpstream, true);
  assert.equal(result.tests.length, 10);
});
