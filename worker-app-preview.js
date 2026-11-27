import worker from './worker.js';

export const PREVIEW_HOST = 'recruitos-platform-app-preview-20261127.recruitos-app.workers.dev';
export const APP_PREVIEW_ENV = Object.freeze({
  RECRUITOS_TENANT_ID: '11111111-1111-4111-8111-111111111111',
  RECRUITOS_PREVIEW_TENANT_ID: '22222222-2222-4222-8222-222222222222',
  RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
  RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_TEAM_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
  RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
});

const scenarios = [
  { name: 'edge health GET', path: '/api/edge-health', method: 'GET', status: 200 },
  { name: 'health alias GET', path: '/api/health', method: 'GET', status: 200 },
  { name: 'health rejects POST', path: '/api/health', method: 'POST', status: 405 },
  { name: 'unknown API fails closed without upstream', path: '/api/__preview_smoke_unknown', method: 'GET', status: 501, code: 'WORKER_LEGACY_FALLBACK_DISABLED' },
  { name: 'preview tenant selector is rejected', path: '/api/__preview_smoke_unknown', method: 'GET', headers: { 'x-recruitos-tenant-id': '11111111-1111-4111-8111-111111111111' }, status: 403, code: 'PREVIEW_TENANT_SELECTOR_FORBIDDEN' },
  { name: 'auth route requires Supabase bindings', path: '/api/auth/setup-status', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'workspace route requires Supabase bindings', path: '/api/workspace', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'team route requires Supabase bindings', path: '/api/roles', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'settings route requires Supabase bindings', path: '/api/settings', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'documents route requires encryption and Supabase bindings', path: '/api/documents', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'backup route requires signing and encryption bindings', path: '/api/backup', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'platform-admin route requires Supabase bindings', path: '/api/platform-admin/status', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'platform-admin details remain gated without Supabase', path: '/api/platform-admin/workspaces/33333333-3333-4333-8333-333333333333/details', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'AI generation requires Gemini and Supabase bindings', path: '/api/ai/generate', method: 'POST', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'AI models remain fail-closed until native handler exists', path: '/api/ai/models', method: 'GET', status: 501, code: 'WORKER_LEGACY_FALLBACK_DISABLED' },
  { name: 'AI ledger requires Supabase bindings', path: '/api/billing/ai-ledger', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'subscription read requires durable billing bindings', path: '/api/billing/subscription', method: 'GET', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'Cashfree webhook requires sandbox credentials', path: '/api/billing/cashfree/webhook', method: 'POST', status: 503, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE' },
  { name: 'platform readiness reports missing Supabase safely', path: '/api/platform-readiness', method: 'GET', status: 503, code: 'PLATFORM_READINESS_NOT_READY' },
];

export async function runAppPreviewSmoke(env = APP_PREVIEW_ENV) {
  const results = [];
  for (const scenario of scenarios) {
    try {
      const request = new Request('https://' + PREVIEW_HOST + scenario.path, {
        method: scenario.method,
        headers: scenario.headers || {},
      });
      const response = await worker.fetch(request, env);
      const body = await response.clone().json().catch(() => ({}));
      const passed = response.status === scenario.status
        && (!scenario.code || body.code === scenario.code)
        && (scenario.name !== 'edge health GET' || body.runtime === 'cloudflare-workers')
        && (scenario.name !== 'health alias GET' || body.runtime === 'cloudflare-workers')
        && (scenario.name !== 'health rejects POST' || response.headers.get('allow') === 'GET');
      results.push({ name: scenario.name, expectedStatus: scenario.status, status: response.status, code: body.code || null, passed });
    } catch {
      results.push({ name: scenario.name, expectedStatus: scenario.status, status: 0, code: 'WORKER_SMOKE_EXCEPTION', passed: false });
    }
  }

  const productionTenant = String(env.RECRUITOS_TENANT_ID || '').trim().toLowerCase();
  const previewTenant = String(env.RECRUITOS_PREVIEW_TENANT_ID || '').trim().toLowerCase();
  const secretBindings = ['SUPABASE_SECRET_KEY', 'RECRUITOS_SETUP_TOKEN', 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY', 'RECRUITOS_BACKUP_SIGNING_KEY', 'GEMINI_API_KEY', 'CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET', 'CASHFREE_WEBHOOK_SECRET', 'CASHFREE_ENV'];
  const safety = {
    distinctSyntheticTenants: Boolean(productionTenant && previewTenant && productionTenant !== previewTenant),
    legacyFallbackDisabled: env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK === 'true',
    supabaseBindingsAbsent: !env.SUPABASE_URL && !env.SUPABASE_SECRET_KEY,
    providerAndEncryptionSecretsAbsent: secretBindings.every((name) => !env[name]),
  };
  const passed = results.filter((result) => result.passed).length;
  const safetyPassed = Object.values(safety).every(Boolean);
  const summary = {
    service: 'recruitos-platform-app-preview',
    runtime: 'cloudflare-workers',
    status: passed === results.length && safetyPassed ? 'passed' : 'failed',
    passed,
    total: results.length,
    results,
    safety,
  };
  console.log('RECRUITOS_APP_PREVIEW_SMOKE ' + JSON.stringify(summary));
  return summary;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/__runtime-smoke') {
      if (request.method !== 'POST') {
        return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });
      }
      const summary = await runAppPreviewSmoke(env);
      return Response.json(summary, {
        status: summary.status === 'passed' ? 200 : 500,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return worker.fetch(request, env);
  },
  scheduled(_controller, env, context) {
    context.waitUntil(runAppPreviewSmoke(env));
  },
};
