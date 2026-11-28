import { createTenantStoreRepository } from './worker-api/tenantStore.js'
import { createSessionRepository } from './worker-api/sessionStore.js'
import { handleAuthSessionRoute } from './worker-api/authSessionRoutes.js'
import { createPrivateDocumentRepository } from './worker-api/privateFileStorage.js'
import { handleDocumentRoute } from './worker-api/documentRoutes.js'
import { handleWorkspaceRoute } from './worker-api/workspaceRoutes.js'
import { handleTeamReadRoute } from './worker-api/teamReadRoutes.js'
import { handleSettingsRoute } from './worker-api/settingsRoutes.js'
import { handleBackupRoute } from './worker-api/backupRoutes.js'
import { createBackupIntegrityService } from './worker-api/backupIntegrity.js'
import { createPlatformAdminRepository, handlePlatformAdminRoute } from './worker-api/platformAdminRoutes.js'
import { normalizeTenantId, resolveRequestTenant } from './worker-api/requestTenant.js'
import { resolveEnabledRouteConfig } from './worker-api/routeConfig.js'
import { legacyApiFallbackDisabledResponse } from './worker-api/legacyFallback.js'
import { createAiCreditReservationRepository } from './worker-api/aiCreditRepository.js'
import { createAiEntitlementRepository, createAiConsentRepository, createAiBillingRepository } from './worker-api/aiEntitlementConsentRepository.js'
import { handleAiGenerationRoute } from './worker-api/aiGenerationRoutes.js'
import { createGeminiProvider } from './worker-api/geminiProvider.js'
import { handleAiBillingRoute } from './worker-api/aiBillingRoutes.js'
import { createPublicApiRepository } from './worker-api/publicApiRepository.js'
import { handlePublicApiRoute } from './worker-api/publicApiRoutes.js'
import { deliverDueWebhooks } from './worker-api/webhookDelivery.js'
import { createDataMigrationRepository, purgeExpiredDataMigrationPayloads } from './worker-api/dataMigrationRepository.js'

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
    if (incomingUrl.pathname === '/api/edge-health' || incomingUrl.pathname === '/api/health') {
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

  
async function platformReadiness(env, tenantId) {
  const checks = {
    worker: true,
    supabase: false,
    tenant: false,
    workspaceStores: false,
    memberships: false,
    sessions: false,
    platformAdmins: false,
    platformAdminAudit: false,
  };
  let origin;
  try { origin = new URL(String(env.SUPABASE_URL || '').trim()); } catch {
    return { ready: false, checks };
  }
  const secret = String(env.SUPABASE_SECRET_KEY || '').trim();
  if (origin.protocol !== 'https:' || origin.username || origin.password
    || origin.pathname !== '/' || origin.search || origin.hash
    || !secret || !normalizeTenantId(tenantId)) {
    return { ready: false, checks };
  }

  const headers = {
    apikey: secret,
    Authorization: 'Bearer ' + secret,
    Accept: 'application/json',
  };
  async function checkTable(table, select, scoped = true) {
    const url = new URL('/rest/v1/' + table, origin);
    url.searchParams.set('select', select);
    if (scoped) url.searchParams.set('tenant_id', 'eq.' + tenantId);
    url.searchParams.set('limit', '0');
    const response = await fetch(url, { method: 'GET', headers });
    if (!response.ok) return false;
    const rows = await response.json().catch(() => null);
    return Array.isArray(rows);
  }

  try {
    const agencyUrl = new URL('/rest/v1/agencies', origin);
    agencyUrl.searchParams.set('select', 'id');
    agencyUrl.searchParams.set('id', 'eq.' + tenantId);
    agencyUrl.searchParams.set('limit', '2');
    const agencyResponse = await fetch(agencyUrl, { method: 'GET', headers });
    if (!agencyResponse.ok) return { ready: false, checks };
    const agencies = await agencyResponse.json();
    if (!Array.isArray(agencies) || agencies.length !== 1
      || String(agencies[0]?.id || '').toLowerCase() !== String(tenantId).toLowerCase()) {
      return { ready: false, checks };
    }
    checks.supabase = true;
    checks.tenant = true;

    const [workspaceStores, memberships, sessions, platformAdmins, platformAdminAudit] = await Promise.all([
      checkTable('workspace_stores', 'tenant_id'),
      checkTable('workspace_memberships', 'tenant_id'),
      checkTable('recruitos_sessions', 'tenant_id'),
      checkTable('platform_admins', 'email', false),
      checkTable('platform_admin_audit_events', 'id', false),
    ]);
    checks.workspaceStores = workspaceStores;
    checks.memberships = memberships;
    checks.sessions = sessions;
    checks.platformAdmins = platformAdmins;
    checks.platformAdminAudit = platformAdminAudit;
    return { ready: Object.values(checks).every(Boolean), checks };
  } catch {
    return { ready: false, checks };
  }
}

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

    const isPublicApiPath = incomingUrl.pathname === '/api/v1' || incomingUrl.pathname.startsWith('/api/v1/')
      || incomingUrl.pathname === '/api/integrations' || incomingUrl.pathname.startsWith('/api/integrations/');
    if (isPublicApiPath && env.RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED !== 'true') {
      return Response.json({
        error: 'The RecruitOS public API is not enabled in this Worker environment.',
        code: 'PUBLIC_API_ROUTES_DISABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }
    if (isPublicApiPath && routeConfig?.group === 'public-api') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const repository = createPublicApiRepository({
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
        });
        const isDataMigrationPath = incomingUrl.pathname === '/api/integrations/data-migration'
          || incomingUrl.pathname.startsWith('/api/integrations/data-migration/');
        let dataMigration = null;
        if (isDataMigrationPath && env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED === 'true') {
          const documentEncryptionKey = env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY;
          dataMigration = {
            tenantId: runtimeTenantId,
            isPreview: isPreviewHost,
            sessions,
            stores,
            repository: createDataMigrationRepository({
              ...repositoryConfig,
              encryptionKey: documentEncryptionKey,
            }),
            files: createPrivateDocumentRepository({
              ...repositoryConfig,
              encryptionKey: documentEncryptionKey,
              bucket: env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents',
            }),
            backupIntegrity: createBackupIntegrityService({
              signingKey: env.RECRUITOS_BACKUP_SIGNING_KEY,
              cryptoImpl: globalThis.crypto,
            }),
            now: () => Date.now(),
          };
        }
        const nativeResponse = await handlePublicApiRoute(request, {
          tenantId: runtimeTenantId,
          runtimeTenantId,
          isPreview: isPreviewHost,
          sessions,
          stores,
          repository,
          dataMigration,
          createStoresForTenant: (tenantId) => createTenantStoreRepository({ ...repositoryConfig, tenantId }),
          env,
          cryptoImpl: globalThis.crypto,
          now: () => Date.now(),
        });
        return nativeResponse || Response.json({ error: 'RecruitOS integration route was not found.' }, {
          status: 404,
          headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'RecruitOS public API service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api/platform-readiness') {
      if (request.method !== 'GET') {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: { 'Allow': 'GET', 'Cache-Control': 'no-store' },
        });
      }
      const readiness = await platformReadiness(env, runtimeTenantId);
      return Response.json({
        service: 'recruitos-platform-api',
        runtime: 'cloudflare-workers',
        status: readiness.ready ? 'ready' : 'not-ready',
        checks: readiness.checks,
        ...(readiness.ready ? {} : { code: 'PLATFORM_READINESS_NOT_READY' }),
      }, {
        status: readiness.ready ? 200 : 503,
        headers: { 'Cache-Control': 'no-store' },
      });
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

    if ((incomingUrl.pathname === '/api/roles' || incomingUrl.pathname.startsWith('/api/roles/') || (incomingUrl.pathname === '/api/users' || incomingUrl.pathname.startsWith('/api/users/')) || incomingUrl.pathname === '/api/audit')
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

    if ((incomingUrl.pathname === '/api/platform-admin' || incomingUrl.pathname.startsWith('/api/platform-admin/'))
      && env.RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED === 'true') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const platformAdmin = createPlatformAdminRepository({
          ...repositoryConfig,
          adminEmails: env.RECRUITOS_PLATFORM_ADMIN_EMAILS || '',
        });
        const nativeResponse = await handlePlatformAdminRoute(request, {
          sessions,
          stores,
          platformAdmin,
          currentTenantId: runtimeTenantId,
        });
        if (nativeResponse) return nativeResponse;
        return Response.json({
          error: 'Platform-admin route did not produce a Worker response.',
          code: 'PLATFORM_ADMIN_ROUTE_UNHANDLED',
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      } catch {
        return Response.json({ error: 'RecruitOS platform-admin service is not configured correctly.' }, {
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

    if (routeConfig?.group === 'ai-generation') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const credits = createAiCreditReservationRepository(repositoryConfig);
        const entitlements = createAiEntitlementRepository(repositoryConfig);
        const consent = createAiConsentRepository(repositoryConfig);
        const provider = createGeminiProvider({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL || 'gemini-2.5-flash' });
        const nativeResponse = await handleAiGenerationRoute(request, { sessions, stores, credits, entitlements, consent, provider });
        if (nativeResponse) return nativeResponse;
        return Response.json({ error: 'AI generation route did not produce a Worker response.', code: 'AI_GENERATION_ROUTE_UNHANDLED' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'RecruitOS Worker AI generation is not configured correctly.' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (routeConfig?.group === 'ai-billing' || routeConfig?.group === 'ai-usage') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const billing = createAiBillingRepository(repositoryConfig);
        const nativeResponse = await handleAiBillingRoute(request, { sessions, stores, billing });
        if (nativeResponse) return nativeResponse;
        return Response.json({ error: 'AI billing route did not produce a Worker response.', code: 'AI_BILLING_ROUTE_UNHANDLED' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'RecruitOS Worker AI billing is not configured correctly.' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (routeConfig?.group === 'billing-read') {
      if (incomingUrl.pathname === '/api/billing/subscription') {
        return Response.json({
          error: request.method === 'POST'
            ? 'Subscription mutations require the durable Worker billing lifecycle.'
            : 'Subscription reads require the durable Worker billing lifecycle.',
          code: request.method === 'POST' ? 'SUBSCRIPTION_MUTATIONS_NOT_READY' : 'SUBSCRIPTION_READ_NOT_READY',
        }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
      }
      return Response.json({
        error: 'This billing route has no Worker-native handler yet.',
        code: 'WORKER_ROUTE_NOT_IMPLEMENTED',
        routeGroup: routeConfig.group,
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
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

    if (routeConfig) {
      return Response.json({
        error: 'This API route is enabled for the Worker but has no matching native handler.',
        code: 'WORKER_ROUTE_NOT_IMPLEMENTED',
        routeGroup: routeConfig.group,
      }, {
        status: 501,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    const fallbackDisabled = legacyApiFallbackDisabledResponse(request, env);
    if (fallbackDisabled) return fallbackDisabled;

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
  async scheduled(controller, env, ctx) {
    const tasks = [];
    if (controller?.cron === '0 * * * *'
      && env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) {
      tasks.push(purgeExpiredDataMigrationPayloads({
        supabaseUrl: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SECRET_KEY,
        limit: 100,
      }).then((result) => {
        console.info('[RecruitOS data migration retention]', {
          deletedChunks: Number(result?.deletedChunks) || 0,
          expiredJobs: Number(result?.expiredJobs) || 0,
        });
      }).catch((error) => {
        console.warn('[RecruitOS data migration retention]', { status: Number(error?.status) || null });
      }));
    }

    const deliveryEnvironment = String(env.RECRUITOS_WEBHOOK_DELIVERY_ENVIRONMENT || '').trim().toLowerCase();
    if (controller?.cron === '* * * * *'
      && env.RECRUITOS_WEBHOOK_DELIVERY_ENABLED === 'true'
      && ['production', 'preview'].includes(deliveryEnvironment)
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY) {
      tasks.push((async () => {
        const repository = createPublicApiRepository({
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
        });
        await deliverDueWebhooks({
          repository,
          encryptionKey: env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY,
          environment: deliveryEnvironment,
          limit: 20,
        });
      })().catch(() => {
        console.warn('[RecruitOS webhook dispatcher]', { code: 'WEBHOOK_DELIVERY_BATCH_FAILED' });
      }));
    }

    if (!tasks.length) return;
    const task = Promise.all(tasks);
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(task);
    else await task;
  },
};
