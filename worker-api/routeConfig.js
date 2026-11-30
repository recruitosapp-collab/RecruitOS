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

function validSupabaseOrigin(value) {
  try {
    const url = new URL(String(value || '').trim());
    return url.protocol === 'https:'
      && Boolean(url.hostname)
      && !url.username
      && !url.password
      && url.pathname === '/'
      && !url.search
      && !url.hash;
  } catch {
    return false;
  }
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

function platformAdminMethods(path) {
  const methods = {
    '/api/platform-admin/status': ['GET'],
    '/api/platform-admin/workspaces': ['GET'],
    '/api/platform-admin/plan-catalogue': ['GET'],
    '/api/platform-admin/plan-catalogue/drafts': ['POST'],
  };
  if (methods[path]) return methods[path];
  const catalogueVersion = /^\/api\/platform-admin\/plan-catalogue\/versions\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})(?:\/(validate|publish))?$/.exec(path);
  if (catalogueVersion) return catalogueVersion[2] ? ['POST'] : ['PATCH'];
  const match = /^\/api\/platform-admin\/workspaces\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/(controls|audit|details|plan|trial|credits)$/i.exec(path);
  if (!match) return null;
  switch (match[2].toLowerCase()) {
    case 'controls': return ['GET', 'PATCH'];
    case 'plan':
    case 'trial': return ['PATCH'];
    case 'credits': return ['POST'];
    default: return ['GET'];
  }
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

function aiGenerationMethods(path) {
  if (path === '/api/ai/gemini/generate' || path === '/api/ai/generate') return ['POST'];
  if (path === '/api/ai/gemini/consent') return ['GET', 'POST'];
  if (path === '/api/ai/models') return ['GET'];
  return null;
}

const BILLING_READ_METHODS = Object.freeze({
  '/api/billing/entitlements': ['GET'],
  '/api/billing/subscription': ['GET', 'POST'],
  '/api/billing/ai-ledger': ['GET'],
});

function billingReadMethods(path) {
  if (path === '/api/billing/ai-ledger') return ['GET', 'POST'];
  return BILLING_READ_METHODS[path] || null;
}

const BACKUP_READ_METHODS = Object.freeze({
  '/api/backup': ['GET'],
  '/api/backup/restore': ['POST'],
});

function backupReadMethods(path) {
  return BACKUP_READ_METHODS[path] || null;
}

function cashfreeMethods(path) {
  if (/^\/api\/billing\/cashfree\/orders\/rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(path)) return ['GET'];
  const methods = {
    '/api/billing/cashfree/checkout': ['POST'],
    '/api/billing/cashfree/ai-topups': ['POST'],
    '/api/billing/cashfree/webhook': ['POST'],
  };
  return methods[path] || null;
}

function publicApiMethods(path) {
  if (path === '/api/integrations/oauth/token') return ['POST'];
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
    group: 'platform-admin',
    flag: 'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED',
    reserveWhenDisabled: (path) => isFamilyPath(path, '/api/platform-admin/plan-catalogue'),
    matchesPath: (path) => isFamilyPath(path, '/api/platform-admin'),
    methodsForPath: platformAdminMethods,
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
    group: 'ai-generation',
    flag: 'RECRUITOS_WORKER_GEMINI_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/ai/gemini/generate' || path === '/api/ai/gemini/consent',
    methodsForPath: aiGenerationMethods,
    requiredBindings: [],
  },
  {
    group: 'local-ai-compat',
    flag: 'RECRUITOS_WORKER_LOCAL_AI_COMPAT_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => path === '/api/ai/models' || path === '/api/ai/generate',
    methodsForPath: aiGenerationMethods,
    requiredBindings: [],
  },
  {
    group: 'billing-read',
    flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED',
    reserveWhenDisabled: (path, method) => path === '/api/billing/ai-ledger' && String(method).toUpperCase() === 'POST',
    matchesPath: (path) => Object.hasOwn(BILLING_READ_METHODS, path),
    methodsForPath: billingReadMethods,
    requiredBindings: [],
  },
  {
    group: 'cashfree-billing',
    flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
    // Checkout and top-up stay Worker-reserved. The exact webhook remains
    // on the existing guarded Node fallback until the native flag is enabled.
    reserveWhenDisabled: (path) => isFamilyPath(path, '/api/billing/cashfree')
      && path !== '/api/billing/cashfree/webhook',
    matchesPath: (path) => isFamilyPath(path, '/api/billing/cashfree'),
    methodsForPath: cashfreeMethods,
    requiredBindings: [],
  },
  {
    group: 'backup-read',
    flag: 'RECRUITOS_WORKER_BACKUP_READ_ROUTES_ENABLED',
    matchesPath: (path) => Object.hasOwn(BACKUP_READ_METHODS, path),
    methodsForPath: backupReadMethods,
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
    reserveWhenDisabled: true,
    matchesPath: (path) => isFamilyPath(path, '/api/v1') || isFamilyPath(path, '/api/integrations'),
    methodsForPath: publicApiMethods,
    requiredBindings: [],
  },
]);

/**
 * The single route-family registry for the current canonical Worker integration branch.
 * A disabled flag returns null unless reserveWhenDisabled marks a Worker-only
 * route family. Reserved paths fail closed; other unported API families retain
 * the explicit legacy rollback path. Enabled routes validate methods and paths
 * before they can reach a native handler or the guarded upstream proxy.
 */
export function resolveEnabledRouteConfig({ pathname, method = 'GET', env = {}, isPreview = false } = {}) {
  const candidates = normalizedPathCandidates(pathname);
  const route = ROUTES.find((candidate) => candidates.some(candidate.matchesPath));
  if (!route) return null;
  const routeEnabled = env[route.flag] === 'true';
  const reservedWhenDisabled = typeof route.reserveWhenDisabled === 'function'
    ? candidates.some((candidate) => route.reserveWhenDisabled(candidate, String(method).toUpperCase()))
    : route.reserveWhenDisabled === true;
  if (!routeEnabled && !reservedWhenDisabled) return null;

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
  // Liveness health is independent of the data-plane tenant and database.
  // Tenant-backed route families retain their own strict Preview bindings.
  const environmentBindings = route.group === 'health'
    ? [isPreview ? 'RECRUITOS_PREVIEW_ALLOWED_ORIGINS' : 'RECRUITOS_ALLOWED_ORIGINS']
    : (isPreview ? PREVIEW_BINDINGS : PRODUCTION_BINDINGS);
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
  if (route.group === 'ai-generation' && canonicalPath === '/api/ai/gemini/generate') {
    requiredBindings.push(isPreview ? 'RECRUITOS_PREVIEW_GEMINI_API_KEY' : 'GEMINI_API_KEY');
  }
  if (route.group === 'cashfree-billing'
    && !(/^\/api\/billing\/cashfree\/orders\/rco_[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(canonicalPath)
      && String(method).toUpperCase() === 'GET')) {
    const cashfreeBindings = isPreview ? {
      mode: 'RECRUITOS_PREVIEW_CASHFREE_ENV',
      clientId: 'RECRUITOS_PREVIEW_CASHFREE_CLIENT_ID',
      clientSecret: 'RECRUITOS_PREVIEW_CASHFREE_CLIENT_SECRET',
      apiVersion: 'RECRUITOS_PREVIEW_CASHFREE_API_VERSION',
    } : {
      mode: 'CASHFREE_ENV',
      clientId: 'CASHFREE_CLIENT_ID',
      clientSecret: 'CASHFREE_CLIENT_SECRET',
      apiVersion: 'CASHFREE_API_VERSION',
    };
    requiredBindings.push(cashfreeBindings.mode, cashfreeBindings.clientId, cashfreeBindings.clientSecret);
    if (hasText(env[cashfreeBindings.mode]) && env[cashfreeBindings.mode] !== 'sandbox') {
      invalidBindings.push('CASHFREE_ENV_MUST_BE_SANDBOX');
    }
    if (hasText(env[cashfreeBindings.apiVersion]) && !/^\d{4}-\d{2}-\d{2}$/.test(env[cashfreeBindings.apiVersion])) {
      invalidBindings.push('CASHFREE_API_VERSION_INVALID');
    }
  }
  if (route.group !== 'health') {
    const supabaseUrlBinding = isPreview ? 'RECRUITOS_PREVIEW_SUPABASE_URL' : 'SUPABASE_URL';
    if (hasText(env[supabaseUrlBinding]) && !validSupabaseOrigin(env[supabaseUrlBinding])) {
      invalidBindings.push(supabaseUrlBinding);
    }
  }
  if (route.group === 'backup-read') {
    const encryptionBinding = isPreview ? 'RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY' : 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY';
    const signingBinding = isPreview ? 'RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY' : 'RECRUITOS_BACKUP_SIGNING_KEY';
    requiredBindings.push(encryptionBinding, signingBinding);
    for (const name of [encryptionBinding, signingBinding]) {
      if (hasText(env[name]) && !validBase64Key(env[name])) invalidBindings.push(name);
    }
    if (hasText(env[encryptionBinding]) && hasText(env[signingBinding])
      && env[encryptionBinding].trim() === env[signingBinding].trim()) {
      invalidBindings.push('BACKUP_KEYS_MUST_BE_DISTINCT');
    }
  }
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
  const upperMethod = String(method).toUpperCase();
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
  if (route.group !== 'health' && !isPreview && env.RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED === 'true') {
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
