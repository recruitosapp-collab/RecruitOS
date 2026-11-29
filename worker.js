import { createTenantStoreRepository } from './worker-api/tenantStore.js'
import { createSessionRepository } from './worker-api/sessionStore.js'
import { handleAuthSessionRoute } from './worker-api/authSessionRoutes.js'
import { createPrivateDocumentRepository } from './worker-api/privateFileStorage.js'
import { createDataMigrationRepository, purgeExpiredDataMigrationPayloads } from './worker-api/dataMigrationRepository.js'
import { handleDataMigrationRoute } from './worker-api/dataMigrationRoutes.js'
import { createBackupIntegrityService } from './worker-api/backupIntegrity.js'
import { handleDocumentRoute } from './worker-api/documentRoutes.js'
import { handleWorkspaceRoute } from './worker-api/workspaceRoutes.js'
import { handleTeamReadRoute } from './worker-api/teamReadRoutes.js'
import { handleSettingsRoute } from './worker-api/settingsRoutes.js'
import { legacyApiFallbackDisabledResponse, normalizedPathCandidates } from './worker-api/legacyFallback.js'
import { resolveEnabledRouteConfig } from './worker-api/routeConfig.js'
import { resolveRequestTenant } from './worker-api/requestTenant.js'

const PRODUCTION_HOST = 'recruitos.recruitos-app.workers.dev';
const PRODUCTION_API_ORIGIN = 'https://recruitos-api.onrender.com';

function validApiOrigin(value, allowedHost) {
  try {
    const url = new URL(value);
    const expectedHost = String(allowedHost || '').trim().toLowerCase();
    return url.protocol === 'https:'
      && Boolean(expectedHost)
      && url.hostname.toLowerCase() === expectedHost
      && !url.port
      && !url.username && !url.password
      && url.pathname === '/' && !url.search && !url.hash;
  } catch {
    return false;
  }
}

function sameUrlOrigin(left, right) {
  try { return new URL(left).origin === new URL(right).origin; } catch { return false; }
}

function previewBindingCollision(env) {
  const productionApiOrigin = env.RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN;
  if (env.RECRUITOS_PREVIEW_API_ORIGIN
    && sameUrlOrigin(env.RECRUITOS_PREVIEW_API_ORIGIN, productionApiOrigin)) {
    return 'PREVIEW_API_ORIGIN_COLLISION';
  }

  const previewTenantId = String(env.RECRUITOS_PREVIEW_TENANT_ID || '').trim().toLowerCase();
  const productionTenantId = String(env.RECRUITOS_TENANT_ID || '').trim().toLowerCase();
  if (previewTenantId && productionTenantId && previewTenantId === productionTenantId) {
    return 'TENANT_BINDING_COLLISION';
  }
  if (env.RECRUITOS_PREVIEW_SUPABASE_URL && env.SUPABASE_URL
    && sameUrlOrigin(env.RECRUITOS_PREVIEW_SUPABASE_URL, env.SUPABASE_URL)) {
    return 'PREVIEW_SUPABASE_PROJECT_COLLISION';
  }
  if (env.RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY && env.SUPABASE_SECRET_KEY
    && env.RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY === env.SUPABASE_SECRET_KEY) {
    return 'PREVIEW_SUPABASE_SECRET_COLLISION';
  }
  if (env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY && env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY
    && env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY === env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY) {
    return 'PREVIEW_DOCUMENT_KEY_COLLISION';
  }
  if (env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY && env.RECRUITOS_BACKUP_SIGNING_KEY
    && env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY === env.RECRUITOS_BACKUP_SIGNING_KEY) {
    return 'PREVIEW_BACKUP_SIGNING_KEY_COLLISION';
  }
  if (env.RECRUITOS_PREVIEW_SETUP_TOKEN && env.RECRUITOS_SETUP_TOKEN
    && env.RECRUITOS_PREVIEW_SETUP_TOKEN === env.RECRUITOS_SETUP_TOKEN) {
    return 'PREVIEW_SETUP_TOKEN_COLLISION';
  }
  if (env.SUPABASE_URL || env.SUPABASE_SECRET_KEY
    || env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY || env.RECRUITOS_BACKUP_SIGNING_KEY || env.RECRUITOS_SETUP_TOKEN) {
    return 'PREVIEW_PRODUCTION_BINDINGS_PRESENT';
  }
  return '';
}

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const isPreviewHost = incomingUrl.hostname.endsWith('.recruitos-app.workers.dev')
      && incomingUrl.hostname !== PRODUCTION_HOST;

    if (isPreviewHost) {
      const isolationError = previewBindingCollision(env);
      if (isolationError) {
        return Response.json({
          error: 'Preview must not use the production API origin, tenant, Supabase, document-encryption or setup credentials.',
          code: isolationError,
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }
    }

    // This Worker-only endpoint reports edge execution. /api/health has a
    // separate opt-in native handler that mirrors Node's Origin and configured
    // x-tenant-id checks; until its flag/bindings are ready, it stays Node-backed.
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

    const dataMigrationRoot = '/api/integrations/data-migration';
    const isDataMigrationPath = normalizedPathCandidates(incomingUrl.pathname)
      .some((path) => path === dataMigrationRoot || path.startsWith(dataMigrationRoot + '/'));
    if (isDataMigrationPath && env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED !== 'true') {
      return Response.json({
        error: 'RecruitOS Data Migration Worker routes are disabled.',
        code: 'DATA_MIGRATION_ROUTES_DISABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }

    const routeConfig = resolveEnabledRouteConfig({
      pathname: incomingUrl.pathname,
      method: request.method,
      env,
      isPreview: isPreviewHost,
    });
    if (isDataMigrationPath && routeConfig?.group !== 'data-migration') {
      return Response.json({
        error: 'RecruitOS Data Migration route registration is incomplete.',
        code: 'DATA_MIGRATION_ROUTE_REGISTRATION_INCOMPLETE',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    if (routeConfig) {
      if (routeConfig.group === 'health') {
        if (!routeConfig.ready) {
          return Response.json({
            error: 'The enabled Worker API route is missing required runtime configuration.',
            code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE',
            routeGroup: routeConfig.group,
          }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
        }

        // Node validates Origin and the configured process tenant before route
        // matching. Preserve that order even for unsupported health methods.
        const allowedOriginsValue = isPreviewHost
          ? env.RECRUITOS_PREVIEW_ALLOWED_ORIGINS
          : env.RECRUITOS_ALLOWED_ORIGINS;
        const allowedOrigins = new Set(String(allowedOriginsValue).split(','));
        const origin = request.headers.get('origin');
        if (origin && !allowedOrigins.has(origin)) {
          return Response.json({ error: 'Origin is not allowed.' }, {
            status: 403,
            headers: { 'Cache-Control': 'no-store' },
          });
        }

        const configuredTenantId = String((isPreviewHost
          ? env.RECRUITOS_PREVIEW_TENANT_ID
          : env.RECRUITOS_TENANT_ID) || '').trim();
        const requestedTenantId = String(request.headers.get('x-tenant-id') || '').trim();
        if (requestedTenantId && requestedTenantId !== configuredTenantId) {
          return Response.json({ error: 'Tenant context cannot be changed by the client.' }, {
            status: 403,
            headers: { 'Cache-Control': 'no-store' },
          });
        }

        if (!routeConfig.pathSupported || !routeConfig.methodAllowed) {
          return Response.json({ error: 'Not found.' }, {
            status: 404,
            headers: { 'Cache-Control': 'no-store' },
          });
        }
        return Response.json({ status: 'ok' }, {
          headers: {
            'Cache-Control': 'no-store',
            // Distinguishes the native Worker handler from a successful Node/Render fallback.
            'X-RecruitOS-API-Runtime': 'cloudflare-worker',
          },
        });
      }

      // Validate the requested path and method before revealing whether the
      // backing store is configured. Malformed paths stay 404 and unsupported
      // methods stay 405 even when native runtime bindings are incomplete.
      if (!routeConfig.pathSupported) {
        return Response.json({ error: 'Not found.' }, {
          status: 404,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
      if (!routeConfig.methodAllowed) {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: {
            Allow: routeConfig.allowedMethods.join(', '),
            'Cache-Control': 'no-store',
          },
        });
      }
      if (!routeConfig.ready) {
        return Response.json({
          error: 'The enabled Worker API route is missing required runtime configuration.',
          code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE',
          routeGroup: routeConfig.group,
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }

      const tenantResolution = resolveRequestTenant({
        request,
        env,
        isPreview: isPreviewHost,
        previewTenantId: env.RECRUITOS_PREVIEW_TENANT_ID,
        productionTenantId: env.RECRUITOS_TENANT_ID,
      });
      if (!tenantResolution.ok) {
        return Response.json({ error: tenantResolution.error, code: tenantResolution.code }, {
          status: tenantResolution.status,
          headers: { 'Cache-Control': 'no-store' },
        });
      }

      const runtimeBindings = isPreviewHost ? {
        supabaseUrl: env.RECRUITOS_PREVIEW_SUPABASE_URL,
        serviceRoleKey: env.RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY,
        documentEncryptionKey: env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY,
        backupSigningKey: env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY,
        setupToken: env.RECRUITOS_PREVIEW_SETUP_TOKEN || '',
        privateDocumentsBucket: env.RECRUITOS_PREVIEW_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents',
      } : {
        supabaseUrl: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SECRET_KEY,
        documentEncryptionKey: env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY,
        backupSigningKey: env.RECRUITOS_BACKUP_SIGNING_KEY,
        setupToken: env.RECRUITOS_SETUP_TOKEN || '',
        privateDocumentsBucket: env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents',
      };

      try {
        const repositoryConfig = {
          supabaseUrl: runtimeBindings.supabaseUrl,
          serviceRoleKey: runtimeBindings.serviceRoleKey,
          tenantId: tenantResolution.tenantId,
        };
        const stores = createTenantStoreRepository(repositoryConfig);
        const sessions = createSessionRepository(repositoryConfig);
        let nativeResponse = null;

        switch (routeConfig.group) {
          case 'auth-session':
            nativeResponse = await handleAuthSessionRoute(request, {
              sessions,
              stores,
              setupToken: runtimeBindings.setupToken,
            });
            break;
          case 'documents': {
            const files = createPrivateDocumentRepository({
              ...repositoryConfig,
              bucket: runtimeBindings.privateDocumentsBucket,
              encryptionKey: runtimeBindings.documentEncryptionKey,
            });
            nativeResponse = await handleDocumentRoute(request, { sessions, stores, files });
            break;
          }
          case 'workspace':
            nativeResponse = await handleWorkspaceRoute(request, { sessions, stores });
            break;
          case 'team':
            nativeResponse = await handleTeamReadRoute(request, { sessions, stores });
            break;
          case 'data-migration': {
            const repository = createDataMigrationRepository({
              ...repositoryConfig,
              encryptionKey: runtimeBindings.documentEncryptionKey,
            });
            const files = createPrivateDocumentRepository({
              ...repositoryConfig,
              bucket: runtimeBindings.privateDocumentsBucket,
              encryptionKey: runtimeBindings.documentEncryptionKey,
            });
            const backupIntegrity = createBackupIntegrityService({
              signingKey: runtimeBindings.backupSigningKey,
            });
            nativeResponse = await handleDataMigrationRoute(request, {
              sessions,
              stores,
              repository,
              files,
              backupIntegrity,
              tenantId: tenantResolution.tenantId,
              isPreview: isPreviewHost,
            });
            break;
          }
          case 'settings':
            nativeResponse = await handleSettingsRoute(request, { sessions, stores });
            break;
          default:
            return Response.json({
              error: 'This Worker route family has no registered handler.',
              code: 'WORKER_ROUTE_HANDLER_MISSING',
            }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
        }

        // routeConfig has already accepted the exact path and method. A handler
        // that fails to return a Response is an implementation gap, not permission
        // to run a second Node/Render handler for the same request.
        if (nativeResponse instanceof Response) return nativeResponse;
        return Response.json({
          error: 'The registered Worker route did not produce a response.',
          code: 'WORKER_ROUTE_HANDLER_UNAVAILABLE',
          routeGroup: routeConfig.group,
        }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
      } catch {
        const serviceName = routeConfig.group === 'auth-session'
          ? 'authentication'
          : routeConfig.group;
        return Response.json({ error: 'RecruitOS ' + serviceName + ' service is not configured correctly.' }, {
          status: 503,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    const fallbackDisabledResponse = legacyApiFallbackDisabledResponse(request, env);
    if (fallbackDisabledResponse) return fallbackDisabledResponse;

    const configuredApiOrigin = isPreviewHost
      ? env.RECRUITOS_PREVIEW_API_ORIGIN
      : (env.RECRUITOS_API_ORIGIN || PRODUCTION_API_ORIGIN);
    const allowedApiHost = isPreviewHost
      ? env.RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST
      : (env.RECRUITOS_API_ORIGIN_ALLOWED_HOST || new URL(PRODUCTION_API_ORIGIN).hostname);

    if ((incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) && configuredApiOrigin && !validApiOrigin(configuredApiOrigin, allowedApiHost)) {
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

    let previewTenantId = '';
    if (isPreviewHost && (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/'))) {
      previewTenantId = String(env.RECRUITOS_PREVIEW_TENANT_ID || '').trim();
      if (!previewTenantId) {
        return Response.json({
          error: 'This RecruitOS preview has no isolated tenant binding; API proxying is blocked.',
          code: 'PREVIEW_TENANT_BINDING_MISSING',
        }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
      }

      const requestedTenantId = String(request.headers.get('x-tenant-id') || '').trim();
      if (requestedTenantId && requestedTenantId !== previewTenantId) {
        return Response.json({ error: 'Tenant context cannot be changed by the client.' }, {
          status: 403,
          headers: { 'Cache-Control': 'no-store' },
        });
      }
    }

    if (incomingUrl.pathname === '/api' || incomingUrl.pathname.startsWith('/api/')) {
      const upstreamUrl = new URL(incomingUrl.pathname + incomingUrl.search, configuredApiOrigin);

      try {
        const upstreamRequest = new Request(upstreamUrl, request);
        let forwardedRequest = upstreamRequest;
        if (isPreviewHost) {
          const headers = new Headers(upstreamRequest.headers);
          headers.set('x-tenant-id', previewTenantId);
          forwardedRequest = new Request(upstreamRequest, { headers });
        }
        const upstreamResponse = await fetch(forwardedRequest);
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

    if (!env.ASSETS || typeof env.ASSETS.fetch !== 'function') {
      return Response.json({ error: 'RecruitOS static assets are not configured.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const assetResponse = await env.ASSETS.fetch(request);
    if (assetResponse.status !== 404 || request.method !== 'GET' || incomingUrl.pathname.includes('.')) return assetResponse;
    return env.ASSETS.fetch(new Request(new URL('/index.html', request.url), request));
  },
  async scheduled(controller, env, ctx) {
    if (controller?.cron !== '0 * * * *'
      || env.RECRUITOS_DATA_MIGRATION_RETENTION_ENABLED !== 'true'
      || env.RECRUITOS_DATA_MIGRATION_RETENTION_ENVIRONMENT !== 'production'
      || !env.RECRUITOS_TENANT_ID
      || !env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY
      || env.RECRUITOS_PREVIEW_TENANT_ID
      || env.RECRUITOS_PREVIEW_API_ORIGIN
      || env.RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST
      || env.RECRUITOS_PREVIEW_SUPABASE_URL
      || env.RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY
      || env.RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY
      || env.RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY
      || env.RECRUITOS_PREVIEW_SETUP_TOKEN) return;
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
      console.warn('[RecruitOS data migration retention]', {
        status: Number(error?.status) || null,
      });
    });
    if (ctx?.waitUntil) ctx.waitUntil(task);
    else await task;
  },
};
