import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';
import { webcrypto } from 'node:crypto';

const host = 'recruitos.recruitos-app.workers.dev';
const tenant = '9d2aa51c-c29c-4602-8d2c-60a19c482218';

function baseEnv(extra = {}) {
  return {
    RECRUITOS_TENANT_ID: tenant,
    SUPABASE_URL: 'https://recruitos-staging.supabase.co',
    SUPABASE_SECRET_KEY: 'fake-worker-service-secret',
    ASSETS: { fetch: () => Response.error() },
    ...extra,
  };
}

test('enabled Gemini route fails closed on missing Worker secret without contacting Render', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/ai/generate', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ task: 'jd', prompt: 'brief' }),
    }), baseEnv({ RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true', GEMINI_API_KEY: '' }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).missingBindings.includes('GEMINI_API_KEY'), true);
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled Worker billing route dispatches natively and never falls through when the user store is absent', async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return Response.json([]);
  };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/billing/entitlements', {
      headers: { Cookie: 'recruitos_session=worker-session-token-abcdefghijklmnopqrstuvwxyz' },
    }), baseEnv({ RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' }));
    assert.equal(response.status, 503);
    assert.equal(urls.length, 1);
    assert.match(urls[0], /\/rest\/v1\/workspace_stores/);
    assert.equal(urls.some((url) => url.includes('onrender.com')), false);
  } finally { globalThis.fetch = originalFetch; }
});

test('Cashfree production mode is rejected before provider or legacy upstream access', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error('must not proxy'); };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/billing/cashfree/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
    }), baseEnv({
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      CASHFREE_ENV: 'production',
      CASHFREE_CLIENT_ID: 'test-client',
      CASHFREE_CLIENT_SECRET: 'test-secret',
      CASHFREE_WEBHOOK_SECRET: 'test-webhook-secret',
      CASHFREE_RETURN_URL: 'https://recruitos.test/billing/return',
    }));
    assert.equal(response.status, 503);
    assert.ok((await response.json()).invalidBindings.includes('CASHFREE_ENV'));
    assert.equal(calls, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test('enabled AI generation with a configured key remains Worker-native when authentication storage is empty', async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async (url) => {
    urls.push(String(url));
    return Response.json([]);
  };
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/ai/generate', {
      method: 'POST',
      headers: { Cookie: 'recruitos_session=worker-session-token-abcdefghijklmnopqrstuvwxyz', 'Content-Type': 'application/json', 'Idempotency-Key': '123e4567-e89b-42d3-a456-426614174000' },
      body: JSON.stringify({ task: 'jd', prompt: 'Draft a role.' }),
    }), baseEnv({
      RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
      GEMINI_API_KEY: 'test-gemini-key',
    }));
    assert.equal(response.status, 503);
    assert.equal((await response.json()).code, 'AI_AUTH_STORE_UNAVAILABLE');
    assert.equal(urls.length, 1);
    assert.equal(urls.some((url) => url.includes('onrender.com')), false);
  } finally { globalThis.fetch = originalFetch; }
});


test('Cashfree webhook is tenantless, signature-verified and dispatched to global order RPC', async () => {
  const originalFetch = globalThis.fetch;
  const originalCrypto = globalThis.crypto;
  globalThis.crypto = webcrypto;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return Response.json({ applied: true, duplicate: false });
  };
  const secret = 'webhook-test-value';
  const payload = JSON.stringify({ event_id: 'cf-event-tenantless', type: 'PAYMENT_SUCCESS_WEBHOOK', data: {
    order: { order_id: 'rc_0123456789abcdef0123456789abcdef', order_amount: '1769.00', order_currency: 'INR' },
    payment: { payment_status: 'SUCCESS', payment_amount: '1769.00', payment_currency: 'INR', cf_payment_id: 'payment-tenantless' },
  } });
  const timestamp = '1795800000';
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signatureBytes = await webcrypto.subtle.sign('HMAC', key, new TextEncoder().encode(timestamp + payload));
  let binary = '';
  for (const byte of new Uint8Array(signatureBytes)) binary += String.fromCharCode(byte);
  const signature = btoa(binary);
  try {
    const response = await worker.fetch(new Request('https://' + host + '/api/billing/cashfree/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-webhook-signature': signature, 'x-webhook-timestamp': timestamp },
      body: payload,
    }), {
      SUPABASE_URL: 'https://recruitos-staging.supabase.co',
      SUPABASE_SECRET_KEY: 'fake-worker-service-value',
      CASHFREE_ENV: 'sandbox',
      CASHFREE_WEBHOOK_SECRET: secret,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      ASSETS: { fetch: () => Response.error() },
    });
    assert.equal(response.status, 200);
    assert.match(calls[0].url, /\/rest\/v1\/rpc\/recruitos_cashfree_webhook_apply_v1$/);
    assert.equal(JSON.parse(calls[0].init.body).p_tenant_id, undefined);
    assert.equal(calls.some((call) => call.url.includes('onrender.com')), false);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.crypto = originalCrypto;
  }
});
