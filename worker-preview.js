import { normalizeTenantId, resolveRequestTenant } from './worker-api/requestTenant.js';
import { resolveEnabledRouteConfig } from './worker-api/routeConfig.js';
import { isApiRequestPath, legacyApiFallbackDisabledResponse } from './worker-api/legacyFallback.js';

const PRODUCTION_HOST = 'recruitos.recruitos-app.workers.dev';

function isPreviewHost(hostname) {
  return hostname.endsWith('.recruitos-app.workers.dev') && hostname !== PRODUCTION_HOST;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/edge-health' || url.pathname === '/api/health') {
      if (request.method !== 'GET') {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
        });
      }
      return Response.json({
        service: 'recruitos-platform-preview',
        runtime: 'cloudflare-workers',
        status: 'ok',
        mode: 'isolated-route-contract-smoke',
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const previewHost = isPreviewHost(url.hostname);
    const productionTenantId = normalizeTenantId(env.RECRUITOS_TENANT_ID);
    const previewTenantId = normalizeTenantId(env.RECRUITOS_PREVIEW_TENANT_ID);
    if (previewHost && (!productionTenantId || !previewTenantId || productionTenantId === previewTenantId)) {
      return Response.json({
        error: 'Preview tenant configuration is missing, invalid, or not isolated from production.',
        code: 'PREVIEW_TENANT_NOT_ISOLATED',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const tenantResolution = resolveRequestTenant({
      request,
      env,
      isPreview: previewHost,
      previewTenantId: env.RECRUITOS_PREVIEW_TENANT_ID,
      productionTenantId: env.RECRUITOS_TENANT_ID,
    });
    if (!tenantResolution.ok) {
      return Response.json({ error: tenantResolution.error, code: tenantResolution.code }, {
        status: tenantResolution.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const routeConfig = resolveEnabledRouteConfig({
      pathname: url.pathname,
      method: request.method,
      env,
      tenantId: tenantResolution.tenantId,
      isPreview: previewHost,
    });
    if (routeConfig && !routeConfig.ready) {
      return Response.json({
        error: 'The enabled Cloudflare API route is missing or has invalid runtime configuration.',
        code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE',
        routeGroup: routeConfig.group,
        missingBindings: routeConfig.missingBindings,
        invalidBindings: routeConfig.invalidBindings,
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    if (routeConfig) {
      return Response.json({
        error: 'This preview verifies routing contracts only; application handlers are not attached.',
        code: 'WORKER_ROUTE_NOT_IMPLEMENTED',
        routeGroup: routeConfig.group,
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }

    const fallbackDisabled = legacyApiFallbackDisabledResponse(request, env);
    if (fallbackDisabled) return fallbackDisabled;
    if (isApiRequestPath(url.pathname)) {
      return Response.json({ error: 'Preview API route is not registered.', code: 'PREVIEW_ROUTE_NOT_REGISTERED' }, {
        status: 501,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    return Response.json({ error: 'Not found.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  },
};
