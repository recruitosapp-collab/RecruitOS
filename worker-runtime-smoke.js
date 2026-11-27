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
  RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED: 'true',
  SUPABASE_URL: 'https://synthetic-staging.invalid',
  SUPABASE_SECRET_KEY: 'synthetic-only-not-a-credential',
});

const CASES = [
  { name: 'edge health', path: '/api/edge-health', method: 'GET', status: 200 },
  { name: 'edge health method guard', path: '/api/edge-health', method: 'POST', status: 405 },
  { name: 'auth unsupported method stays native', path: '/api/auth/login', method: 'GET', status: 501, code: 'WORKER_ROUTE_NOT_IMPLEMENTED' },
  { name: 'team audit unsupported method stays native', path: '/api/audit', method: 'POST', status: 501, code: 'WORKER_ROUTE_NOT_IMPLEMENTED' },
  { name: 'settings requires a session', path: '/api/settings', method: 'GET', status: 401 },
  { name: 'platform admin requires a session', path: '/api/platform-admin/workspaces', method: 'GET', status: 401 },
  { name: 'AI adjustment unsupported method', path: '/api/billing/ai-credits/admin-adjustment', method: 'GET', status: 405 },
  { name: 'AI adjustment requires a session', path: '/api/billing/ai-credits/admin-adjustment', method: 'POST', status: 401 },
  { name: 'legacy arbitrary-delta adjustment remains closed', path: '/api/billing/ai-ledger', method: 'POST', status: 409, code: 'AI_CREDIT_ADJUSTMENT_CONTRACT_MIGRATION_REQUIRED' },
  { name: 'billing ledger read requires a session', path: '/api/billing/ai-ledger', method: 'GET', status: 401 },
  { name: 'unimplemented API never reaches legacy origin', path: '/api/legacy/not-implemented', method: 'GET', status: 501, code: 'WORKER_LEGACY_API_FALLBACK_DISABLED' },
];

export default {
  async fetch(request, env, ctx) {
    return worker.fetch(request, env, ctx);
  },

  async scheduled(controller, env, ctx) {
    const results = [];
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
    const passed = results.filter((item) => item.passed).length;
    console.log('RECRUITOS_APP_RUNTIME_SMOKE ' + JSON.stringify({
      run: '2026-11-28-r11',
      runtime: 'cloudflare-workers',
      syntheticOnly: true,
      upstreamsExpected: 0,
      passed,
      total: results.length,
      results,
    }));
  },
};
