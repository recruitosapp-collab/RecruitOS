import test from 'node:test';
import assert from 'node:assert/strict';
import previewWorker, { APP_PREVIEW_ENV, PREVIEW_HOST, runAppPreviewSmoke } from '../worker-app-preview.js';

test('full application Worker preview route matrix fails closed without production bindings', async () => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    throw new Error('Preview smoke must not make an upstream request.');
  };
  try {
    const summary = await runAppPreviewSmoke(APP_PREVIEW_ENV);
    assert.equal(summary.status, 'passed');
    assert.equal(summary.passed, summary.total);
    assert.equal(summary.total, 18);
    assert.deepEqual(summary.safety, {
      distinctSyntheticTenants: true,
      legacyFallbackDisabled: true,
      supabaseBindingsAbsent: true,
      providerAndEncryptionSecretsAbsent: true,
    });
    assert.equal(upstreamCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('preview tenant bindings are synthetic and distinct', () => {
  assert.notEqual(APP_PREVIEW_ENV.RECRUITOS_TENANT_ID, APP_PREVIEW_ENV.RECRUITOS_PREVIEW_TENANT_ID);
  assert.match(APP_PREVIEW_ENV.RECRUITOS_TENANT_ID, /^[0-9a-f-]{36}$/i);
  assert.match(APP_PREVIEW_ENV.RECRUITOS_PREVIEW_TENANT_ID, /^[0-9a-f-]{36}$/i);
  assert.equal(APP_PREVIEW_ENV.RECRUITOS_DISABLE_LEGACY_API_FALLBACK, 'true');
  assert.ok(PREVIEW_HOST.endsWith('.recruitos-app.workers.dev'));
});

test('HTTP smoke endpoint is POST-only and returns the full Worker contract result', async () => {
  const get = await previewWorker.fetch(new Request('https://' + PREVIEW_HOST + '/__runtime-smoke'), APP_PREVIEW_ENV);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');

  const post = await previewWorker.fetch(new Request('https://' + PREVIEW_HOST + '/__runtime-smoke', { method: 'POST' }), APP_PREVIEW_ENV);
  assert.equal(post.status, 200);
  const body = await post.json();
  assert.equal(body.service, 'recruitos-platform-app-preview');
  assert.equal(body.status, 'passed');
  assert.equal(body.passed, 18);
  assert.equal(body.total, 18);
});
