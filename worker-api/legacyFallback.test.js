import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isApiRequestPath, legacyApiFallbackDisabledResponse } from './legacyFallback.js';

test('recognizes only /api and its path descendants', () => {
  assert.equal(isApiRequestPath('/api'), true);
  assert.equal(isApiRequestPath('/api/health'), true);
  assert.equal(isApiRequestPath('/api/v1/clients'), true);
  assert.equal(isApiRequestPath('/apix'), false);
  assert.equal(isApiRequestPath('/apiary'), false);
  assert.equal(isApiRequestPath('/health'), false);
});

test('leaves fallback unchanged unless the disable binding is exactly true', () => {
  const request = new Request('https://recruitos.example.test/api/unregistered');
  assert.equal(legacyApiFallbackDisabledResponse(request, {}), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false' }), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'TRUE' }), null);
});

test('returns a no-store 501 for the API root when fallback is explicitly disabled', async () => {
  const response = legacyApiFallbackDisabledResponse(
    new Request('https://recruitos.example.test/api'),
    { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' },
  );
  assert.equal(response.status, 501);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  });
});

test('returns a no-store 501 for nested API paths and leaves non-API paths alone', async () => {
  const env = { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' };
  const response = legacyApiFallbackDisabledResponse(new Request('https://recruitos.example.test/api/not-native'), env);
  assert.equal(response.status, 501);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(legacyApiFallbackDisabledResponse(new Request('https://recruitos.example.test/dashboard'), env), null);
});

test('Worker invokes the fallback guard after native handlers and before origin validation or proxying', () => {
  const source = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
  const settingsDispatch = source.lastIndexOf('const nativeResponse = await handleSettingsRoute(request, { sessions, stores })');
  const guard = source.indexOf('legacyApiFallbackDisabledResponse(request, env)');
  const originValidation = source.indexOf("if ((incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) && configuredApiOrigin");
  const upstreamFetch = source.indexOf('const upstreamResponse = await fetch(upstreamRequest)');
  assert.ok(settingsDispatch >= 0 && guard > settingsDispatch);
  assert.ok(originValidation > guard);
  assert.ok(upstreamFetch > originValidation);
});

test('keeps the hard-coded Render origin available as the standby rollback path', () => {
  const source = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
  assert.match(source, /const PRODUCTION_API_ORIGIN = 'https:\/\/recruitos-api\.onrender\.com'/);
});
