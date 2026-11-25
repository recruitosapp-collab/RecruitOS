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
import { createWorkerProxyAssertion } from './worker-api/proxyAuth.js'
import { handleAiUsageRoute } from './worker-api/aiUsageRoutes.js'
import { handleCashfreeRoute } from './worker-api/cashfreeRoutes.js'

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
    const configuredApiOrigin = isPreviewHost
      ? env.RECRUITOS_PREVIEW_API_ORIGIN
      : (env.RECRUITOS_DISABLE_LEGACY_API_FALLBACK === 'true'
        ? ''
        : (env.RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN));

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
    if (isNativeSessionRoute && env.RECRUITOS_WORKER_AUTH_ROUTES_ENABLED === 'true' && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID
      && env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID
      && env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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

    if (incomingUrl.pathname.startsWith('/api/platform-admin')
      && env.RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED === 'true'
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        const platformAdmin = createPlatformAdminRepository(repositoryConfig);
        const nativeResponse = await handlePlatformAdminRoute(request, {
          sessions, stores, platformAdmin, currentTenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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
      && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
      try {
        const repositoryConfig = {
          supabaseUrl: env.SUPABASE_URL,
          serviceRoleKey: env.SUPABASE_SECRET_KEY,
          tenantId: env.RECRUITOS_TENANT_ID,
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

    if ((incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) && configuredApiOrigin && !validApiOrigin(configuredApiOrigin)) {
      return Response.json({ error: 'RecruitOS API origin is misconfigured.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if ((incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) && !configuredApiOrigin) {
      return Response.json({
        error: isPreviewHost
          ? 'This RecruitOS preview is not connected to an isolated test API yet. Production API access is intentionally blocked.'
          : 'Legacy API fallback is disabled. This API route must be implemented natively on Cloudflare before production cutover.',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    if (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) {
      const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, configuredApiOrigin);

      try {
        const upstreamRequest = new Request(upstreamUrl, request);
        const proxyHeaders = new Headers(upstreamRequest.headers);
        // Never trust a client-supplied bridge assertion. Only this Worker may add one.
        proxyHeaders.delete('x-recruitos-worker-auth');
        if (env.RECRUITOS_WORKER_PROXY_AUTH_BRIDGE_ENABLED === 'true'
          && env.RECRUITOS_WORKER_PROXY_AUTH_SECRET
          && env.SUPABASE_URL && env.SUPABASE_SECRET_KEY && env.RECRUITOS_TENANT_ID) {
          const repositoryConfig = {
            supabaseUrl: env.SUPABASE_URL,
            serviceRoleKey: env.SUPABASE_SECRET_KEY,
            tenantId: env.RECRUITOS_TENANT_ID,
          };
          if (new TextEncoder().encode(env.RECRUITOS_WORKER_PROXY_AUTH_SECRET).byteLength < 32) {
            return Response.json({ error: 'RecruitOS proxy authentication secret must contain at least 32 bytes.' }, {
              status: 503,
              headers: { 'Cache-Control': 'no-store' },
            });
          }
          let assertion = null;
          try {
            const stores = createTenantStoreRepository(repositoryConfig);
            const sessions = createSessionRepository(repositoryConfig);
            assertion = await createWorkerProxyAssertion(request, {
              sessions, stores, tenantId: env.RECRUITOS_TENANT_ID,
              secret: env.RECRUITOS_WORKER_PROXY_AUTH_SECRET,
            });
          } catch {
            // Preserve legacy-cookie compatibility during a temporary Supabase outage.
          }
          if (assertion) {
            proxyHeaders.set('x-recruitos-worker-auth', assertion);
            const remainingCookies = String(proxyHeaders.get('cookie') || '').split(';')
              .map((part) => part.trim())
              .filter((part) => part && !part.startsWith('recruitos_session='));
            if (remainingCookies.length) proxyHeaders.set('cookie', remainingCookies.join('; '));
            else proxyHeaders.delete('cookie');
          }
        }
        const bridgedRequest = new Request(upstreamRequest, { headers: proxyHeaders });
        const upstreamResponse = await fetch(bridgedRequest);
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
