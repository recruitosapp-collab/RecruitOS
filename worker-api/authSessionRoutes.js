import { hashPassword, verifyPassword } from './passwordAuth.js';
import { createDefaultRoles } from './defaultRoles.js';
import { normalizeTenantId } from './requestTenant.js';

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
const LOGIN_WINDOW_MS = 60_000;
const LOGIN_MAX_ATTEMPTS = 8;
const loginAttempts = new Map();

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function sessionCookie(token) {
  return `recruitos_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}; Secure`;
}

function expiredCookie() {
  return 'recruitos_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0; Secure';
}

function json(body, status = 200, headers = {}) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', ...headers },
  });
}

async function readRoles(stores) {
  let roles = await stores.readStore('roles');
  if (roles == null) {
    roles = createDefaultRoles();
    await stores.writeStore('roles', roles);
  }
  if (!Array.isArray(roles)) throw new Error('Workspace role store is unavailable.');
  return roles;
}

function publicUser(user, roles) {
  const role = Array.isArray(roles)
    ? roles.find((item) => item?.id === user.roleId) || roles.find((item) => item?.name === user.role)
    : null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: role?.name || 'Viewer',
    roleId: role?.id || 'viewer',
    isOwner: Boolean(user.isOwner),
    reportsToId: user.reportsToId || null,
    permissions: {
      modules: Array.isArray(role?.modules) ? role.modules : [],
      canEdit: Boolean(role?.canEdit),
      canManageTeam: Boolean(role?.canManageTeam) || Boolean(user.isOwner),
    },
  };
}

async function readJson(request, maxBytes = 16_384) {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > maxBytes) return { error: 'Request is too large.', status: 413 };
  try { return { value: raw ? JSON.parse(raw) : {} }; } catch { return { error: 'Invalid JSON.', status: 400 }; }
}


function setupTokenMatches(expected, provided) {
  const left = new TextEncoder().encode(String(expected || ''));
  const right = new TextEncoder().encode(String(provided || ''));
  if (!left.length || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
}

function loginKey(request, tenantId) {
  const sourceIp = request.headers.get('cf-connecting-ip') || request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  return `${tenantId}:${sourceIp}`;
}

function checkLoginLimit(key, now) {
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(key, { count: 0, resetAt: now + LOGIN_WINDOW_MS });
    return true;
  }
  return current.count < LOGIN_MAX_ATTEMPTS;
}

function recordFailedLogin(key, now) {
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  else current.count += 1;
  if (loginAttempts.size > 10_000) {
    for (const [entry, value] of loginAttempts) if (value.resetAt <= now) loginAttempts.delete(entry);
  }
}

/**
 * Worker-native auth routes. If the users store has not been migrated into
 * Supabase yet, return null so the existing API remains authoritative.
 */
export async function handleAuthSessionRoute(request, { sessions, stores, tenantId, setupToken = '', now = () => Date.now() }) {
  const url = new URL(request.url);
  const isSupportedRoute = (url.pathname === '/api/auth/setup-status' && request.method === 'GET')
    || (url.pathname === '/api/auth/setup' && request.method === 'POST')
    || (url.pathname === '/api/auth/login' && request.method === 'POST')
    || (url.pathname === '/api/auth/session' && request.method === 'GET')
    || (url.pathname === '/api/auth/logout' && request.method === 'POST');
  if (!isSupportedRoute) return null;
  const tenantScope = normalizeTenantId(tenantId);
  if (!tenantScope) {
    return json({ error: 'Authentication tenant context is unavailable.', code: 'TENANT_CONTEXT_UNAVAILABLE' }, 503);
  }
  const requestOrigin = request.headers.get('origin');
  if (requestOrigin) {
    try {
      if (new URL(requestOrigin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403);
    } catch {
      return json({ error: 'Origin is not allowed.' }, 403);
    }
  }

  if (url.pathname === '/api/auth/setup-status' && request.method === 'GET') {
    try {
      const users = await stores.readStore('users');
      if (users == null) return json({ setupRequired: true });
      if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
      return json({ setupRequired: users.length === 0 });
    } catch {
      return json({ error: 'Workspace setup status could not be verified.' }, 503);
    }
  }


  if (url.pathname === '/api/auth/setup' && request.method === 'POST') {
    try {
      const users = await stores.readStore('users');
      if (users != null && !Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
      if (Array.isArray(users) && users.length) return json({ error: 'Workspace admin is already set up.' }, 409);
      if (!setupToken) return json({ error: 'Owner setup is not configured. Contact the workspace administrator.' }, 503);
      const parsed = await readJson(request);
      if (parsed.error) return json({ error: parsed.error }, parsed.status);
      if (!setupTokenMatches(setupToken, parsed.value.setupToken)) return json({ error: 'The owner setup code is invalid.' }, 403);
      const name = String(parsed.value.name || '').trim().slice(0, 100);
      const email = String(parsed.value.email || '').trim().toLowerCase().slice(0, 254);
      const password = String(parsed.value.password || '');
      if (!name || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 256) {
        return json({ error: 'Enter a name, valid email, and password of at least 12 characters.' }, 400);
      }
      let roles = await stores.readStore('roles');
      if (roles == null) {
        roles = createDefaultRoles();
        await stores.writeStore('roles', roles);
      }
      if (!Array.isArray(roles) || !roles.some((role) => role?.id === 'owner')) {
        return json({ error: 'Workspace role definitions are unavailable.' }, 503);
      }
      const credentials = await hashPassword(password);
      const user = {
        id: globalThis.crypto.randomUUID(), name, email, roleId: 'owner', isOwner: true,
        reportsToId: null, ...credentials, active: true, createdAt: new Date(now()).toISOString(),
      };
      if (typeof stores.bootstrapOwner !== 'function') return json({ error: 'Atomic owner setup is not available yet.' }, 503);
      const bootstrap = await stores.bootstrapOwner(user);
      if (!bootstrap.created) return json({ error: 'Workspace admin is already set up.' }, 409);
      const auditEvents = await stores.readStore('audit-events') ?? [];
      if (!Array.isArray(auditEvents)) return json({ error: 'Workspace audit store is unavailable.' }, 503);
      auditEvents.push({
        id: globalThis.crypto.randomUUID(), actorId: user.id, actorName: user.name,
        action: 'initialized', entityType: 'WorkspaceOwner', entityId: user.id,
        changedFields: ['account', 'owner_role'], at: new Date(now()).toISOString(),
      });
      await stores.writeStore('audit-events', auditEvents);
      const session = await sessions.create(user.id, SESSION_TTL_MS);
      return json({ user: publicUser(user, roles) }, 201, { 'Set-Cookie': sessionCookie(session.token) });
    } catch {
      return json({ error: 'Workspace owner setup could not be completed. Try again.' }, 503);
    }
  }

  if (url.pathname === '/api/auth/login' && request.method === 'POST') {
    const key = loginKey(request, tenantScope);
    const timestamp = now();
    if (!checkLoginLimit(key, timestamp)) {
      return json({ error: 'Too many attempts. Wait one minute and try again.' }, 429);
    }
    const parsed = await readJson(request);
    if (parsed.error) return json({ error: parsed.error }, parsed.status);
    const email = String(parsed.value.email || '').trim().toLowerCase();
    const password = String(parsed.value.password || '').slice(0, 256);
    if (!email || email.length > 254 || !password) return json({ error: 'Enter your email and password.' }, 400);

    try {
      const users = await stores.readStore('users');
      if (users == null) return json({ error: 'Workspace owner setup is required.' }, 401);
      if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
      const roles = await readRoles(stores);
      const user = users.find((candidate) => candidate?.email === email && candidate.active !== false);
      const valid = await verifyPassword(password, user);
      if (!valid) {
        recordFailedLogin(key, timestamp);
        return json({ error: 'Email or password is incorrect.' }, 401);
      }
      const session = await sessions.create(user.id, SESSION_TTL_MS);
      loginAttempts.delete(key);
      return json({ user: publicUser(user, roles) }, 200, { 'Set-Cookie': sessionCookie(session.token) });
    } catch {
      return json({ error: 'Sign-in could not be completed. Try again.' }, 503);
    }
  }

  if (url.pathname === '/api/auth/session' && request.method === 'GET') {
    const token = cookieValue(request, 'recruitos_session');
    if (!token) return json({ error: 'Sign in required.' }, 401);
    try {
      const users = await stores.readStore('users');
      if (users == null) return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
      if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
      const session = await sessions.get(token);
      if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
        return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
      }
      const roles = await readRoles(stores);
      const user = users.find((candidate) => candidate.id === session.userId && candidate.active !== false);
      if (!user) {
        await sessions.revoke(token);
        return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
      }
      return json({ user: publicUser(user, roles) });
    } catch {
      return json({ error: 'Sign-in status could not be verified. Try again.' }, 503);
    }
  }

  if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
    const token = cookieValue(request, 'recruitos_session');
    try {
      const users = await stores.readStore('users');
      if (token) await sessions.revoke(token);
      return json({ ok: true }, 200, { 'Set-Cookie': expiredCookie() });
    } catch {
      return json({ error: 'Sign-out could not be completed. Try again.' }, 503);
    }
  }

  return null;
}
