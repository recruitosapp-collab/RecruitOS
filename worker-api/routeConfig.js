import { normalizedPathCandidates } from './legacyFallback.js';

const COMMON_BINDINGS = Object.freeze([
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'RECRUITOS_TENANT_ID',
]);

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFamilyPath(path, root) {
  return path === root || path.startsWith(root + '/');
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
      return id && !id.includes('/') ? ['PATCH', 'DELETE'] : null;
    }
  }
  return null;
}

const ROUTES = Object.freeze([
  {
    group: 'auth-session',
    flag: 'RECRUITOS_WORKER_AUTH_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/auth'),
    methodsForPath: authMethods,
    requiredBindings: COMMON_BINDINGS,
  },
  {
    group: 'documents',
    flag: 'RECRUITOS_WORKER_DOCUMENT_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/documents'),
    methodsForPath: documentMethods,
    requiredBindings: [...COMMON_BINDINGS, 'RECRUITOS_DOCUMENT_ENCRYPTION_KEY'],
  },
  {
    group: 'workspace',
    flag: 'RECRUITOS_WORKER_WORKSPACE_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/workspace'),
    methodsForPath: (path) => path === '/api/workspace' ? ['GET', 'PUT'] : null,
    requiredBindings: COMMON_BINDINGS,
  },
  {
    group: 'team',
    flag: 'RECRUITOS_WORKER_TEAM_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/roles')
      || isFamilyPath(path, '/api/users')
      || isFamilyPath(path, '/api/audit'),
    methodsForPath: teamMethods,
    requiredBindings: COMMON_BINDINGS,
  },
  {
    group: 'settings',
    flag: 'RECRUITOS_WORKER_SETTINGS_ROUTES_ENABLED',
    matchesPath: (path) => isFamilyPath(path, '/api/settings'),
    methodsForPath: (path) => path === '/api/settings' ? ['GET', 'PUT'] : null,
    requiredBindings: COMMON_BINDINGS,
  },
]);

/**
 * The single route-family registry for the Worker handlers that exist on main.
 * A disabled flag returns null so the explicit legacy rollback path remains
 * available. Once enabled, known paths with unsupported methods or malformed
 * path shapes are captured and cannot fall through to the upstream proxy.
 */
export function resolveEnabledRouteConfig({ pathname, method = 'GET', env = {} } = {}) {
  const candidates = normalizedPathCandidates(pathname);
  const route = ROUTES.find((candidate) => candidates.some(candidate.matchesPath));
  if (!route || env[route.flag] !== 'true') return null;

  const matchedPath = candidates.find(route.matchesPath);
  const canonicalPath = candidates[0] || '';
  const allowedMethods = route.methodsForPath(matchedPath);
  // Encoded path separators can turn a single route parameter into multiple
  // segments after a downstream decode. Reject them at the registry boundary,
  // including double-encoded separators discovered in the bounded candidates.
  const hasEncodedPathSeparator = candidates.some((candidate) => /%(?:2f|5c)/i.test(candidate));
  const pathSupported = pathname === canonicalPath
    && matchedPath === canonicalPath
    && !hasEncodedPathSeparator
    && Array.isArray(allowedMethods);
  const safeAllowedMethods = pathSupported ? [...allowedMethods] : [];
  const missingBindings = route.requiredBindings.filter((name) => !hasText(env[name]));

  return Object.freeze({
    group: route.group,
    flag: route.flag,
    pathSupported,
    methodAllowed: pathSupported && safeAllowedMethods.includes(String(method).toUpperCase()),
    allowedMethods: safeAllowedMethods,
    missingBindings,
    ready: missingBindings.length === 0,
  });
}
