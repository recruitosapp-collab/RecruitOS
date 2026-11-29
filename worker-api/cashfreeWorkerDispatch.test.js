import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const previewHost = 'https://codex-cashfree-sandbox.recruitos-app.workers.dev';

test('disabled Cashfree Worker routes are reserved and never fall through to Render', async () => {
  const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/checkout', { method: 'POST' }), {
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
  });
  assert.equal(response.status, 501);
  assert.equal((await response.json()).code, 'CASHFREE_ROUTES_DISABLED');
});

test('enabled Cashfree routes fail closed before repository or provider construction when sandbox secrets are absent', async () => {
  const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/webhook', { method: 'POST', body: '{}' }), {
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    RECRUITOS_PREVIEW_SUPABASE_URL: 'https://preview-project.supabase.co',
    RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY: 'preview-service-role',
    RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE');
});

test('Preview refuses any Production Cashfree bindings before handling a sandbox webhook', async () => {
  const response = await worker.fetch(new Request(previewHost + '/api/billing/cashfree/webhook', { method: 'POST', body: '{}' }), {
    RECRUITOS_PREVIEW_TENANT_ID: '6f4c2e81-3b9a-4d75-8c21-0a6e9d2f7b43',
    CASHFREE_ENV: 'sandbox',
    CASHFREE_CLIENT_ID: 'production-sandbox-id',
    CASHFREE_CLIENT_SECRET: 'production-sandbox-secret',
    CASHFREE_WEBHOOK_SECRET: 'production-hook-secret',
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, 'PREVIEW_PRODUCTION_CASHFREE_BINDINGS_PRESENT');
});
