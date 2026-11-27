import test from 'node:test';
import assert from 'node:assert/strict';
import { isApiRequestPath, legacyApiFallbackDisabledResponse } from './legacyFallback.js';

test('recognizes the API root and nested API paths only', () => {
  assert.equal(isApiRequestPath('/api'), true);
  assert.equal(isApiRequestPath('/api/health'), true);
  assert.equal(isApiRequestPath('/api/workspace'), true);
  assert.equal(isApiRequestPath('/apix'), false);
  assert.equal(isApiRequestPath('/health'), false);
});

test('does not disable non-API requests', () => {
  const response = legacyApiFallbackDisabledResponse(new Request('https://example.test/dashboard'), {
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  });
  assert.equal(response, null);
});

test('preserves legacy rollback when the disable binding is absent', () => {
  const response = legacyApiFallbackDisabledResponse(new Request('https://example.test/api/roles'), {});
  assert.equal(response, null);
});

test('requires the exact true value to disable the fallback', () => {
  const response = legacyApiFallbackDisabledResponse(new Request('https://example.test/api/roles'), {
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'TRUE',
  });
  assert.equal(response, null);
});

test('returns a no-store 501 response for API requests when fallback is disabled', async () => {
  const response = legacyApiFallbackDisabledResponse(new Request('https://example.test/api/roles'), {
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  });
  assert.equal(response.status, 501);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  });
});
test('fails closed for the unregistered resume-extraction route when legacy fallback is disabled', async () => {
  const response = legacyApiFallbackDisabledResponse(new Request('https://example.test/api/ai/extract-resume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fileName: 'candidate.txt', dataUrl: 'data:text/plain;base64,dGVzdA==' }),
  }), {
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  });
  assert.equal(response.status, 501);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  });
});
