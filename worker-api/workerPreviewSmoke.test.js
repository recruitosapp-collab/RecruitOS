import test from 'node:test';
import assert from 'node:assert/strict';
import preview from '../worker-preview-smoke.js';

test('full application preview smoke runs inside the Worker runtime with synthetic bindings only', async () => {
  const response = await preview.fetch(new Request('https://recruitos-full-app-preview.recruitos-app.workers.dev/__smoke'), {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.service, 'recruitos-full-app-preview');
  assert.equal(body.runtime, 'cloudflare-workers');
  assert.equal(body.status, 'passed');
  assert.equal(body.passed, 11);
  assert.equal(body.total, 11);
  assert.equal(body.safety.productionSecretsBound, false);
  assert.equal(body.safety.productionSupabaseAccess, false);
  assert.equal(body.safety.legacyFallbackDisabled, true);
});
