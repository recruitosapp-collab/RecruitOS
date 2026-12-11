import { createTenantStoreRepository } from './worker-api/tenantStore.js'
import { createSessionRepository } from './worker-api/sessionStore.js'
import { handleAuthSessionRoute } from './worker-api/authSessionRoutes.js'
import { createPrivateDocumentRepository } from './worker-api/privateFileStorage.js'
import { handleDocumentRoute } from './worker-api/documentRoutes.js'
import { handleWorkspaceRoute } from './worker-api/workspaceRoutes.js'
import { handleTeamReadRoute } from './worker-api/teamReadRoutes.js'
import { handleSettingsRoute } from './worker-api/settingsRoutes.js'
import { handleBillingReadRoute } from './worker-api/billingReadRoutes.js'
import { handleBackupRoute } from './worker-api/backupRoutes.js'
import { createBackupIntegrityService } from './worker-api/backupIntegrity.js'
import { normalizeTenantId, resolveRequestTenant } from './worker-api/requestTenant.js'
import { resolveEnabledRouteConfig } from './worker-api/routeConfig.js'

const PRODUCTION_HOST = 'recruitos.recruitos-app.workers.dev';
const PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com';

function validApiOrigin(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol)
      && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);

    // This endpoint reports only the Cloudflare Worker runtime. It deliberately
    // does not proxy to the legacy API, so it cannot mask an upstream outage.
    if (incomingUrl.pathname === '/api/edge-health') {
      if (request.method !== 'GET') {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: { 'Allow': 'GET', 'Cache-Control': 'no-store' },
        });
      }
      return Response.json({
        service: 'recruitos-edge-api',
        runtime: 'cloudflare-workers',
        status: 'ok',
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    const isPreviewHost = incomingUrl.hostname.endsWith('.recruitos-app.workers.dev') && incomingUrl.hostname !== PRODUCTION_HOST;
    const rawPreviewTenantId = String(env.RECRUITOS_PREVIEW_TENANT_ID || '').trim();
    const rawProductionTenantId = String(env.RECRUITOS_TENANT_ID || '').trim();
    const normalizedPreviewTenantId = normalizeTenantId(rawPreviewTenantId);
    const normalizedProductionTenantId = normalizeTenantId(rawProductionTenantId);
    const previewTenantStatus = !rawProductionTenantId
      ? 'missing-production-tenant'
      : !normalizedProductionTenantId
        ? 'invalid-production-tenant'
        : !rawPreviewTenantId
          ? 'missing-preview-tenant'
          : !normalizedPreviewTenantId
            ? 'invalid-preview-tenant'
            : normalizedPreviewTenantId === normalizedProductionTenantId
              ? 'production-tenant-collision'
              : 'preview';
    const previewTenantIsolated = previewTenantStatus === 'preview';
    if (isPreviewHost && !previewTenantIsolated
      && (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/'))) {
      return Response.json({
        error: 'Preview tenant configuration is missing, invalid, or not isolated from production.',
        code: 'PREVIEW_TENANT_NOT_ISOLATED',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    const tenantResolution = resolveRequestTenant({
      request,
      env,
      isPreview: isPreviewHost,
      previewTenantId: rawPreviewTenantId,
      productionTenantId: rawProductionTenantId,
    });
    if (!tenantResolution.ok) {
      return Response.json({ error: tenantResolution.error, code: tenantResolution.code }, {
        status: tenantResolution.status,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    // The selector is an untrusted hint only. Each repository is scoped to this
    // tenant, and every protected route still verifies the durable session there.
    const runtimeTenantId = tenantResolution.tenantId;

    const configuredApiOrigin = isPreviewHost
      ? env.RECRUITOS_PREVIEW_API_ORIGIN
      : (env.RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN);

    const routeConfig = resolveEnabledRouteConfig({
      pathname: incomingUrl.pathname,
      method: request.method,
      env,
      tenantId: runtimeTenantId,
      isPreview: isPreviewHost,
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

    const isNativeSessionRoute = (incomingUrl.pathname === '/api/auth/setup' && request.method === 'POST')
      || (incomingUrl.pathname === '/api/auth/login' && request.method === 'POST')
      || (incomingUrl.pathname === '/api/auth/setup-status' && request.method === 'GET')
      || (incomingUrl.pathname === '/api/auth/session' && request.method === 'GET')
      || (incomingUrl.pathname === '/api/auth/logout' && request.method === 'POST');
    if (isNativeSessionRoute && env.RECRUITOS_WORKER_AUTH_ROUTES_ENABLED === 'true' && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleAuthSessionRoute(request, { sessions, stores, tenantId: runtimeTenantId, setupToken: env.RECRUITOS_SETUP_TOKEN || '' });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS authentication service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname.startsWith('/api/documents')
      && env.RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId
      && env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const files = createPrivateDocumentRepository({
          ...repositoryConfig,
          bucket: env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents',
          encryptionKey: env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY,
        });
        const nativeResponse = await handleDocumentRoute(request, { sessions, stores, files });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS document service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api/workspace'
      && env.RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleWorkspaceRoute(request, { sessions, stores });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS workspace service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if ((incomingUrl.pathname === '/api/roles' || incomingUrl.pathname.startsWith('/api/roles/') || (incomingUrl.pathname === '/api/users' || incomingUrl.pathname.startsWith('/api/users/')) || (incomingUrl.pathname === '/api/audit' && request.method === 'GET'))
      && env.RECRUITOS_WORKER_TEAM_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleTeamReadRoute(request, { sessions, stores });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS team service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api/settings'
      && env.RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleSettingsRoute(request, { sessions, stores });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS settings service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if ((incomingUrl.pathname === '/api/billing/entitlements' || incomingUrl.pathname === '/api/billing/subscription' || (incomingUrl.pathname === '/api/billing/ai-ledger' && request.method === 'GET'))
      && env.RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleBillingReadRoute(request, { sessions, stores });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS billing service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if ((incomingUrl.pathname === '/api/backup' || incomingUrl.pathname === '/api/backup/restore')
      && env.RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED === 'true') {
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !runtimeTenantId || !env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY || !env.RECRUITOS_BACKUP_SIGNING_KEY) {
        return Response.json({ error: 'RecruitOS backup service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const files = createPrivateDocumentRepository({
          ...repositoryConfig,
          encryptionKey: env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY,
          bucket: env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents',
        });
        const backupIntegrity = createBackupIntegrityService({ signingKey: env.RECRUITOS_BACKUP_SIGNING_KEY });
        const nativeResponse = await handleBackupRoute(request, {
          sessions, stores, files, tenantId: runtimeTenantId, backupIntegrity,
        });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS backup service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if ((incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) && configuredApiOrigin && !validApiOrigin(configuredApiOrigin)) {
      return Response.json({ error: 'RecruitOS API origin is misconfigured.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if ((incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) && !configuredApiOrigin) {
      return Response.json({
        error: 'This RecruitOS preview is not connected to an isolated test API yet. Production API access is intentionally blocked.',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    if (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) {
      const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, configuredApiOrigin);

      try {
        const upstreamRequest = new Request(upstreamUrl, request);
        const upstreamResponse = await fetch(upstreamRequest);
        if (upstreamResponse.status === 429 || upstreamResponse.status >= 500) {
          console.warn('[RecruitOS API upstream response]', {
            status: upstreamResponse.status,
            path: incomingUrl.pathname,
            retryAfter: upstreamResponse.headers.get('retry-after') || null,
            cfRay: request.headers.get('cf-ray') || null,
            upstreamRequestId: upstreamResponse.headers.get('x-request-id') || null,
          });
        }
        if ([204, 205, 304].includes(upstreamResponse.status)) return upstreamResponse;
        const upstreamBody = await upstreamResponse.clone().text().catch(() => '');
        try { JSON.parse(upstreamBody); return upstreamResponse; } catch {}
        const retryAfter = upstreamResponse.headers.get('retry-after');
        const status = upstreamResponse.ok ? 502 : upstreamResponse.status;
        const error = upstreamResponse.status === 429
          ? `RecruitOS API is rate-limited. ${retryAfter ? `Retry in ${retryAfter} seconds.` : 'Please wait and retry.'}`
          : `RecruitOS API returned a non-JSON response (HTTP ${upstreamResponse.status}).`;
        return Response.json({ error }, {
          status,
          headers: {
            'Cache-Control': 'no-store',
            ...(retryAfter ? { 'Retry-After': retryAfter } : {}),
            ...(upstreamResponse.headers.get('x-request-id') ? { 'X-Request-Id': upstreamResponse.headers.get('x-request-id') } : {}),
          },
        });
      } catch {
        return Response.json(
          { error: 'RecruitOS API is temporarily unavailable.' },
          { status: 502, headers: { 'Cache-Control': 'no-store' } },
        );
      }
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404 || request.method !== 'GET' || incomingUrl.pathname.includes('.')) return assetResponse;
    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  },
};
