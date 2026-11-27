import test from 'node:test';
import assert from 'node:assert/strict';
import previewWorker from '../worker-preview.js';

const productionTenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const previewTenantId = '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43';
const previewHost = 'recruitos-platform-preview.recruitos-app.workers.dev';

const env = {
  RECRUITOS_TENANT_ID: productionTenantId,
  RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
  RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
  SUPABASE_URL: 'https://preview-only.invalid',
  SUPABASE_SECRET_KEY: 'preview-only-not-a-secret',
};

test('preview smoke Worker exposes an isolated Cloudflare edge health route', async () => {
  const response = await previewWorker.fetch(new Request('https://' + previewHost + '/api/edge-health'), env);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    service: 'recruitos-platform-preview',
    runtime: 'cloudflare-workers',
    status: 'ok',
    mode: 'isolated-route-contract-smoke',
  });
});

test('preview smoke Worker rejects a production/preview tenant collision before API dispatch', async () => {
  const response = await previewWorker.fetch(new Request('https://' + previewHost + '/api/workspace'), {
    ...env,
    RECRUITOS_PREVIEW_TENANT_ID: productionTenantId,
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'PREVIEW_TENANT_NOT_ISOLATED');
});

test('preview smoke Worker rejects request-supplied tenant selectors', async () => {
  const response = await previewWorker.fetch(new Request('https://' + previewHost + '/api/workspace', {
    headers: { 'x-recruitos-tenant-id': productionTenantId },
  }), env);
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'PREVIEW_TENANT_SELECTOR_FORBIDDEN');
});

test('preview smoke Worker reports missing Gemini binding without contacting an upstream', async () => {
  const response = await previewWorker.fetch(new Request('https://' + previewHost + '/api/ai/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }), env);
  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
  assert.ok(body.missingBindings.includes('GEMINI_API_KEY'));
});

test('preview smoke Worker returns 501 for unregistered API paths with legacy fallback disabled', async () => {
  const response = await previewWorker.fetch(new Request('https://' + previewHost + '/api/not-registered'), env);
  assert.equal(response.status, 501);
  assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
});
