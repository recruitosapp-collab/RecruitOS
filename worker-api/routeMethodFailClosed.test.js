import assert from 'node:assert/strict';
import test from 'node:test';
import worker from '../worker.js';
import { resolveEnabledRouteConfig } from './routeConfig.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const productionHost = 'recruitos.recruitos-app.workers.dev';
const baseEnv = {
  SUPABASE_URL: 'https://recruitos-staging.supabase.co',
  SUPABASE_SECRET_KEY: 'synthetic-route-test-key',
  RECRUITOS_TENANT_ID: tenantId,
  RECRUITOS_API_ORIGIN: 'https://legacy-api.example.test',
  RECRUITOS_DOCUMENT_ENCRYPTION_KEY: 'synthetic-document-key',
  RECRUITOS_BACKUP_SIGNING_KEY: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
  GEMINI_API_KEY: 'synthetic-gemini-key',
  CASHFREE_ENV: 'sandbox',
  CASHFREE_CLIENT_ID: 'synthetic-cashfree-client',
  CASHFREE_CLIENT_SECRET: 'synthetic-cashfree-secret',
  CASHFREE_WEBHOOK_SECRET: 'synthetic-cashfree-webhook-secret',
  ASSETS: { fetch: () => Response.error() },
};

const unsupportedMethodCases = [
  {
    name: 'auth login',
    group: 'auth',
    flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
    path: '/api/auth/login',
    method: 'GET',
  },
  {
    name: 'audit',
    group: 'team',
    flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    path: '/api/audit',
    method: 'POST',
  },
  {
    name: 'AI generation',
    group: 'ai-generation',
    flag: 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED',
    path: '/api/ai/generate',
    method: 'GET',
  },
  {
    name: 'Cashfree subscription',
    group: 'cashfree',
    flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
    path: '/api/billing/subscription',
    method: 'GET',
  },
];

for (const route of unsupportedMethodCases) {
  test(`keeps unsupported ${route.name} methods inside the enabled Worker route family`, () => {
    const result = resolveEnabledRouteConfig({
      pathname: route.path,
      method: route.method,
      env: { ...baseEnv, [route.flag]: 'true' },
      tenantId,
    });
    assert.equal(result?.group, route.group);
    assert.equal(result?.ready, true);
    assert.deepEqual(result?.missingBindings, []);
    assert.deepEqual(result?.invalidBindings, []);
  });
}

test('prefers an exact billing-read match over the Cashfree path fallback for GET subscription', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'GET',
    env: {
      ...baseEnv,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
    },
    tenantId,
  });
  assert.equal(result?.group, 'billing-read');
});

test('prefers the exact Cashfree POST subscription match when both billing groups are enabled', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/billing/subscription',
    method: 'POST',
    env: {
      ...baseEnv,
      RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
      RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
    },
    tenantId,
  });
  assert.equal(result?.group, 'cashfree');
});

test('does not claim unknown auth paths merely because the auth flag is enabled', () => {
  const result = resolveEnabledRouteConfig({
    pathname: '/api/auth/recovery',
    method: 'POST',
    env: { ...baseEnv, RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true' },
    tenantId,
  });
  assert.equal(result, null);
});

async function assertNoLegacyCall({ path, method, flag }) {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    return Response.json({ legacy: true });
  };
  try {
    const response = await worker.fetch(new Request(`https://${productionHost}${path}`, { method }), {
      ...baseEnv,
      [flag]: 'true',
    });
    assert.equal(response.status, 501);
    assert.equal((await response.json()).code, 'WORKER_ROUTE_NOT_IMPLEMENTED');
    assert.equal(fetchCalls, 0, `${method} ${path} must not call any upstream`);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test('unsupported auth method does not reach the legacy API', async () => {
  await assertNoLegacyCall({
    path: '/api/auth/login',
    method: 'GET',
    flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
  });
});

test('unsupported audit method does not reach the legacy API', async () => {
  await assertNoLegacyCall({
    path: '/api/audit',
    method: 'POST',
    flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
  });
});

test('unsupported Cashfree subscription method does not reach the legacy API', async () => {
  await assertNoLegacyCall({
    path: '/api/billing/subscription',
    method: 'GET',
    flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
  });
});
