import worker from './worker.js';

const PREVIEW_HOST = 'recruitos-app-migration-preview-20261128-r11.recruitos-app.workers.dev';
const SYNTHETIC_ENV = Object.freeze({
  RECRUITOS_TENANT_ID: '9d2aa51c-c29c-4602-8d2c-60a19c482218',
  RECRUITOS_PREVIEW_TENANT_ID: 'f1c5e3d0-5b2a-4d4e-8f10-112233445566',
  RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_TEAM_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED: 'true',
  RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  RECRUITOS_BACKUP_SIGNING_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  GEMINI_API_KEY: 'synthetic-only-not-a-credential',
  SUPABASE_URL: 'https://synthetic-staging.invalid',
  SUPABASE_SECRET_KEY: 'synthetic-only-not-a-credential',
});

const CASES = [
  { name: 'edge health', path: '/api/edge-health', method: 'GET', status: 200 },
  { name: 'edge health method guard', path: '/api/edge-health', method: 'POST', status: 405 },
  { name: 'auth unsupported method stays native', path: '/api/auth/login', method: 'GET', status: 501, code: 'WORKER_ROUTE_NOT_IMPLEMENTED' },
  { name: 'team audit unsupported method stays native', path: '/api/audit', method: 'POST', status: 501, code: 'WORKER_ROUTE_NOT_IMPLEMENTED' },
  { name: 'team roles require a session', path: '/api/roles', method: 'POST', status: 401 },
  { name: 'settings require a session', path: '/api/settings', method: 'GET', status: 401 },
  { name: 'platform admin requires a session', path: '/api/platform-admin/workspaces', method: 'GET', status: 401 },
  { name: 'documents require a session', path: '/api/documents', method: 'GET', status: 401 },
  { name: 'workspace requires a session', path: '/api/workspace', method: 'GET', status: 401 },
  { name: 'backup requires a session', path: '/api/backup', method: 'GET', status: 401 },
  { name: 'AI generation requires a session', path: '/api/ai/generate', method: 'POST', status: 401 },
  { name: 'AI adjustment unsupported method', path: '/api/billing/ai-credits/admin-adjustment', method: 'GET', status: 405 },
  { name: 'AI adjustment requires a session', path: '/api/billing/ai-credits/admin-adjustment', method: 'POST', status: 401 },
  { name: 'legacy arbitrary-delta adjustment remains closed', path: '/api/billing/ai-ledger', method: 'POST', status: 409, code: 'AI_CREDIT_ADJUSTMENT_CONTRACT_MIGRATION_REQUIRED' },
  { name: 'billing ledger read requires a session', path: '/api/billing/ai-ledger', method: 'GET', status: 401 },
  { name: 'unimplemented API never reaches legacy origin', path: '/api/legacy/not-implemented', method: 'GET', status: 501, code: 'WORKER_LEGACY_FALLBACK_DISABLED' },
];

async function runSmoke(ctx) {
  const results = [];
  const upstreamCalls = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    upstreamCalls.push({ origin: url.origin, pathname: url.pathname, method: init.method || 'GET' });
    throw new Error('Unexpected outbound request blocked by isolated smoke harness');
  };
  try {
  for (const item of CASES) {
    let status = 0;
    let code = null;
    let error = null;
    try {
      const request = new Request('https://' + PREVIEW_HOST + item.path, { method: item.method });
      const response = await worker.fetch(request, SYNTHETIC_ENV, ctx);
      status = response.status;
      const body = await response.json().catch(() => null);
      code = body && typeof body.code === 'string' ? body.code : null;
      const passed = status === item.status && (!item.code || code === item.code);
      results.push({ name: item.name, expectedStatus: item.status, status, expectedCode: item.code || null, code, passed });
    } catch (cause) {
      error = cause instanceof Error ? cause.message.slice(0, 160) : 'runtime error';
      results.push({ name: item.name, expectedStatus: item.status, status, expectedCode: item.code || null, code, passed: false, error });
    }
  }
  } finally {
    globalThis.fetch = originalFetch;
  }
  return {
    run: '2026-11-28-r11',
    runtime: 'cloudflare-workers',
    syntheticOnly: true,
    passed: results.filter((item) => item.passed).length,
    total: results.length,
    upstreamRequestCount: upstreamCalls.length,
    noUpstream: upstreamCalls.length === 0,
    upstreamCalls,
    results,
  };
}

async function runOwnerGrantSmoke(ctx) {
  const originalFetch = globalThis.fetch;
  const calls = [];
  const tenantId = SYNTHETIC_ENV.RECRUITOS_PREVIEW_TENANT_ID;
  const userId = 'f1c5e3d0-5b2a-4d4e-8f10-112233445566';
  const token = 'runtime-smoke-session-token-000000000000000000000000000000000000';
  const expiry = '2099-01-01T00:00:00.000Z';
  const grantEntryId = '323e4567-e89b-42d3-a456-426614174000';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    const method = init.method || 'GET';
    calls.push({ origin: url.origin, pathname: url.pathname, method });
    if (url.origin !== SYNTHETIC_ENV.SUPABASE_URL) throw new Error('Unexpected non-synthetic upstream');
    if (url.pathname === '/rest/v1/recruitos_sessions' && method === 'GET') {
      if (url.searchParams.get('tenant_id') !== 'eq.' + tenantId
        || url.searchParams.get('token_hash') !== 'eq.' + tokenHash) throw new Error('Session lookup was not tenant/token scoped');
      return Response.json([{
        tenant_id: tenantId, user_id: userId, token_hash: tokenHash, expires_at: expiry,
      }]);
    }
    if (url.pathname === '/rest/v1/workspace_stores' && method === 'GET') {
      if (url.searchParams.get('tenant_id') !== 'eq.' + tenantId
        || url.searchParams.get('store_key') !== 'eq.users') throw new Error('Owner lookup was not tenant/store scoped');
      return Response.json([{
        tenant_id: tenantId, store_key: 'users',
        payload: [{ id: userId, active: true, isOwner: true }],
      }]);
    }
    if (url.pathname === '/rest/v1/rpc/recruitos_ai_credit_grant_admin' && method === 'POST') {
      const payload = JSON.parse(init.body);
      if (payload.p_tenant_id !== tenantId || payload.p_actor_id !== userId
        || payload.p_credits !== 25 || payload.p_idempotency_key !== 'runtime-grant-0001'
        || payload.p_expires_at !== '2026-12-31T00:00:00.000Z') {
        throw new Error('AI credit grant RPC payload did not preserve tenant/actor/idempotency scope');
      }
      return Response.json({
        allowed: true, duplicate: false, status: 'granted',
        grantEntryId, credits: 25, expiresAt: payload.p_expires_at,
      });
    }
    throw new Error('Unexpected synthetic Supabase request');
  };
  try {
    const request = new Request('https://' + PREVIEW_HOST + '/api/billing/ai-credits/admin-adjustment', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'recruitos_session=' + token,
        origin: 'https://' + PREVIEW_HOST,
        'idempotency-key': 'runtime-grant-0001',
      },
      body: JSON.stringify({
        confirm: 'ADJUST_AI_CREDITS',
        action: 'grant',
        idempotencyKey: 'runtime-grant-0001',
        reason: 'Synthetic Cloudflare runtime grant test',
        credits: 25,
        expiresAt: '2026-12-31T00:00:00.000Z',
      }),
    });
    const response = await worker.fetch(request, SYNTHETIC_ENV, ctx);
    const body = await response.json().catch(() => null);
    const renderCalls = calls.filter((item) => item.origin.includes('onrender.com')).length;
    const nonSyntheticCalls = calls.filter((item) => item.origin !== SYNTHETIC_ENV.SUPABASE_URL).length;
    const rpcCalls = calls.filter((item) => item.pathname === '/rest/v1/rpc/recruitos_ai_credit_grant_admin').length;
    const tenantScoped = calls.length === 3 && rpcCalls === 1 && renderCalls === 0 && nonSyntheticCalls === 0;
    return {
      passed: response.status === 200 && body?.status === 'granted'
        && body?.grantEntryId === grantEntryId && tenantScoped,
      status: response.status,
      rpcCalls,
      syntheticFetchCalls: calls.length,
      tenantScoped,
      renderCalls,
      nonSyntheticCalls,
      responseCode: body?.code || null,
    };
  } catch (cause) {
    return {
      passed: false, status: 0, rpcCalls: 0, syntheticFetchCalls: calls.length,
      tenantScoped: false, renderCalls: calls.filter((item) => item.origin.includes('onrender.com')).length,
      nonSyntheticCalls: calls.filter((item) => item.origin !== SYNTHETIC_ENV.SUPABASE_URL).length,
      error: cause instanceof Error ? cause.message.slice(0, 180) : 'runtime error',
    };
  } finally {
    globalThis.fetch = originalFetch;
  }
}

export default {
  async fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/' || pathname === '/__smoke') {
      const summary = await runSmoke(ctx);
      summary.ownerGrant = await runOwnerGrantSmoke(ctx);
      summary.allPassed = summary.passed === summary.total && summary.noUpstream && summary.ownerGrant.passed;
      console.log('RECRUITOS_APP_RUNTIME_SMOKE ' + JSON.stringify(summary));
      return Response.json(summary, { headers: { 'Cache-Control': 'no-store' } });
    }
    return worker.fetch(request, env, ctx);
  },

  async scheduled(controller, env, ctx) {
    const summary = await runSmoke(ctx);
    summary.ownerGrant = await runOwnerGrantSmoke(ctx);
    summary.allPassed = summary.passed === summary.total && summary.noUpstream && summary.ownerGrant.passed;
    console.log('RECRUITOS_APP_RUNTIME_SMOKE ' + JSON.stringify(summary));
  },
};
