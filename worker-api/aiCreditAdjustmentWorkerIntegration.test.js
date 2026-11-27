import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
const grantEntryId = '323e4567-e89b-42d3-a456-426614174000';
const token = 'a'.repeat(43);
const expiresAt = '2026-12-31T00:00:00.000Z';
const host = 'recruitos.recruitos-app.workers.dev';

async function tokenHash(value) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function env(extra = {}) {
  return {
    SUPABASE_URL: 'https://recruitos-staging.supabase.co',
    SUPABASE_SECRET_KEY: 'synthetic-only-secret',
    RECRUITOS_TENANT_ID: tenantId,
    RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED: 'true',
    ASSETS: { fetch: () => Response.error() },
    ...extra,
  };
}

function grantRequest() {
  return new Request(`https://${host}/api/billing/ai-credits/admin-adjustment`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      cookie: 'recruitos_session=' + token,
      origin: 'https://' + host,
      'idempotency-key': 'admin-credit-0001',
    },
    body: JSON.stringify({
      confirm: 'ADJUST_AI_CREDITS',
      action: 'grant',
      idempotencyKey: 'admin-credit-0001',
      reason: 'Approved isolated staging allowance',
      credits: 25,
      expiresAt,
    }),
  });
}

test('Worker dispatches owner AI-credit grants through tenant-scoped session, store and RPC repositories', async () => {
  const originalFetch = globalThis.fetch;
  const hash = await tokenHash(token);
  const calls = [];
  let legacyCalls = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(input);
    const method = init.method || 'GET';
    calls.push({ url, method, body: init.body || null });
    if (url.origin === 'https://recruitos-api.onrender.com') {
      legacyCalls += 1;
      return Response.json({ legacy: true });
    }
    if (url.pathname === '/rest/v1/recruitos_sessions' && method === 'GET') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + tenantId);
      return Response.json([{
        tenant_id: tenantId,
        user_id: userId,
        token_hash: hash,
        expires_at: '2099-01-01T00:00:00.000Z',
      }]);
    }
    if (url.pathname === '/rest/v1/workspace_stores' && method === 'GET') {
      assert.equal(url.searchParams.get('tenant_id'), 'eq.' + tenantId);
      assert.equal(url.searchParams.get('store_key'), 'eq.users');
      return Response.json([{
        tenant_id: tenantId,
        store_key: 'users',
        payload: [{ id: userId, active: true, isOwner: true }],
      }]);
    }
    if (url.pathname === '/rest/v1/rpc/recruitos_ai_credit_grant_admin' && method === 'POST') {
      const payload = JSON.parse(init.body);
      assert.equal(payload.p_tenant_id, tenantId);
      assert.equal(payload.p_actor_id, userId);
      assert.equal(payload.p_credits, 25);
      assert.equal(payload.p_idempotency_key, 'admin-credit-0001');
      return Response.json({
        allowed: true,
        duplicate: false,
        status: 'granted',
        grantEntryId,
        credits: 25,
        expiresAt,
      });
    }
    throw new Error('Unexpected staging fetch: ' + method + ' ' + url.pathname);
  };
  try {
    const response = await worker.fetch(grantRequest(), env());
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.status, 'granted');
    assert.equal(body.grantEntryId, grantEntryId);
    assert.equal(calls.length, 3);
    assert.equal(legacyCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('unsupported adjustment methods return native 405 without a Supabase or Render request', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error('No network expected'); };
  try {
    const response = await worker.fetch(
      new Request(`https://${host}/api/billing/ai-credits/admin-adjustment`, { method: 'GET' }),
      env(),
    );
    assert.equal(response.status, 405);
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('legacy arbitrary-delta POST remains explicitly closed with no RPC', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error('No network expected'); };
  try {
    const response = await worker.fetch(
      new Request(`https://${host}/api/billing/ai-ledger`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ delta: 100 }),
      }),
      env(),
    );
    assert.equal(response.status, 409);
    assert.equal((await response.json()).code, 'AI_CREDIT_ADJUSTMENT_CONTRACT_MIGRATION_REQUIRED');
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('global fallback-disable switch blocks an unimplemented non-billing API path', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error('No legacy request expected'); };
  try {
    const response = await worker.fetch(
      new Request(`https://${host}/api/legacy/not-implemented`),
      env({ RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true' }),
    );
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_LEGACY_FALLBACK_DISABLED');
    assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
