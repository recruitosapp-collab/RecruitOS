import test from 'node:test';
import assert from 'node:assert/strict';
import { isApiRequestPath, legacyApiFallbackDisabledResponse } from './legacyFallback.js';

test('recognizes only /api and /api/* paths', () => {
  assert.equal(isApiRequestPath('/api'), true);
  assert.equal(isApiRequestPath('/api/workspace'), true);
  assert.equal(isApiRequestPath('/apix/workspace'), false);
  assert.equal(isApiRequestPath('/workspace'), false);
});

test('leaves non-API requests and environments without the cutover switch untouched', () => {
  assert.equal(legacyApiFallbackDisabledResponse(new Request('https://recruitos.test/'), { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' }), null);
  assert.equal(legacyApiFallbackDisabledResponse(new Request('https://recruitos.test/api/legacy'), {}), null);
});

test('returns a no-store 501 for an unimplemented API route when fallback is disabled', async () => {
  const response = legacyApiFallbackDisabledResponse(
    new Request('https://recruitos.test/api/legacy'),
    { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' },
  );
  assert.equal(response.status, 501);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  });
});
