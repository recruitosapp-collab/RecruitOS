import { normalizedPathCandidates } from './legacyFallback.js';

const PRODUCTION_BINDINGS = Object.freeze([
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'RECRUITOS_TENANT_ID',
]);

const PREVIEW_BINDINGS = Object.freeze([
  'RECRUITOS_PREVIEW_SUPABASE_URL',
  'RECRUITOS_PREVIEW_SUPABASE_SECRET_KEY',
  'RECRUITOS_PREVIEW_TENANT_ID',
]);

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validBase64Key(value) {
  const encoded = String(value || '').trim();
  // A canonical 32-byte base64 value is 43 alphabet characters plus one
  // padding character; the final alphabet character must have zero pad bits.
  return /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(encoded);
}

function isFamilyPath(path, root) {
  return path === root || path.startsWith(root + '/');
}

function healthMethods(path) {
  return path === '/api/health' ? ['GET'] : null;
}

function authMethods(path) {
  const methods = {
    '/api/auth/setup': ['POST'],
    '/api/auth/login': ['POST'],
    '/api/auth/setup-status': ['GET'],
    '/api/auth/session': ['GET'],
    '/api/auth/logout': ['POST'],
  };
  return methods[path] || null;
}

function documentMethods(path) {
  if (path === '/api/documents') return ['GET', 'PUT', 'POST'];

  const prefix = '/api/documents/';
  if (!path.startsWith(prefix)) return null;
  const rest = path.slice(prefix.length);
  if (!rest || rest.includes('//')) return null;

  if (rest.endsWith('/retention')) {
    const id = rest.slice(0, rest.length - '/retention'.length);
    return id && !id.includes('/') ? ['PATCH'] : null;
  }
  return !rest.includes('/') ? ['DELETE'] : null;
}

function teamMethods(path) {
  if (path === '/api/audit') return ['GET'];
  if (path === '/api/roles' || path === '/api/users') return ['GET', 'POST'];

  for (const root of ['/api/roles', '/api/users']) {
    if (isFamilyPath(path, root)) {
      const id = path.slice(root.length + 1);
      return /^[\w-]+$/.test(id) ? ['PATCH', 'DELETE'] : null;
    }
  }
  return null;
}

function dataMigrationMethods(path) {
  const jobs = '/api/integrations/data-migration/jobs';
  if (path === jobs) return ['GET', 'POST'];
  const prefix = jobs + '/';
  if (!path.startsWith(prefix)) return null;
  const match = /^([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\/(events|errors|chunks|preview|commit|download|cancel))?$/i.exec(path.slice(prefix.length));
  if (!match || (match[2] && match[2] !== match[2].toLowerCase())) return null;
  switch (match[2] || '') {
    case 'events':
    case 'errors':
    case 'download':
      return ['GET'];
    case 'chunks':
    case 'preview':
    case 'commit':
    case 'cancel':
      return ['POST'];
    default:
      return ['GET'];
  }
}

function publicApiMethods(path) {
  if (path === '/api/v1') return ['GET'];
  if (/^\/api\/v1\/[a-z-]+(?:\/[^/]+)?$/.test(path)) return ['GET'];
  if (path === '/api/integrations/roles') return ['GET'];
  if (path === '/api/integrations/api-keys') return ['GET', 'POST'];
  const keyRoute = path.match(/^\/api\/integrations\/api-keys\/[0-9a-f-]{36}(?:\/(rotate))?$/i);
  if (keyRoute) return keyRoute[1] ? ['POST'] : ['DELETE'];
  if (path === '/api/integrations/webhooks/events') return ['GET'];
  if (path === '/api/integrations/webhooks') return ['GET', 'POST'];
  const webhookRoute = path.match(/^\/api\/integrations\/webhooks\/[0-9a-f-]{36}(?:\/(rotate-secret|test|deliveries))?$/i);
  if (!webhookRoute) return null;
  if (webhookRoute[1] === 'rotate-secret' || webhookRoute[1] === 'test') return ['POST'];
  if (webhookRoute[1] === 'deliveries') return ['GET'];
  return ['DELETE'];
}

const ROUTES = Object.freeze([
  {
    group: 'health',
    flag: 'RECRUITOS_WORKER_HEALTH_ROUTE_ENABLED',
    matchesPath: (path) => path === '/api/health',
    methodsForPath: healthMethods,
    requiredBindings: [],
  },
  {
    group: 'auth-session',
    flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/auth'),
    methodsForPath: authMethods,
    requiredBindings: [],
  },
  {
    group: 'documents',
    flag: 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/documents'),
    methodsForPath: documentMethods,
    requiredBindings: [],
  },
  {
    group: 'workspace',
    flag: 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/workspace'),
    methodsForPath: (path) => path === '/api/workspace' ? ['GET', 'PUT'] : null,
    requiredBindings: [],
  },
  {
    group: 'team',
    flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/roles')
      || isFamilyPath(path, '/api/users')
      || isFamilyPath(path, '/api/audit'),
    methodsForPath: teamMethods,
    requiredBindings: [],
  },
  {
    group: 'settings',
    flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/settings'),
    methodsForPath: (path) => path === '/api/settings' ? ['GET', 'PUT'] : null,
    requiredBindings: [],
  },
  {
    group: 'ai-consent',
    flag: 'RECRUITOS_WORKER_AI_CONSENT_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/ai/consent',
    methodsForPath: (path) => path === '/api/ai/consent' ? ['GET', 'POST'] : null,
    requiredBindings: [],
  },
  {
    group: 'ai-generation',
    flag: 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/ai/generate' || path === '/api/ai/models',
    methodsForPath: (path) => path === '/api/ai/generate' ? ['POST'] : (path === '/api/ai/models' ? ['GET'] : null),
    requiredBindings: [],
  },
  {
    group: 'ai-resume-extraction',
    flag: 'RECRUITOS_WORKER_AI_RESUME_EXTRACTION_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/ai/extract-resume',
    methodsForPath: (path) => path === '/api/ai/extract-resume' ? ['POST'] : null,
    requiredBindings: [],
  },
  {
    group: 'billing-lifecycle',
    flag: 'RECRUITOS_WORKER_BILLING_LIFECYCLE_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/billing/subscription',
    methodsForPath: (path) => path === '/api/billing/subscription' ? ['GET', 'POST'] : null,
    requiredBindings: [],
  },
  {
    group: 'cashfree-webhook',
    flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/billing/cashfree/webhook',
    methodsForPath: (path) => path === '/api/billing/cashfree/webhook' ? ['POST'] : null,
    requiredBindings: [],
  },
  {
    group: 'ai-credit-refund',
    flag: 'RECRUITOS_WORKER_AI_REFUND_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/billing/ai-credits/refund',
    methodsForPath: (path) => path === '/api/billing/ai-credits/refund' ? ['POST'] : null,
    requiredBindings: [],
  },
  {
    group: 'ai-credit-adjustment',
    flag: 'RECRUITOS_WORKER_AI_CREDIT_ADJUSTMENT_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/billing/ai-credits/admin-adjustment',
    methodsForPath: (path) => path === '/api/billing/ai-credits/admin-adjustment' ? ['POST'] : null,
    requiredBindings: [],
  },
  {
    group: 'billing-read',
    flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/billing/entitlements' || path === '/api/billing/ai-ledger',
    methodsForPath: (path) => ['/api/billing/entitlements', '/api/billing/ai-ledger'].includes(path) ? ['GET'] : null,
    requiredBindings: [],
  },
  {
    group: 'ai-billing-reserved',
    flag: 'RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => isFamilyPath(path, '/api/ai') || isFamilyPath(path, '/api/billing'),
    methodsForPath: () => null,
    requiredBindings: [],
  },
  {
    group: 'data-migration',
    flag: 'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => isFamilyPath(path, '/api/integrations/data-migration'),
    methodsForPath: dataMigrationMethods,
    requiredBindings: [],
  },
  {
    group: 'public-api',
    flag: 'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/v1') || isFamilyPath(path, '/api/integrations'),
    methodsForPath: publicApiMethods,
    requiredBindings: [],
  },
]);

/**
 * The single route-family registry for the current canonical Worker integration branch.
 * Ordinary disabled route families return null for the explicit legacy rollback
 * path. Sensitive AI/billing and Data Migration families remain reserved while
 * disabled so they cannot fall through to the upstream proxy.
 */
export function resolveEnabledRouteConfig({ pathname, method = 'GET', env = {}, isPreview = false } = {}) {
  const candidates = normalizedPathCandidates(pathname);
  const route = ROUTES.find((candidate) => candidates.some(candidate.matchesPath));
  if (!route) return null;
  const routeEnabled = env[route.flag] === 'true';
  if (!routeEnabled && !route.reserveWhenDisabled) return null;

  // Match families against normalized candidates, but validate methods against
  // the original-case path. Node accepts case-sensitive user/role IDs, so
  // lowercasing the entire path here would incorrectly reject uppercase IDs.
  const rawPath = String(pathname || '');
  const canonicalPath = '/' + rawPath.replace(/\\/g, '/').split('/').filter(Boolean).join('/');
  const allowedMethods = route.methodsForPath(canonicalPath);
  // Reject any percent-encoded path segment and noncanonical separator shape.
  // The family matcher still recognizes these requests so they fail closed
  // with 404 rather than falling through to the legacy upstream.
  const hasPercentEncoding = /%[0-9a-f]{2}/i.test(rawPath);
  const pathSupported = rawPath === canonicalPath
    && !hasPercentEncoding
    && Array.isArray(allowedMethods);
  const safeAllowedMethods = pathSupported ? [...allowedMethods] : [];
  const environmentBindings = route.group === 'health'
    ? [
      isPreview ? 'RECRUITOS_PREVIEW_TENANT_ID' : 'RECRUITOS_TENANT_ID',
      isPreview ? 'RECRUITOS_PREVIEW_ALLOWED_ORIGINS' : 'RECRUITOS_ALLOWED_ORIGINS',
    ]
    : (route.group === 'cashfree-webhook'
      ? (isPreview ? PREVIEW_BINDINGS.slice(0, 2) : PRODUCTION_BINDINGS.slice(0, 2))
      : (isPreview ? PREVIEW_BINDINGS : PRODUCTION_BINDINGS));
  const requiredBindings = [
    ...environmentBindings,
    ...route.requiredBindings,
  ];
  if (route.group === 'documents') {
    requiredBindings.push(isPreview ? 'RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY' : 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY');
  }
  if (route.group === 'auth-session' && canonicalPath === '/api/auth/setup' && String(method).toUpperCase() === 'POST') {
    requiredBindings.push(isPreview ? 'RECRUITOS_PREVIEW_SETUP_TOKEN' : 'RECRUITOS_SETUP_TOKEN');
  }
  const invalidBindings = [];
  if (route.group === 'data-migration') {
    const encryptionBinding = isPreview ? 'RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY' : 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY';
    const signingBinding = isPreview ? 'RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY' : 'RECRUITOS_BACKUP_SIGNING_KEY';
    requiredBindings.push(encryptionBinding, signingBinding);
    for (const name of [encryptionBinding, signingBinding]) {
      if (hasText(env[name]) && !validBase64Key(env[name])) invalidBindings.push(name);
    }
    if (hasText(env[encryptionBinding]) && hasText(env[signingBinding])
      && env[encryptionBinding].trim() === env[signingBinding].trim()) {
      invalidBindings.push('DATA_MIGRATION_KEYS_MUST_BE_DISTINCT');
    }
  }
  if (route.group === 'ai-generation') {
    requiredBindings.push(isPreview ? 'RECRUITOS_PREVIEW_GEMINI_API_KEY' : 'GEMINI_API_KEY');
  }
  const upperMethod = String(method).toUpperCase();
  if ((route.group === 'billing-lifecycle' && upperMethod === 'POST') || route.group === 'cashfree-webhook') {
    if (isPreview) {
      invalidBindings.push(route.group === 'cashfree-webhook'
        ? 'CASHFREE_PREVIEW_WEBHOOK_DISABLED'
        : 'CASHFREE_PREVIEW_CHECKOUT_DISABLED');
    } else {
      requiredBindings.push('CASHFREE_ENV', 'CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET');
      if (hasText(env.CASHFREE_ENV) && env.CASHFREE_ENV !== 'sandbox') invalidBindings.push('CASHFREE_ENV');
      if (route.group === 'billing-lifecycle') {
        requiredBindings.push('RECRUITOS_BILLING_RETURN_URL', 'RECRUITOS_BILLING_WEBHOOK_URL');
      }
    }
  }
  if (route.group === 'public-api') {
    const webhookCreate = canonicalPath === '/api/integrations/webhooks' && upperMethod === 'POST';
    const webhookRotate = /^\/api\/integrations\/webhooks\/[0-9a-f-]{36}\/rotate-secret$/i.test(canonicalPath) && upperMethod === 'POST';
    if (webhookCreate || webhookRotate) {
      const keyBinding = isPreview ? 'RECRUITOS_PREVIEW_WEBHOOK_ENCRYPTION_KEY' : 'RECRUITOS_WEBHOOK_ENCRYPTION_KEY';
      requiredBindings.push(keyBinding);
      if (hasText(env[keyBinding]) && !validBase64Key(env[keyBinding])) invalidBindings.push(keyBinding);
    }
    if (webhookCreate) {
      requiredBindings.push(isPreview ? 'RECRUITOS_PREVIEW_WEBHOOK_ALLOWED_HOSTS' : 'RECRUITOS_WEBHOOK_ALLOWED_HOSTS');
    }
  }
  if (route.group !== 'health' && route.group !== 'cashfree-webhook' && !isPreview && env.RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED === 'true') {
    requiredBindings.push('RECRUITOS_PREVIEW_TENANT_ID');
  }
  const missingBindings = [...new Set(requiredBindings)].filter((name) => !hasText(env[name]));

  return Object.freeze({
    group: route.group,
    flag: route.flag,
    enabled: routeEnabled,
    pathSupported,
    methodAllowed: pathSupported && safeAllowedMethods.includes(String(method).toUpperCase()),
    allowedMethods: safeAllowedMethods,
    missingBindings,
    invalidBindings,
    ready: routeEnabled && missingBindings.length === 0 && invalidBindings.length === 0,
  });
}
