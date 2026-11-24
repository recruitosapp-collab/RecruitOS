function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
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

/**
 * Worker-native implementation of the read-only auth session endpoints and
 * logout. Login/setup remain on the existing API until legacy scrypt password
 * verification and account bootstrap have a compatible, tested migration.
 */
export async function handleAuthSessionRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  if (url.pathname === '/api/auth/setup-status' && request.method === 'GET') {
    try {
      const users = await stores.readStore('users') ?? [];
      if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
      return json({ setupRequired: users.length === 0 });
    } catch {
      return json({ error: 'Workspace setup status could not be verified.' }, 503);
    }
  }

  if (url.pathname === '/api/auth/session' && request.method === 'GET') {
    const token = cookieValue(request, 'recruitos_session');
    if (!token) return json({ error: 'Sign in required.' }, 401);
    try {
      const session = await sessions.get(token);
      if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) {
        return json({ error: 'Sign in required.' }, 401, { 'Set-Cookie': expiredCookie() });
      }
      const [users, roles] = await Promise.all([
        stores.readStore('users'),
        stores.readStore('roles'),
      ]);
      if (!Array.isArray(users)) return json({ error: 'Workspace user store is unavailable.' }, 503);
      const user = users.find((candidate) => candidate.id === session.userId && candidate.active);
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
      if (token) await sessions.revoke(token);
      return json({ ok: true }, 200, { 'Set-Cookie': expiredCookie() });
    } catch {
      return json({ error: 'Sign-out could not be completed. Try again.' }, 503);
    }
  }

  return null;
}
