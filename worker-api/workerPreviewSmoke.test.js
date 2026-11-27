import test from 'node:test';
import assert from 'node:assert/strict';
import preview from '../worker-preview-smoke.js';

test('route-contract preview smoke runs with synthetic tenant and upstream bindings only', async () => {
  const response = await preview.fetch(new Request('https://recruitos-platform-preview-smoke.recruitos-app.workers.dev/__smoke'), {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.service, 'recruitos-platform-preview-smoke');
  assert.equal(body.runtime, 'cloudflare-workers');
  assert.equal(body.status, 'passed');
  assert.equal(body.passed, 11);
  assert.equal(body.total, 11);
  assert.equal(body.safety.productionSecretsBound, false);
  assert.equal(body.safety.productionSupabaseAccess, false);
  assert.equal(body.safety.legacyFallbackDisabled, true);
});
