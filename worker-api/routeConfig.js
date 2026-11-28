const TENANT_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ROUTES = [
  {
    group: 'auth',
    flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
    matchesPath: (path) => [
      '/api/auth/setup',
      '/api/auth/login',
      '/api/auth/setup-status',
      '/api/auth/session',
      '/api/auth/logout',
    ].includes(path),
    matches: (path, method) => (
      (path === '/api/auth/setup' && method === 'POST')
      || (path === '/api/auth/login' && method === 'POST')
      || (path === '/api/auth/setup-status' && method === 'GET')
      || (path === '/api/auth/session' && method === 'GET')
      || (path === '/api/auth/logout' && method === 'POST')
    ),
  },
  {
    group: 'documents',
    flag: 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
    requiresEncryptionKey: true,
    matches: (path) => path === '/api/documents' || path.startsWith('/api/documents/'),
  },
  {
    group: 'backup',
    flag: 'RECRUITOS_WORKER_BACKUP_ROUTES_ENABLED',
    requiresEncryptionKey: true,
    requiresBackupSigningKey: true,
    matches: (path) => path === '/api/backup' || path === '/api/backup/restore',
  },
  {
    group: 'ai-usage',
    flag: 'RECRUITOS_WORKER_AI_USAGE_ROUTES_ENABLED',
    matches: (path) => path === '/api/ai/usage',
  },
  {
    group: 'platform-admin',
    flag: 'RECRUITOS_WORKER_PLATFORM_ADMIN_ROUTES_ENABLED',
    matches: (path) => path === '/api/platform-admin' || path.startsWith('/api/platform-admin/'),
  },
  {
    group: 'workspace',
    flag: 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED',
    matches: (path) => path === '/api/workspace',
  },
  {
    group: 'team',
    flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    matchesPath: (path) => path === '/api/audit',
    matches: (path, method) => (
      path === '/api/roles' || path.startsWith('/api/roles/')
      || path === '/api/users' || path.startsWith('/api/users/')
      || (path === '/api/audit' && method === 'GET')
    ),
  },
  {
    group: 'settings',
    flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
    matches: (path) => path === '/api/settings',
  },
  {
    group: 'ai-generation',
    flag: 'RECRUITOS_WORKER_AI_GENERATION_ROUTES_ENABLED',
    requiresGemini: true,
    matchesPath: (path) => path === '/api/ai/generate',
    matches: (path, method) => path === '/api/ai/generate' && method === 'POST',
  },
  {
    group: 'ai-billing',
    flag: 'RECRUITOS_WORKER_AI_BILLING_ROUTES_ENABLED',
    matches: (path, method) => (
      (path === '/api/billing/entitlements' || path === '/api/billing/ai-ledger' || path === '/api/ai/usage'
      || path === '/api/billing/ai-ledger/refund')
    ),
  },
  {
    group: 'cashfree',
    flag: 'RECRUITOS_WORKER_CASHFREE_ROUTES_ENABLED',
    requiresCashfree: true,
    matchesPath: (path) => path === '/api/billing/cashfree/webhook' || path === '/api/billing/subscription',
    matches: (path, method) => (
      path === '/api/billing/cashfree/webhook'
      || (path === '/api/billing/subscription' && method === 'POST')
    ),
  },
  {
    group: 'public-api',
    flag: 'RECRUITOS_WORKER_PUBLIC_API_ROUTES_ENABLED',
    matchesPath: (path) => (
      path === '/api/v1' || path.startsWith('/api/v1/')
      || path === '/api/integrations' || path.startsWith('/api/integrations/')
    ),
    matches: (path) => (
      path === '/api/v1' || path.startsWith('/api/v1/')
      || path === '/api/integrations' || path.startsWith('/api/integrations/')
    ),
  },
  {
    group: 'billing-read',
    flag: 'RECRUITOS_WORKER_BILLING_READ_ROUTES_ENABLED',
    matches: (path, method) => (
      path === '/api/billing/entitlements'
      || path === '/api/billing/subscription'
      || path === '/api/billing/ai-ledger'
    ),
  },
];

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validBackupSigningKey(value) {
  const encoded = String(value || '').trim();
  if (!/^[A-Za-z0-9+/]{43}=$/.test(encoded)) return false;
  try {
    const binary = atob(encoded);
    return binary.length === 32 && btoa(binary) === encoded;
  } catch {
    return false;
  }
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

/**
 * Resolve configuration for an explicitly enabled Worker-native API route.
 * Only binding names are returned; secret values are never included.
 */
export function resolveEnabledRouteConfig({
  pathname,
  method = 'GET',
  env = {},
  tenantId = '',
  isPreview = false,
} = {}) {
  const enabledRoutes = ROUTES.filter((candidate) => env[candidate.flag] === 'true');
  // Prefer an exact method match so overlapping billing read/write groups keep
  // their intended dispatch. If the method is unsupported, retain the route
  // family match so the Worker returns a native 405/501 instead of proxying it.
  const route = enabledRoutes.find((candidate) => candidate.matches(pathname, method))
    || enabledRoutes.find((candidate) => candidate.matchesPath?.(pathname));
  if (!route) return null;

  const missingBindings = [];
  const invalidBindings = [];
  const tenantBinding = isPreview ? 'RECRUITOS_PREVIEW_TENANT_ID' : 'RECRUITOS_TENANT_ID';

  if (!hasText(env.SUPABASE_URL)) missingBindings.push('SUPABASE_URL');
  else if (!validSupabaseOrigin(env.SUPABASE_URL)) invalidBindings.push('SUPABASE_URL');

  if (!hasText(env.SUPABASE_SECRET_KEY)) missingBindings.push('SUPABASE_SECRET_KEY');

  if (!hasText(tenantId)) missingBindings.push(tenantBinding);
  else if (!TENANT_UUID_PATTERN.test(String(tenantId).trim())) invalidBindings.push(tenantBinding);

  if (route.requiresEncryptionKey && !hasText(env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY)) {
    missingBindings.push('RECRUITOS_DOCUMENT_ENCRYPTION_KEY');
  }

  if (route.requiresBackupSigningKey) {
    if (!hasText(env.RECRUITOS_BACKUP_SIGNING_KEY)) missingBindings.push('RECRUITOS_BACKUP_SIGNING_KEY');
    else if (!validBackupSigningKey(env.RECRUITOS_BACKUP_SIGNING_KEY)) invalidBindings.push('RECRUITOS_BACKUP_SIGNING_KEY');
  }

  if (route.group === 'public-api'
    && (pathname === '/api/integrations/data-migration' || pathname.startsWith('/api/integrations/data-migration/'))
    && env.RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED === 'true') {
    if (!hasText(env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY)) missingBindings.push('RECRUITOS_DOCUMENT_ENCRYPTION_KEY');
    else if (!validBackupSigningKey(env.RECRUITOS_DOCUMENT_ENCRYPTION_KEY)) invalidBindings.push('RECRUITOS_DOCUMENT_ENCRYPTION_KEY');
    if (!hasText(env.RECRUITOS_BACKUP_SIGNING_KEY)) missingBindings.push('RECRUITOS_BACKUP_SIGNING_KEY');
    else if (!validBackupSigningKey(env.RECRUITOS_BACKUP_SIGNING_KEY)) invalidBindings.push('RECRUITOS_BACKUP_SIGNING_KEY');
  }

  if (route.group === 'public-api' && pathname.startsWith('/api/integrations/webhooks')) {
    const encoded = String(env.RECRUITOS_WEBHOOK_ENCRYPTION_KEY || '').trim();
    if (!encoded) missingBindings.push('RECRUITOS_WEBHOOK_ENCRYPTION_KEY');
    else {
      let valid = false;
      try {
        const binary = atob(encoded);
        valid = /^[A-Za-z0-9+/]{43}=$/.test(encoded) && binary.length === 32 && btoa(binary) === encoded;
      } catch { valid = false; }
      if (!valid) invalidBindings.push('RECRUITOS_WEBHOOK_ENCRYPTION_KEY');
    }
  }

  if (route.requiresGemini && !hasText(env.GEMINI_API_KEY)) missingBindings.push('GEMINI_API_KEY');

  if (route.requiresCashfree) {
    if (String(env.CASHFREE_ENV || '').trim().toLowerCase() !== 'sandbox') {
      if (!hasText(env.CASHFREE_ENV)) missingBindings.push('CASHFREE_ENV');
      else invalidBindings.push('CASHFREE_ENV');
    }
    if (!hasText(env.CASHFREE_CLIENT_ID)) missingBindings.push('CASHFREE_CLIENT_ID');
    if (!hasText(env.CASHFREE_CLIENT_SECRET)) missingBindings.push('CASHFREE_CLIENT_SECRET');
    if (!hasText(env.CASHFREE_WEBHOOK_SECRET)) missingBindings.push('CASHFREE_WEBHOOK_SECRET');
  }

  return Object.freeze({
    group: route.group,
    missingBindings,
    invalidBindings,
    ready: missingBindings.length === 0 && invalidBindings.length === 0,
  });
}
