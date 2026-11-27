import { resolveEnabledRouteConfig } from './worker-api/routeConfig.js';
import { legacyApiFallbackDisabledResponse } from './worker-api/legacyFallback.js';

const tenantId = '9d2aa51c-c29c-4602-8d2c-60a19c482218';
const baseEnv = {
  RECRUITOS_TENANT_ID: tenantId,
  RECRUITOS_DISABLE_LEGACY_API_FALLBACK: 'true',
};

const scenarios = [
  { name: 'auth login unsupported GET', path: '/api/auth/login', method: 'GET', flags: { RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true' }, expectedGroup: 'auth', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
  { name: 'audit unsupported POST', path: '/api/audit', method: 'POST', flags: { RECRUITOS_WORKER_TEAM_ROUTES_ENABLED: 'true' }, expectedGroup: 'team', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
  { name: 'AI generation unsupported GET', path: '/api/ai/generate', method: 'GET', flags: { RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED: 'true' }, expectedGroup: 'ai-generation', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
  { name: 'Cashfree subscription unsupported GET', path: '/api/billing/subscription', method: 'GET', flags: { RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true' }, expectedGroup: 'cashfree', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
  { name: 'GET subscription billing-read precedence', path: '/api/billing/subscription', method: 'GET', flags: { RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true', RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' }, expectedGroup: 'billing-read', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
  { name: 'POST subscription Cashfree precedence', path: '/api/billing/subscription', method: 'POST', flags: { RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED: 'true', RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED: 'true' }, expectedGroup: 'cashfree', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
  { name: 'unknown auth route global no-legacy guard', path: '/api/auth/recovery', method: 'POST', flags: { RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true' }, expectedGroup: null, expectedCode: 'WORKER_LEGACY_API_FALLBACK_DISABLED', expectedStatus: 501 },
  { name: 'enabled route missing Supabase binding', path: '/api/auth/login', method: 'GET', flags: { RECRUITOS_WORKER_AUTH_ROUTES_ENABLED: 'true' }, expectedGroup: 'auth', expectedCode: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', expectedStatus: 503 },
];

async function evaluateScenario(scenario) {
  const env = { ...baseEnv, ...scenario.flags };
  const route = resolveEnabledRouteConfig({ pathname: scenario.path, method: scenario.method, env, tenantId });
  if (route && !route.ready) {
    return { name: scenario.name, group: route.group, code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE', status: 503, missingBindings: route.missingBindings, upstreamCalls: 0 };
  }
  if (route) {
    return { name: scenario.name, group: route.group, code: 'WORKER_ROUTE_NOT_IMPLEMENTED', status: 501, missingBindings: [], upstreamCalls: 0 };
  }
  const fallback = legacyApiFallbackDisabledResponse(
    new Request('https://preview.recruitos-app.workers.dev' + scenario.path, { method: scenario.method }),
    env,
  );
  const body = fallback ? await fallback.json() : null;
  return { name: scenario.name, group: null, code: body?.code || 'UNGUARDED', status: fallback?.status || 0, missingBindings: [], upstreamCalls: 0 };
}

async function runSmoke() {
  const results = [];
  for (const scenario of scenarios) results.push(await evaluateScenario(scenario));
  const passed = results.filter((result, index) => (
    result.group === scenarios[index].expectedGroup
    && result.code === scenarios[index].expectedCode
    && result.status === scenarios[index].expectedStatus
    && result.upstreamCalls === 0
  )).length;
  return {
    service: 'recruitos-route-method-smoke',
    runtime: 'cloudflare-workers',
    status: passed === scenarios.length ? 'ok' : 'failed',
    passed,
    failed: scenarios.length - passed,
    upstreamCalls: 0,
    scenarios: results,
  };
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/__smoke') {
      return Response.json({ error: 'Not found.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
    }
    if (request.method !== 'GET') {
      return Response.json({ error: 'Method not allowed.' }, {
        status: 405,
        headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
      });
    }
    return Response.json(await runSmoke(), { headers: { 'Cache-Control': 'no-store' } });
  },
  async scheduled(controller, env, context) {
    const result = await runSmoke();
    console.log('[RECRUITOS_ROUTE_METHOD_SMOKE]', JSON.stringify(result));
    return result;
  },
};
