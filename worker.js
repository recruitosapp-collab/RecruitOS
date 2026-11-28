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
import { handleAiGenerationRoute, handleAiModelsRoute, handleAiResumeExtractionRoute } from './worker-api/aiGenerationRoutes.js'
import { createGeminiProvider } from './worker-api/geminiProvider.js'
import { createCashfreeBillingRepository } from './worker-api/cashfreeBillingRepository.js'
import { createCashfreeSandboxProvider } from './worker-api/cashfreeSandboxProvider.js'
import { handleBillingLifecycleRoute } from './worker-api/billingLifecycleRoutes.js'
import { handleAiCreditRefundRoute } from './worker-api/aiCreditRefundRoutes.js'
import { handleAiCreditAdjustmentRoute } from './worker-api/aiCreditAdjustmentRoutes.js'
import { createDataMigrationRepository, purgeExpiredDataMigrationPayloads } from './worker-api/dataMigrationRepository.js'
import { handleDataMigrationRoute } from './worker-api/dataMigrationRoutes.js'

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
    const isCashfreeWebhook = incomingUrl.pathname === '/api/billing/cashfree/webhook';
    const isBillingSubscription = incomingUrl.pathname === '/api/billing/subscription';
    const isAiCreditRefund = incomingUrl.pathname === '/api/billing/ai-credits/refund';
    const isDataMigrationRoute = incomingUrl.pathname === '/api/data-migration' || incomingUrl.pathname.startsWith('/api/data-migration/');
    const isAiBillingRoute = incomingUrl.pathname === '/api/ai' || incomingUrl.pathname.startsWith('/api/ai/')
      || incomingUrl.pathname === '/api/billing' || incomingUrl.pathname.startsWith('/api/billing/');

    if (isCashfreeWebhook && isPreviewHost) {
      return Response.json({ error: 'Cashfree webhooks are not accepted on Preview Workers.', code: 'CASHFREE_WEBHOOK_PREVIEW_DISABLED' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (isCashfreeWebhook && request.headers.has('x-recruitos-tenant-id')) {
      return Response.json({ error: 'Payment webhooks resolve tenant identity from the verified durable order.', code: 'TENANT_SELECTOR_NOT_ALLOWED' }, {
        status: 400, headers: { 'Cache-Control': 'no-store' },
      });
    }
    if ((isCashfreeWebhook || isAiCreditRefund) && request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed.' }, {
        status: 405, headers: { 'Allow': 'POST', 'Cache-Control': 'no-store' },
      });
    }
    if (isBillingSubscription && !['GET', 'POST'].includes(request.method)) {
      return Response.json({ error: 'Method not allowed.' }, {
        status: 405, headers: { 'Allow': 'GET, POST', 'Cache-Control': 'no-store' },
      });
    }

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

    const tenantResolution = isCashfreeWebhook
      ? { ok: true, tenantId: null, source: 'verified-cashfree-order' }
      : resolveRequestTenant({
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


    if ((incomingUrl.pathname === '/api/ai/generate' || incomingUrl.pathname === '/api/ai/models')
      && env.RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED === 'true') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const provider = createGeminiProvider({
          apiKey: env.GEMINI_API_KEY,
          model: env.GEMINI_MODEL || 'gemini-2.5-flash',
        });
        let nativeResponse;
        if (incomingUrl.pathname === '/api/ai/models') {
          nativeResponse = await handleAiModelsRoute(request, {
            sessions, stores, provider,
            capabilities: { resumeTextExtraction: env.RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED === 'true' },
          });
        } else {
          const credits = createAiCreditReservationRepository(repositoryConfig);
          nativeResponse = await handleAiGenerationRoute(request, {
            sessions,
            stores,
            credits,
            consent: credits,
            entitlements: credits,
            provider,
          });
        }
        if (nativeResponse) return nativeResponse;
        return Response.json({
          error: 'Worker AI route did not produce a response.',
          code: 'AI_WORKER_ROUTE_UNHANDLED',
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      } catch {
        return Response.json({ error: 'RecruitOS Worker AI service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api/ai/extract-resume'
      && env.RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED === 'true') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleAiResumeExtractionRoute(request, { sessions, stores });
        if (nativeResponse) return nativeResponse;
        return Response.json({ error: 'Worker resume extraction route did not produce a response.', code: 'AI_RESUME_EXTRACTION_ROUTE_UNHANDLED' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'RecruitOS Worker resume extraction service is not configured correctly.' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (routeConfig?.group === 'billing-lifecycle' || routeConfig?.group === 'cashfree-webhook' || routeConfig?.group === 'billing-read') {
      try {
        // Cashfree webhooks are tenantless until their signature is verified and
        // the durable order-intent RPC resolves the authoritative tenant.
        const tenantId = isCashfreeWebhook ? null : runtimeTenantId;
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          ...(tenantId ? { tenantId } : {}),
        };
        const billing = createCashfreeBillingRepository({ ...repositoryConfig, tenantId });
        const provider = createCashfreeSandboxProvider({ env });
        const sessions = isCashfreeWebhook ? undefined : createSessionRepository(repositoryConfig);
        const stores = isCashfreeWebhook ? undefined : createTenantStoreRepository(repositoryConfig);
        const nativeResponse = await handleBillingLifecycleRoute(request, {
          sessions, stores, billing, provider, env,
          aiCreditAdjustmentEnabled: env.RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED === 'true',
        });
        if (nativeResponse) return nativeResponse;
        return Response.json({ error: 'Worker billing route did not produce a response.', code: 'BILLING_WORKER_ROUTE_UNHANDLED' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'RecruitOS Worker billing service is not configured correctly.' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (routeConfig?.group === 'ai-credit-refund') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const credits = createAiCreditReservationRepository(repositoryConfig);
        const nativeResponse = await handleAiCreditRefundRoute(request, { sessions, stores, credits });
        if (nativeResponse) return nativeResponse;
        return Response.json({ error: 'Worker AI refund route did not produce a response.', code: 'AI_REFUND_WORKER_ROUTE_UNHANDLED' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      } catch {
        return Response.json({ error: 'RecruitOS Worker AI refund service is not configured correctly.' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (routeConfig?.group === 'ai-credit-adjustment') {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const credits = createAiCreditReservationRepository(repositoryConfig);
        const nativeResponse = await handleAiCreditAdjustmentRoute(request, { sessions, stores, credits });
        if (nativeResponse) return nativeResponse;
        return Response.json({
          error: 'Worker AI credit adjustment route did not produce a response.',
          code: 'AI_CREDIT_ADJUSTMENT_WORKER_ROUTE_UNHANDLED',
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      } catch {
        return Response.json({ error: 'RecruitOS Worker AI credit adjustment service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    // Billing lifecycle, Cashfree webhooks and owner-approved AI credit operations must    // Billing lifecycle, Cashfree webhooks and owner-approved AI refunds must
    // never fall through to the legacy Render API, even while their flags are off.
    if (isAiBillingRoute && !routeConfig) {
      return Response.json({ error: 'Worker-native AI/billing route is not enabled.', code: 'WORKER_AI_BILLING_ROUTE_DISABLED' }, {
        status: 503, headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (isDataMigrationRoute && env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED === 'true') {
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !runtimeTenantId || !env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY || !env.RECRUITOS_BACKUP_SIGNING_KEY) {
        return Response.json({ error: 'RecruitOS data migration service is not configured correctly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
      try {
        const repositoryConfig = { supabaseUrl: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SECRET_KEY, tenantId: runtimeTenantId };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const files = createPrivateDocumentRepository({ ...repositoryConfig, encryptionKey: env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY, bucket: env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents' });
        const repository = createDataMigrationRepository({ ...repositoryConfig, encryptionKey: env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY });
        const backupIntegrity = createBackupIntegrityService({ signingKey: env.RECRUITOS_BACKUP_SIGNING_KEY });
        const nativeResponse = await handleDataMigrationRoute(request, { sessions, stores, repository, files, tenantId: runtimeTenantId, isPreview: isPreviewHost, backupIntegrity });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS data migration service is not configured correctly.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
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

    if (isDataMigrationRoute && env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED !== 'true') {
      return Response.json({ error: 'Worker-native data migration is not enabled.', code: 'CLOUDFLARE_ROUTE_NOT_IMPLEMENTED' }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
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
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return;
    const task = purgeExpiredDataMigrationPayloads({
      supabaseUrl: env.SUPABASE_URL,
      serviceRoleKey: env.SUPABASE_SECRET_KEY,
      limit: 100,
    }).then((result) => {
      console.info('[RecruitOS data migration retention]', {
        deletedChunks: Number(result?.deletedChunks) || 0,
        expiredJobs: Number(result?.expiredJobs) || 0,
      });
    }).catch((error) => {
      console.error('[RecruitOS data migration retention] failed', {
        status: Number(error?.status) || null,
      });
    });
    if (ctx?.waitUntil) ctx.waitUntil(task);
    else await task;
  },
};
