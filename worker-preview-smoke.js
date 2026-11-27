import preview from './worker-preview.js';

const productionTenantId = '11111111-1111-4111-8111-111111111111';
const previewTenantId = '22222222-2222-4222-8222-222222222222';
const productionHost = 'recruitos.recruitos-app.workers.dev';
const previewHost = 'pr-123.recruitos-app.workers.dev';

function baseEnv() {
  return {
    RECRUITOS_TENANT_ID: productionTenantId,
    RECRUITOS_PREVIEW_TENANT_ID: previewTenantId,
    RECRUITOS_API_ORIGIN: 'https://legacy-api.invalid',
    RECRUITOS_PREVIEW_API_ORIGIN: 'https://preview-api.invalid',
    RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
    RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true',
    RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true',
    SUPABASE_URL: 'https://supabase.invalid',
    SUPABASE_SECRET_KEY: 'synthetic-preview-placeholder',
  };
}

async function runSmoke() {
  const env = baseEnv();
  const cases = [
    {
      name: 'edge health GET',
      request: new Request('https://' + productionHost + '/api/edge-health'),
      status: 200,
      body: body => body.status === 'ok' && body.runtime === 'cloudflare-workers',
    },
    {
      name: 'legacy health alias GET',
      request: new Request('https://' + productionHost + '/api/health'),
      status: 200,
      body: body => body.status === 'ok' && body.runtime === 'cloudflare-workers',
    },
    {
      name: 'health rejects non-GET',
      request: new Request('https://' + productionHost + '/api/health', { method: 'POST' }),
      status: 405,
      body: body => body.error === 'Method not allowed.',
    },
    {
      name: 'unknown API path fails closed without legacy fallback',
      request: new Request('https://' + productionHost + '/api/not-yet-native'),
      status: 501,
      body: body => body.code === 'WORKER_LEGACY_FALLBACK_DISABLED',
    },
    {
      name: 'AI generation configuration gate fails closed',
      request: new Request('https://' + productionHost + '/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
      status: 503,
      body: body => body.code === 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE'
        && body.missingBindings.includes('GEMINI_API_KEY'),
    },
    {
      name: 'configured AI generation route is registered but handler is not attached to this contract harness',
      request: new Request('https://' + productionHost + '/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      }),
      env: { GEMINI_API_KEY: 'synthetic-preview-only' },
      status: 501,
      body: body => body.code === 'WORKER_ROUTE_NOT_IMPLEMENTED' && body.routeGroup === 'ai-generation',
    },
    {
      name: 'unsupported AI generation method fails closed',
      request: new Request('https://' + productionHost + '/api/ai/generate', { method: 'GET' }),
      status: 501,
      body: body => body.code === 'WORKER_LEGACY_FALLBACK_DISABLED',
    },
    {
      name: 'request tenant selector is rejected',
      request: new Request('https://' + productionHost + '/api/workspace', {
        headers: { 'x-recruitos-tenant-id': previewTenantId },
      }),
      status: 403,
      body: body => body.code === 'TENANT_SELECTION_DISABLED',
    },
    {
      name: 'preview tenant selector is rejected',
      request: new Request('https://' + previewHost + '/api/workspace', {
        headers: { 'x-recruitos-tenant-id': productionTenantId },
      }),
      status: 403,
      body: body => body.code === 'PREVIEW_TENANT_SELECTOR_FORBIDDEN',
    },
    {
      name: 'preview tenant uses a separate binding and no legacy upstream',
      request: new Request('https://' + previewHost + '/api/not-yet-native'),
      status: 501,
      body: body => body.code === 'WORKER_LEGACY_FALLBACK_DISABLED',
    },
    {
      name: 'preview rejects a tenant binding collision',
      request: new Request('https://' + previewHost + '/api/workspace'),
      env: { RECRUITOS_PREVIEW_TENANT_ID: productionTenantId },
      status: 503,
      body: body => body.code === 'PREVIEW_TENANT_NOT_ISOLATED',
    },
    {
      name: 'legacy AI models endpoint is blocked until a native handler is registered',
      request: new Request('https://' + productionHost + '/api/ai/models'),
      status: 501,
      body: body => body.code === 'WORKER_LEGACY_FALLBACK_DISABLED',
    },
    {
      name: 'subscription read remains explicitly not implemented',
      request: new Request('https://' + productionHost + '/api/billing/subscription'),
      status: 501,
      body: body => body.code === 'WORKER_ROUTE_NOT_IMPLEMENTED' && body.routeGroup === 'billing-read',
    },
    {
      name: 'Cashfree webhook fails closed when sandbox bindings are missing',
      request: new Request('https://' + productionHost + '/api/billing/cashfree/webhook', { method: 'POST' }),
      status: 503,
      body: body => body.code === 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE'
        && body.routeGroup === 'cashfree'
        && body.missingBindings.includes('CASHFREE_WEBHOOK_SECRET'),
    },
    {
      name: 'Cashfree webhook is registered but has no native handler in this branch',
      request: new Request('https://' + productionHost + '/api/billing/cashfree/webhook', { method: 'POST' }),
      env: {
        CASHFREE_ENV: 'sandbox',
        CASHFREE_CLIENT_ID: 'synthetic-preview-only',
        CASHFREE_CLIENT_SECRET: 'synthetic-preview-only',
        CASHFREE_WEBHOOK_SECRET: 'synthetic-preview-only',
      },
      status: 501,
      body: body => body.code === 'WORKER_ROUTE_NOT_IMPLEMENTED' && body.routeGroup === 'cashfree',
    },
    {
      name: 'Cashfree subscription creation is registered but has no native handler in this branch',
      request: new Request('https://' + productionHost + '/api/billing/subscription', { method: 'POST' }),
      env: {
        CASHFREE_ENV: 'sandbox',
        CASHFREE_CLIENT_ID: 'synthetic-preview-only',
        CASHFREE_CLIENT_SECRET: 'synthetic-preview-only',
        CASHFREE_WEBHOOK_SECRET: 'synthetic-preview-only',
      },
      status: 501,
      body: body => body.code === 'WORKER_ROUTE_NOT_IMPLEMENTED' && body.routeGroup === 'cashfree',
    },
  ];
  const results = [];
  for (const item of cases) {
    try {
      const response = await preview.fetch(item.request, { ...env, ...(item.env || {}) });
      const body = await response.json();
      results.push({
        name: item.name,
        status: response.status,
        passed: response.status === item.status && item.body(body),
      });
    } catch {
      results.push({ name: item.name, status: 0, passed: false });
    }
  }
  const passed = results.filter(item => item.passed).length;
  return Response.json({
    service: 'recruitos-platform-preview-smoke',
    runtime: 'cloudflare-workers',
    status: passed === results.length ? 'passed' : 'failed',
    passed,
    total: results.length,
    results,
    safety: {
      productionSecretsBound: false,
      productionSupabaseAccess: false,
      legacyFallbackDisabled: true,
      upstreamOrigin: 'synthetic.invalid',
      applicationHandlersAttached: false,
    },
  }, {
    status: passed === results.length ? 200 : 500,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/__smoke') {
      if (request.method !== 'GET') {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
        });
      }
      return runSmoke();
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return preview.fetch(request, baseEnv());
    }
    return new Response('Not found.', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  },
  async scheduled(controller, env, ctx) {
    const response = await runSmoke();
    const body = await response.json();
    console.log('RECRUITOS_PREVIEW_SMOKE', JSON.stringify(body));
  },
};
