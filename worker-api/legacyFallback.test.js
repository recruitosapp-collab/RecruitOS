import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  isApiRequestPath,
  isWorkerOnlyPublicApiPath,
  legacyApiFallbackDisabledResponse,
} from './legacyFallback.js';

test('recognizes only /api and its path descendants', () => {
  assert.equal(isApiRequestPath('/api'), true);
  assert.equal(isApiRequestPath('/api/health'), true);
  assert.equal(isApiRequestPath('/api/workspace'), true);
  assert.equal(isApiRequestPath('/API/not-yet-native'), true);
  assert.equal(isApiRequestPath('/%61pi/not-yet-native'), true);
  assert.equal(isApiRequestPath('/api%2fnot-yet-native'), true);
  assert.equal(isApiRequestPath('/api//not-yet-native'), true);
  assert.equal(isApiRequestPath('/apix'), false);
  assert.equal(isApiRequestPath('/apiary'), false);
  assert.equal(isApiRequestPath('/health'), false);
});

test('reserves public API v1 and integration paths regardless of the global fallback binding', async () => {
  for (const pathname of [
    '/api/v1',
    '/api/v1/candidates',
    '/api/integrations',
    '/api/integrations/api-keys',
  ]) {
    const response = legacyApiFallbackDisabledResponse(new Request('https://recruitos.example' + pathname), {});
    assert.equal(response.status, 501, pathname);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED', pathname);
  }
});

test('normalizes case, repeated separators, backslashes and encoded prefixes', () => {
  for (const pathname of [
    '/API/INTEGRATIONS/api-keys',
    '/api//v1/candidates',
    '/api/%76%31/candidates',
    '/api/%2576%2531/candidates',
    '/api%2fv1%2fcandidates',
    '/api%252fv1%252fcandidates',
    '/api\\integrations\\api-keys',
  ]) {
    assert.equal(isWorkerOnlyPublicApiPath(pathname), true, pathname);
  }
});


test('applies the reservation after URL parsing of percent-encoded request paths', async () => {
  for (const pathname of [
    '/api/%76%31/candidates',
    '/api/%2576%2531/candidates',
    '/api%2fv1%2fcandidates',
    '/api%252fv1%252fcandidates',
  ]) {
    const response = legacyApiFallbackDisabledResponse(new Request('https://recruitos.example' + pathname), {});
    assert.equal(response.status, 501, pathname);
    assert.equal((await response.json()).code, 'WORKER_PUBLIC_API_NOT_ENABLED', pathname);
  }
});

test('uses path-segment boundaries and does not over-reserve similarly named routes', () => {
  for (const pathname of [
    '/api/v10',
    '/api/v1foo',
    '/api/integrations-extra',
    '/api/integrations2',
    '/api/workspace',
    '/apix/v1',
  ]) {
    assert.equal(isWorkerOnlyPublicApiPath(pathname), false, pathname);
  }
});

test('leaves unrelated routes on the explicit rollback path unless the binding is exactly true', () => {
  const request = new Request('https://recruitos.example/api/workspace');
  assert.equal(legacyApiFallbackDisabledResponse(request, {}), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'false' }), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'TRUE' }), null);
  assert.equal(legacyApiFallbackDisabledResponse(request, { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' }).status, 501);
});

test('returns a no-store 501 for any other API path when fallback is explicitly disabled', async () => {
  const response = legacyApiFallbackDisabledResponse(
    new Request('https://recruitos.example/api/not-yet-native'),
    { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' },
  );
  assert.equal(response.status, 501);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    error: 'This API route is not available on the Worker yet.',
    code: 'WORKER_LEGACY_FALLBACK_DISABLED',
  });
});


test('returns a no-store 501 for normalized API prefix variants when fallback is disabled', async () => {
  for (const pathname of [
    '/API/not-yet-native',
    '/%61pi/not-yet-native',
    '/api%2fnot-yet-native',
    '/api//not-yet-native',
  ]) {
    const response = legacyApiFallbackDisabledResponse(
      new Request('https://recruitos.example' + pathname),
      { RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' },
    );
    assert.equal(response.status, 501, pathname);
    assert.equal(response.headers.get('cache-control'), 'no-store', pathname);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED', pathname);
  }
});

test('Preview isolation guard precedes tenant-backed handlers and fallback remains before origin validation or proxying', () => {
  const source = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
  const previewIsolationGuard = source.indexOf('if (isPreviewHost && isPreviewTenantApiRequest)');
  const settingsDispatch = source.lastIndexOf('handleSettingsRoute(request, { sessions, stores })');
  const fallbackGuard = source.indexOf('const fallbackDisabledResponse = legacyApiFallbackDisabledResponse(request, env)');
  const originValidation = source.indexOf('if (isApiPath && configuredApiOrigin && !validApiOrigin(configuredApiOrigin, allowedApiHost))');
  const upstreamFetch = source.indexOf('const upstreamResponse = await fetch(forwardedRequest)');
  assert.ok(previewIsolationGuard >= 0 && settingsDispatch > previewIsolationGuard);
  assert.ok(fallbackGuard > settingsDispatch);
  assert.ok(originValidation > fallbackGuard);
  assert.ok(upstreamFetch > originValidation);
});

test('keeps the hard-coded Render origin available as the standby rollback path', () => {
  const source = readFileSync(new URL('../worker.js', import.meta.url), 'utf8');
  assert.match(source, /const PRODUCTION_API_ORIGIN = 'https:\/\/recruitos-api\.onrender\.com'/);
});
