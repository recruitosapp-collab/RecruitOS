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
import { createPlatformAdminRepository } from './worker-api/platformAdminStore.js'
import { handlePlatformAdminRoute } from './worker-api/platformAdminRoutes.js'
import { handleAiUsageRoute } from './worker-api/aiUsageRoutes.js'
import { handleCashfreeRoute } from './worker-api/cashfreeRoutes.js'
import { createInvitationRepository, handleInvitationRoute } from './worker-api/invitationRoutes.js'

const PRODUCTION_HOST = 'recruitos.recruitos-app.workers.dev';
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isValidTenantId(value) {
  return UUID_PATTERN.test(String(value || '').trim());
}

function isValidProjectOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:'
      && !url.username
      && !url.password
      && url.pathname === '/'
      && !url.search
      && !url.hash;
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
    // A tenant selector is only a routing hint: every protected route must still
    // validate the session in that tenant's own durable session store.
    const tenantCookie = String(request.headers.get('cookie') || '').split(';').map((part) => part.trim()).find((part) => part.startsWith('recruitos_tenant_id='));
    let selectedTenantId = '';
    try { selectedTenantId = tenantCookie ? decodeURIComponent(tenantCookie.slice('recruitos_tenant_id='.length)) : ''; } catch {}
    const validTenantCookie = isValidTenantId(selectedTenantId);
    const configuredTenantId = String((isPreviewHost
      ? env.RECRUITOS_PREVIEW_TENANT_ID
      : env.RECRUITOS_TENANT_ID) || '').trim();
    // Preview defaults to its isolated tenant; production defaults to its configured
    // tenant. A valid tenant cookie is only a selector: each protected route must still
    // validate the session in that tenant's own durable session store.
    const runtimeTenantId = validTenantCookie ? selectedTenantId : configuredTenantId;

    // Non-secret diagnostics for Preview configuration. This endpoint is
    // deliberately unavailable on production and never returns secret values.
    if (isPreviewHost && incomingUrl.pathname === '/api/edge-config-health') {
      if (request.method !== 'GET') {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: { 'Allow': 'GET', 'Cache-Control': 'no-store' },
        });
      }
      const tenantSource = validTenantCookie
        ? 'cookie'
        : isValidTenantId(configuredTenantId)
          ? 'preview'
          : configuredTenantId
            ? 'invalid-preview'
            : 'missing';
      return Response.json({
        runtime: 'cloudflare-workers',
        isPreview: true,
        tenantConfigured: isValidTenantId(runtimeTenantId),
        tenantSource,
        supabaseUrlConfigured: Boolean(String(env.SUPABASE_URL || '').trim()),
        supabaseUrlValid: isValidProjectOrigin(env.SUPABASE_URL),
        supabaseSecretConfigured: Boolean(String(env.SUPABASE_SECRET_KEY || '').trim()),
        authRoutesEnabled: env.RECRUITOS_WORKER_AUTH_ROUTES_ENABLED === 'true',
        workspaceRoutesEnabled: env.RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED === 'true',
        teamRoutesEnabled: env.RECRUITOS_WORKER_TEAM_ROUTES_ENABLED === 'true',
        settingsRoutesEnabled: env.RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED === 'true',
        legacyFallbackDisabled: env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK === 'true',
      }, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (incomingUrl.pathname === '/api/health') {
      if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, {
        status: 405, headers: { 'Allow': 'GET', 'Cache-Control': 'no-store' },
      });
      return Response.json({ status: 'ok', service: 'recruitos-edge-api', runtime: 'cloudflare-workers' }, {
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    // Legacy AI API endpoints are intentionally retired: prompts are sent from the browser
    // directly to Ollama on the user's computer, and only usage metadata reaches this Worker.
    if (incomingUrl.pathname === '/api/ai/models' || incomingUrl.pathname === '/api/ai/generate') {
      return Response.json({ error: 'AI inference is local to your browser. Update RecruitOS and use the AI Assistant module.', code: 'LOCAL_AI_ONLY' }, {
        status: 410, headers: { 'Cache-Control': 'no-store' },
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
        const nativeResponse = await handleAuthSessionRoute(request, { sessions, stores, setupToken: env.RECRUITOS_SETUP_TOKEN || '' });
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

    if ((incomingUrl.pathname === '/api/backup' || incomingUrl.pathname === '/api/backup/restore')
      && env.RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED === 'true'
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
        const nativeResponse = await handleBackupRoute(request, { sessions, stores, files });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS backup service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api/ai/usage'
      && env.RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleAiUsageRoute(request, { sessions, stores });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS AI usage service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    const isTeamInvitationRoute = incomingUrl.pathname.startsWith('/api/team/invitations');
    const isAgencyInvitationRoute = incomingUrl.pathname.startsWith('/api/platform-admin/agencies/invitations');
    if (((isTeamInvitationRoute && env.RECRUITOS_WORKER_TEAM_ROUTES_ENABLED === 'true')
      || (isAgencyInvitationRoute && env.RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED === 'true'))
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = { supabaseUrl: env.SUPABASE_URL, serviceRoleKey: env.SUPABASE_SECRET_KEY, tenantId: runtimeTenantId };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const platformAdmin = createPlatformAdminRepository(repositoryConfig);
        const invitations = createInvitationRepository(repositoryConfig);
        const nativeResponse = await handleInvitationRoute(request, {
          sessions, stores, platformAdmin, repository: invitations, tenantId: runtimeTenantId,
          createTenantStores: (tenantId) => createTenantStoreRepository({ ...repositoryConfig, tenantId }),
          createTenantSessions: (tenantId) => createSessionRepository({ ...repositoryConfig, tenantId }),
        });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS invitation service is not configured correctly.' }, {
          status: 503, headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname.startsWith('/api/platform-admin')
      && env.RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const platformAdmin = createPlatformAdminRepository(repositoryConfig);
        const nativeResponse = await handlePlatformAdminRoute(request, {
          sessions, stores, platformAdmin, currentTenantId: runtimeTenantId,
        });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS platform administration is not configured correctly.' }, {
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

    if ((incomingUrl.pathname === '/api/billing/cashfree/webhook' || (incomingUrl.pathname === '/api/billing/subscription' && request.method === 'POST'))
      && env.RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && runtimeTenantId) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: runtimeTenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const nativeResponse = await handleCashfreeRoute(request, { sessions, stores, env });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS Cashfree service is not configured correctly.' }, {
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
        const nativeResponse = await handleBillingReadRoute(request, {
          sessions, stores,
          checkoutAvailable: env.RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED === 'true'
            && Boolean(env.CASHFREE_CLIENT_ID && env.CASHFREE_CLIENT_SECRET),
          checkoutMode: env.CASHFREE_ENV === 'production' ? 'production' : 'sandbox',
        });
        if (nativeResponse) return nativeResponse;
      } catch {
        return Response.json({ error: 'RecruitOS billing service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) {
      return Response.json({
        error: 'This API endpoint has not been migrated to the Cloudflare Worker yet.',
        code: 'CLOUDFLARE_ROUTE_NOT_IMPLEMENTED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }

    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404 || request.method !== 'GET' || incomingUrl.pathname.includes('.')) return assetResponse;
    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  },
};
