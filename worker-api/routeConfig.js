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

function valid32ByteBase64Key(value) {
  const encoded = String(value || '').trim();
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return false;
  try {
    const binary = atob(encoded);
    return binary.length === 32 && btoa(binary) === encoded;
  } catch {
    return false;
  }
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
    group: 'data-migration',
    flag: 'RECRUITOS_WORKER_DATA_MIGRATION_ROUTES_ENABLED',
    reserveWhenDisabled: true,
    matchesPath: (path) => isFamilyPath(path, '/api/integrations/data-migration'),
    methodsForPath: dataMigrationMethods,
    requiredBindings: [],
  },
  {
    group: 'settings',
    flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/settings'),
    methodsForPath: (path) => path === '/api/settings' ? ['GET', 'PUT'] : null,
    requiredBindings: [],
  },
]);

/**
 * The single route-family registry for the Worker handlers that exist on main.
 * Disabled route families normally return null to preserve the explicit legacy
 * rollback path. Families marked reserveWhenDisabled remain centrally captured
 * and fail closed, so a disabled sensitive route cannot reach the upstream proxy.
 */
export function resolveEnabledRouteConfig({ pathname, method = 'GET', env = {}, isPreview = false } = {}) {
  const candidates = normalizedPathCandidates(pathname);
  const route = ROUTES.find((candidate) => candidates.some(candidate.matchesPath));
  if (!route) return null;
  const enabled = env[route.flag] === 'true';
  if (!enabled && !route.reserveWhenDisabled) return null;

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
  if (route.group !== 'health' && !isPreview && env.RECRUITOS_WORKER_TENANT_SELECTOR_ENABLED === 'true') {
    requiredBindings.push('RECRUITOS_PREVIEW_TENANT_ID');
  }
  const invalidBindings = [];
  if (route.group === 'data-migration') {
    const encryptionBinding = isPreview ? 'RECRUITOS_PREVIEW_DOCUMENT_ENCRYPTION_KEY' : 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY';
    const signingBinding = isPreview ? 'RECRUITOS_PREVIEW_BACKUP_SIGNING_KEY' : 'RECRUITOS_BACKUP_SIGNING_KEY';
    requiredBindings.push(encryptionBinding, signingBinding);
    for (const name of [encryptionBinding, signingBinding]) {
      if (hasText(env[name]) && !valid32ByteBase64Key(env[name])) invalidBindings.push(name);
    }
    if (hasText(env[encryptionBinding]) && hasText(env[signingBinding])
      && env[encryptionBinding].trim() === env[signingBinding].trim()) {
      invalidBindings.push('DATA_MIGRATION_KEYS_MUST_BE_DISTINCT');
    }
  }
  const missingBindings = [...new Set(requiredBindings)].filter((name) => !hasText(env[name]));

  return Object.freeze({
    group: route.group,
    flag: route.flag,
    enabled,
    pathSupported,
    methodAllowed: pathSupported && safeAllowedMethods.includes(String(method).toUpperCase()),
    allowedMethods: safeAllowedMethods,
    missingBindings,
    invalidBindings,
    ready: enabled && missingBindings.length === 0 && invalidBindings.length === 0,
  });
}
