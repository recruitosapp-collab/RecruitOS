import { createTenantStoreRepository } from './worker-api/tenantStore.js'
import { createSessionRepository } from './worker-api/sessionStore.js'
import { handleAuthSessionRoute } from './worker-api/authSessionRoutes.js'
import { createPrivateDocumentRepository } from './worker-api/privateFileStorage.js'
import { createBackupIntegrityService } from './worker-api/backupIntegrity.js'
import { handleBackupRoute } from './worker-api/backupRoutes.js'
import { handleBackupRestoreRoute } from './worker-api/backupRestoreRoutes.js'
import { handleDataMigrationRoute } from './worker-api/dataMigrationRoutes.js'
import { createDataMigrationRepository } from './worker-api/dataMigrationRepository.js'
import { handleDocumentRoute } from './worker-api/documentRoutes.js'
import { handleWorkspaceRoute } from './worker-api/workspaceRoutes.js'
import { handleTeamReadRoute } from './worker-api/teamReadRoutes.js'
import { handleSettingsRoute } from './worker-api/settingsRoutes.js'
import { createPlatformAdminRepository } from './worker-api/platformAdminRepository.js'
import { handlePlatformAdminRoute } from './worker-api/platformAdminRoutes.js'
import { isApiRequestPath, legacyApiFallbackDisabledResponse } from './worker-api/legacyFallback.js'
import { resolveEnabledRouteConfig } from './worker-api/routeConfig.js'
import { resolveRequestTenant } from './worker-api/requestTenant.js'
import { createPublicApiRepository } from './worker-api/publicApiRepository.js'
import { handlePublicApiRoute } from './worker-api/publicApiRoutes.js'
import { createAiCreditReservationRepository } from './worker-api/aiCreditRepository.js'
import { handleAiGenerationRoute } from './worker-api/aiGenerationRoutes.js'
import { createGeminiProvider } from './worker-api/geminiProvider.js'
import { createCashfreeBillingRepository } from './worker-api/cashfreeBillingRepository.js'
import { createCashfreeSandboxProvider } from './worker-api/cashfreeSandboxProvider.js'
import { handleCashfreeBillingRoute } from './worker-api/cashfreeBillingRoutes.js'
import { handleBillingReadRoute } from './worker-api/billingReadRoutes.js'
import { buildPreviewDiagnostics } from './worker-api/previewDiagnostics.js'
import { previewDatabaseIsolationStatus } from './worker-api/previewDatabaseIsolation.js'
import { isPreviewDeployment } from './worker-api/deploymentEnvironment.js'
import { hasPreviewApiOriginCollision, sameUrlOrigin, validApiOrigin } from './worker-api/apiOriginPolicy.js'

function previewBindingCollision(env) {
  const productionApiOrigin = env.RECRUITOS_API_ORIGIN || '';
  if (hasPreviewApiOriginCollision(env.RECRUITOS_PREVIEW_API_ORIGIN, productionApiOrigin)) {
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
  if (env.RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY && env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY
    && env.RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY === env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY) {
    return 'PREVIEW_WEBHOOK_KEY_COLLISION';
  }
  if (env.RECRUITOS_PREVIEW_GEMINI_API_KEY && env.GEMINI_API_KEY
    && env.RECRUITOS_PREVIEW_GEMINI_API_KEY === env.GEMINI_API_KEY) {
    return 'PREVIEW_GEMINI_KEY_COLLISION';
  }
  // Preview must never inherit Production Cashfree credentials, even when
  // the Production account is configured for sandbox testing.
  if (env.CASHFREE_ENV || env.CASHFREE_CLIENT_ID || env.CASHFREE_CLIENT_SECRET || env.CASHFREE_WEBHOOK_SECRET) {
    return 'PREVIEW_PRODUCTION_CASHFREE_BINDINGS_PRESENT';
  }
  if (env.SUPABASE_URL || env.SUPABASE_SECRET_KEY
    || env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY || env.RECRUITOS_SETUP_TOKEN
    || env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY || env.RECRUITOS_BACKUP_SIGNING_KEY || env.GEMINI_API_KEY
    || env.CASHFREE_ENV || env.CASHFREE_CLIENT_ID || env.CASHFREE_CLIENT_SECRET || env.CASHFREE_WEBHOOK_SECRET) {
    return 'PREVIEW_PRODUCTION_BINDINGS_PRESENT';
  }
  return '';
}

export default {
  async fetch(request, env) {
    const incomingUrl = new URL(request.url);
    const isApiPath = isApiRequestPath(incomingUrl.pathname);

    // Treat encoded, case-variant and repeated-separator API prefixes as API
    // requests, then reject them before either the legacy proxy or SPA assets.
    // This prevents malformed API paths from being served as a successful HTML page.
    const apiPrefix = incomingUrl.pathname.split('/')[1] || '';
    if (isApiPath && (
      apiPrefix !== 'api'
      || incomingUrl.pathname.includes('//')
      || /%[0-9a-f]{2}/i.test(incomingUrl.pathname)
    )) {
      return Response.json({ error: 'API path must use its canonical encoding.' }, {
        status: 404,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const isPreviewHost = isPreviewDeployment({
      hostname: incomingUrl.hostname,
      deploymentEnvironment: env.RECRUITOS_DEPLOYMENT_ENVIRONMENT,
    });
    const previewDatabaseIsolation = isPreviewHost
      ? previewDatabaseIsolationStatus({
        previewSupabaseUrl: env.RECRUITOS_PREVIEW_SUPABASE_URL,
        productionSupabaseUrl: env.RECRUITOS_PREVIEW_PRODUCTION_SUPABASE_URL,
      })
      : { ready: true, code: null };

    if (isPreviewHost && incomingUrl.pathname === '/api/edge-config-health') {
      if (request.method !== 'GET') {
        return Response.json({ error: 'Method not allowed.' }, {
          status: 405,
          headers: { 'Allow': 'GET', 'Cache-Control': 'no-store' },
        });
      }
      return Response.json(buildPreviewDiagnostics(
        env,
        incomingUrl.origin,
        previewBindingCollision(env) || (previewDatabaseIsolation.ready ? '' : previewDatabaseIsolation.code),
        env.RECRUITOS_API_ORIGIN || '',
      ), { headers: { 'Cache-Control': 'no-store' } });
    }

    if (isPreviewHost) {
      const isolationError = previewBindingCollision(env);
      if (isolationError) {
        return Response.json({
          error: 'Preview must not use Production API, tenant, Supabase, document-encryption, setup, webhook-encryption or Gemini credentials.',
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

    const routeConfig = resolveEnabledRouteConfig({
      pathname: incomingUrl.pathname,
      method: request.method,
      env,
      isPreview: isPreviewHost,
    });

    const configuredWorkerHealthRoute = incomingUrl.pathname === '/api/health'
      && routeConfig?.group === 'health'
      && routeConfig.enabled;
    // Keep the static Preview UI and liveness/config diagnostics available, but
    // block every other API path until a distinct Production database reference
    // proves that Preview is not pointed at the shared Production project.
    if (isPreviewHost && !previewDatabaseIsolation.ready && isApiPath && !configuredWorkerHealthRoute) {
      return Response.json({
        error: 'Preview database isolation is not proven. Tenant-backed API access is blocked.',
        code: 'PREVIEW_DATABASE_ISOLATION_NOT_PROVEN',
        reason: previewDatabaseIsolation.code,
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    if (routeConfig?.group === 'data-migration' && !routeConfig.enabled) {
      return Response.json({
        error: 'RecruitOS Data Migration Worker routes are disabled.',
        code: 'DATA_MIGRATION_ROUTES_DISABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }
    if (routeConfig?.group === 'ai-generation' && !routeConfig.enabled) {
      return Response.json({
        error: 'RecruitOS Gemini Worker routes are disabled.',
        code: 'GEMINI_ROUTES_DISABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }
    if (routeConfig?.group === 'local-ai-compat' && !routeConfig.enabled) {
      return Response.json({
        error: 'Local Ollama cannot run inside a Cloudflare Worker or reach your device. Use the separately consented Gemini job-description flow, or run RecruitOS with a local backend and Ollama.',
        code: 'LOCAL_AI_PROVIDER_UNAVAILABLE',
        provider: 'local-ollama',
        edgeRuntime: true,
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
    if (routeConfig?.group === 'cashfree-billing' && !routeConfig.enabled) {
      return Response.json({
        error: 'RecruitOS Cashfree sandbox Worker routes are disabled.',
        code: 'CASHFREE_ROUTES_DISABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }
    if (routeConfig?.group === 'public-api' && !routeConfig.enabled) {
      return Response.json({
        error: 'Public API v1 and integration-management routes are Worker-only and are not enabled on this deployment.',
        code: 'WORKER_PUBLIC_API_NOT_ENABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }
    if (routeConfig?.group === 'billing-read' && !routeConfig.enabled && request.method === 'POST') {
      return Response.json({
        error: 'RecruitOS owner-authorized billing mutation routes are disabled.',
        code: 'BILLING_MUTATION_ROUTES_DISABLED',
      }, { status: 501, headers: { 'Cache-Control': 'no-store' } });
    }

    if (routeConfig) {
      if (routeConfig.group === 'health') {
        if (!routeConfig.ready) {
          return Response.json({
            error: 'The enabled Worker API route is missing required runtime configuration.',
            code: 'WORKER_ROUTE_CONFIGURATION_INCOMPLETE',
            routeGroup: routeConfig.group,
            missingBindings: routeConfig.missingBindings,
            invalidBindings: routeConfig.invalidBindings,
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
          missingBindings: routeConfig.missingBindings,
          invalidBindings: routeConfig.invalidBindings,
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
        webhookEncryptionKey: env.RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY || '',
        webhookAllowedHosts: env.RECRUITOS_PREVIEW_WEBHOOK_ALLOWED_HOSTS || '',
        geminiApiKey: env.RECRUITOS_PREVIEW_GEMINI_API_KEY || '',
        geminiModel: env.RECRUITOS_PREVIEW_GEMINI_MODEL || 'gemini-2.5-flash',
        cashfreeMode: env.RECRUITOS_PREVIEW_CASHFREE_ENV || '',
        cashfreeClientId: env.RECRUITOS_PREVIEW_CASHFREE_CLIENT_ID || '',
        cashfreeClientSecret: env.RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET || '',
        cashfreeWebhookSecret: env.RECRUITOS_PREVIEW_CASHFREE_WEBHOOK_SECRET || '',
        cashfreeApiVersion: env.RECRUITOS_PREVIEW_CASHFREE_API_VERSION || '2025-01-01',
      } : {
        supabaseUrl: env.SUPABASE_URL,
        serviceRoleKey: env.SUPABASE_SECRET_KEY,
        documentEncryptionKey: env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY,
        backupSigningKey: env.RECRUITOS_BACKUP_SIGNING_KEY,
        setupToken: env.RECRUITOS_SETUP_TOKEN || '',
        privateDocumentsBucket: env.RECRUITOS_PRIVATE_DOCUMENTS_BUCKET || 'recruitos-private-documents',
        webhookEncryptionKey: env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY || '',
        webhookAllowedHosts: env.RECRUITOS_WEBHOOK_ALLOWED_HOSTS || '',
        geminiApiKey: env.GEMINI_API_KEY || '',
        geminiModel: env.GEMINI_MODEL || 'gemini-2.5-flash',
        cashfreeMode: env.CASHFREE_ENV || '',
        cashfreeClientId: env.CASHFREE_CLIENT_ID || '',
        cashfreeClientSecret: env.CASHFREE_CLIENT_SECRET || '',
        cashfreeWebhookSecret: env.CASHFREE_WEBHOOK_SECRET || '',
        cashfreeApiVersion: env.CASHFREE_API_VERSION || '2025-01-01',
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
          case 'settings':
            nativeResponse = await handleSettingsRoute(request, { sessions, stores });
            break;
          case 'platform-admin': {
            const repository = createPlatformAdminRepository(repositoryConfig);
            nativeResponse = await handlePlatformAdminRoute(request, { sessions, stores, repository });
            break;
          }
          case 'ai-generation': {
            const credits = createAiCreditReservationRepository(repositoryConfig);
            const provider = createGeminiProvider({
              apiKey: runtimeBindings.geminiApiKey,
              model: runtimeBindings.geminiModel,
            });
            nativeResponse = await handleAiGenerationRoute(request, {
              sessions,
              stores,
              credits,
              consent: credits,
              entitlements: credits,
              provider,
            });
            break;
          }
          case 'local-ai-compat': {
            const credits = createAiCreditReservationRepository(repositoryConfig);
            nativeResponse = await handleAiGenerationRoute(request, {
              sessions,
              stores,
              credits,
            });
            break;
          }
          case 'billing-read': {
              const aiCredits = createAiCreditReservationRepository(repositoryConfig);
              const provider = createCashfreeSandboxProvider({
                mode: runtimeBindings.cashfreeMode,
                clientId: runtimeBindings.cashfreeClientId,
                clientSecret: runtimeBindings.cashfreeClientSecret,
                webhookSecret: runtimeBindings.cashfreeWebhookSecret,
                apiVersion: runtimeBindings.cashfreeApiVersion,
              });
              nativeResponse = await handleBillingReadRoute(request, {
                sessions,
                stores,
                aiCredits,
                provider,
                cryptoImpl: globalThis.crypto,
                now: () => Date.now(),
              });
              break;
            }
            case 'cashfree-billing': {
            const repository = createCashfreeBillingRepository(repositoryConfig);
            const provider = createCashfreeSandboxProvider({
              mode: runtimeBindings.cashfreeMode,
              clientId: runtimeBindings.cashfreeClientId,
              clientSecret: runtimeBindings.cashfreeClientSecret,
              webhookSecret: runtimeBindings.cashfreeWebhookSecret,
              apiVersion: runtimeBindings.cashfreeApiVersion,
            });
            nativeResponse = await handleCashfreeBillingRoute(request, {
              sessions,
              stores,
              repository,
              provider,
              tenantId: tenantResolution.tenantId,
              now: () => Date.now(),
            });
            break;
          }
          case 'backup-read': {
            const files = createPrivateDocumentRepository({
              ...repositoryConfig,
              bucket: runtimeBindings.privateDocumentsBucket,
              encryptionKey: runtimeBindings.documentEncryptionKey,
            });
            const backupIntegrity = createBackupIntegrityService({
              signingKey: runtimeBindings.backupSigningKey,
            });
            if (new URL(request.url).pathname === '/api/backup/restore') {
              nativeResponse = await handleBackupRestoreRoute(request, {
                sessions, stores, files, backupIntegrity,
                tenantId: tenantResolution.tenantId,
                now: () => Date.now(),
              });
            } else {
              const aiCredits = createAiCreditReservationRepository(repositoryConfig);
              nativeResponse = await handleBackupRoute(request, {
                sessions, stores, files, aiCredits, backupIntegrity,
                tenantId: tenantResolution.tenantId,
                now: () => Date.now(),
              });
            }
            break;
          }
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
          case 'public-api': {
            const repository = createPublicApiRepository({
              supabaseUrl: runtimeBindings.supabaseUrl,
              serviceRoleKey: runtimeBindings.serviceRoleKey,
            });
            const publicApiEnv = {
              ...env,
              RECRUITOS_WEBHOOK_ENCRYPTION_KEY: runtimeBindings.webhookEncryptionKey,
              RECRUITOS_WEBHOOK_ALLOWED_HOSTS: runtimeBindings.webhookAllowedHosts,
            };
            nativeResponse = await handlePublicApiRoute(request, {
              tenantId: tenantResolution.tenantId,
              runtimeTenantId: tenantResolution.tenantId,
              isPreview: isPreviewHost,
              sessions,
              stores,
              repository,
              createStoresForTenant: (tenantId) => createTenantStoreRepository({ ...repositoryConfig, tenantId }),
              env: publicApiEnv,
              cryptoImpl: globalThis.crypto,
              now: () => Date.now(),
            });
            break;
          }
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

    // The legacy fallback is retained only as an explicitly configured rollback
    // path. Never infer a production origin or silently default to Render.
    const configuredApiOrigin = isPreviewHost
      ? env.RECRUITOS_PREVIEW_API_ORIGIN
      : env.RECRUITOS_API_ORIGIN;
    const allowedApiHost = isPreviewHost
      ? env.RECRUITOS_PREVIEW_API_ORIGIN_ALLOWED_HOST
      : env.RECRUITOS_API_ORIGIN_ALLOWED_HOST;

    if (isApiPath && configuredApiOrigin && !validApiOrigin(configuredApiOrigin, allowedApiHost)) {
      return Response.json({ error: 'RecruitOS API origin is misconfigured.' }, {
        status: 503,
        headers: { 'Cache-Control': 'no-store' },
      });
    }

    if (isApiPath && !configuredApiOrigin) {
      return Response.json({
        error: 'This RecruitOS deployment has no explicitly configured API origin. Legacy API proxying is blocked.',
        code: 'LEGACY_API_ORIGIN_MISSING',
      }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }

    let previewTenantId = '';
    if (isPreviewHost && isApiPath) {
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

    if (isApiPath) {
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
};
