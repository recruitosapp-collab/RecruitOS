import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyApiFallbackDisabledResponse } from './legacyFallback.js';

test('public API v1 and integration management routes are Worker-only even when global fallback is enabled', async () => {
  for (const pathname of ['/api/v1', '/api/v1/candidates', '/api/integrations', '/api/integrations/api-keys']) {
    const response = legacyApiFallbackDisabledResponse(new Request('https://recruitos.example' + pathname), {});
    assert.equal(response.status, 501, pathname);
    assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED', pathname);
  }
});

test('public API reservation handles encoded and case-variant path prefixes', async () => {
  for (const pathname of ['/api/%76%31/candidates', '/api/%2576%2531/candidates', '/API/INTEGRATIONS/api-keys', '/api//v1/candidates']) {
    const response = legacyApiFallbackDisabledResponse(new Request('https://recruitos.example' + pathname), {});
    assert.equal(response.status, 501, pathname);
    assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED', pathname);
  }
});

test('unrelated legacy routes preserve the explicit rollback proxy unless the global guard is enabled', () => {
  const request = new Request('https://recruitos.example/api/workspace');
  assert.equal(legacyApiFallbackDisabledResponse(request, {}), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false' }), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' }).status, 501);
});
