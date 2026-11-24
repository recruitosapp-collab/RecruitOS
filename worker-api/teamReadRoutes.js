const allModules = [
  'Dashboard', 'Leads & CRM', 'Agreements', 'Requirements', 'Candidates', 'Interviews',
  'Placements', 'Invoices', 'Documents', 'Collections', 'Recruiters', 'Vendors',
  'Reports', 'AI Assistant', 'Settings',
];

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function cookieValue(request, name) {
  const cookies = String(request.headers.get('cookie') || '').split(';');
  const item = cookies.map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  if (!item) return '';
  try { return decodeURIComponent(item.slice(name.length + 1)); } catch { return ''; }
}

function roleFor(user, roles) {
  return roles.find((role) => role.id === user.roleId) || roles.find((role) => role.name === user.role) || roles.find((role) => role.id === 'viewer');
}

function publicUser(user, roles) {
  const role = roleFor(user, roles);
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

function auditEvent(actor, action, entityId, changedFields) {
  return {
    id: globalThis.crypto.randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Workspace owner',
    action,
    entityType: 'Role',
    entityId: String(entityId),
    changedFields,
    at: new Date().toISOString(),
  };
}

async function persistAudit(stores, events) {
  if (!events.length) return;
  const current = await stores.readStore('audit-events') ?? [];
  if (!Array.isArray(current)) throw new Error('RecruitOS audit store is unavailable.');
  await stores.writeStore('audit-events', [...current, ...events]);
}

async function authenticate(request, sessions, stores, now) {
  const token = cookieValue(request, 'recruitos_session');
  if (!token) return { response: json({ error: 'Sign in required.' }, 401) };
  const users = await stores.readStore('users');
  if (users == null) return { fallback: true };
  if (!Array.isArray(users)) return { response: json({ error: 'Workspace user store is unavailable.' }, 503) };
  const session = await sessions.get(token);
  if (!session || !Number.isFinite(session.expiresAt) || session.expiresAt <= now()) return { response: json({ error: 'Sign in required.' }, 401) };
  const actor = users.find((user) => user.id === session.userId && user.active === true);
  if (!actor) {
    await sessions.revoke(token);
    return { response: json({ error: 'Sign in required.' }, 401) };
  }
  const roles = await stores.readStore('roles') ?? [];
  if (!Array.isArray(roles)) return { response: json({ error: 'Workspace role store is unavailable.' }, 503) };
  return { actor, roles, users };
}

/** Worker-native role management and team directory read endpoints. */
export async function handleTeamReadRoute(request, { sessions, stores, now = () => Date.now() }) {
  const url = new URL(request.url);
  const isRoleRoute = url.pathname === '/api/roles' || url.pathname.startsWith('/api/roles/');
  const isUserDirectoryRoute = url.pathname === '/api/users' && request.method === 'GET';
  const isAuditRoute = url.pathname === '/api/audit' && request.method === 'GET';
  if (!isRoleRoute && !isUserDirectoryRoute && !isAuditRoute) return null;

  const origin = request.headers.get('origin');
  if (origin) {
    try { if (new URL(origin).origin !== url.origin) return json({ error: 'Origin is not allowed.' }, 403); }
    catch { return json({ error: 'Origin is not allowed.' }, 403); }
  }

  let auth;
  try { auth = await authenticate(request, sessions, stores, now); }
  catch { return json({ error: 'Team access could not be verified. Try again.' }, 503); }
  if (auth.fallback) return null;
  if (auth.response) return auth.response;
  const { actor, roles, users } = auth;

  if (isAuditRoute) {
    if (!actor.isOwner) return json({ error: 'Only the workspace owner can read the audit log.' }, 403);
    try {
      const events = await stores.readStore('audit-events') ?? [];
      if (!Array.isArray(events)) return json({ error: 'Workspace audit store is unavailable.' }, 503);
      const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit')) || 100));
      return json({ events: events.slice(-limit).reverse() });
    } catch { return json({ error: 'Audit log could not be loaded. Try again.' }, 503); }
  }

  if (isUserDirectoryRoute) {
    const permissions = publicUser(actor, roles).permissions;
    if (!permissions.canManageTeam) return json({ error: 'Your role cannot manage workspace users.' }, 403);
    return json({
      users: users.map((user) => ({ ...publicUser(user, roles), active: user.active })),
      roles: roles.map(({ id, name, modules, canEdit }) => ({ id, name, modules, canEdit })),
    });
  }

  if (!actor.isOwner) return json({ error: 'Only the workspace owner can manage role definitions.' }, 403);
  if (request.method === 'GET' && url.pathname === '/api/roles') return json({ roles });

  if (request.method === 'POST' && url.pathname === '/api/roles') {
    let input;
    try { input = await request.json(); } catch { return json({ error: 'Invalid JSON.' }, 400); }
    const name = String(input.name || '').trim().slice(0, 80);
    const modules = Array.isArray(input.modules) ? [...new Set(input.modules.filter((item) => allModules.includes(item)))] : [];
    if (!name || roles.some((role) => role.name.toLowerCase() === name.toLowerCase())) return json({ error: 'Enter a unique role name.' }, 400);
    const role = {
      id: globalThis.crypto.randomUUID(), name,
      description: String(input.description || '').trim().slice(0, 240),
      modules, canEdit: Boolean(input.canEdit), canManageTeam: Boolean(input.canManageTeam), builtIn: false,
    };
    roles.push(role);
    try {
      await stores.writeStore('roles', roles);
      await persistAudit(stores, [auditEvent(actor, 'created', role.id, ['name', 'description', 'modules', 'canEdit', 'canManageTeam'])]);
    } catch { return json({ error: 'Role could not be saved. Try again.' }, 503); }
    return json({ role }, 201);
  }

  const roleMatch = url.pathname.match(/^\/api\/roles\/([\w-]+)$/);
  if (roleMatch && request.method === 'PATCH') {
    const role = roles.find((item) => item.id === roleMatch[1]);
    if (!role) return json({ error: 'Role not found.' }, 404);
    let input;
    try { input = await request.json(); } catch { return json({ error: 'Invalid JSON.' }, 400); }
    const previous = { ...role, modules: [...(role.modules || [])] };
    if (input.name !== undefined) {
      const name = String(input.name).trim().slice(0, 80);
      if (!name || roles.some((item) => item.id !== role.id && item.name.toLowerCase() === name.toLowerCase())) return json({ error: 'Enter a unique role name.' }, 400);
      role.name = name;
    }
    if (input.description !== undefined) role.description = String(input.description).trim().slice(0, 240);
    if (input.modules !== undefined) {
      if (!Array.isArray(input.modules) || input.modules.some((item) => !allModules.includes(item))) return json({ error: 'Role includes an unknown module.' }, 400);
      role.modules = [...new Set(input.modules)];
    }
    if (input.canEdit !== undefined) role.canEdit = Boolean(input.canEdit);
    if (input.canManageTeam !== undefined) role.canManageTeam = Boolean(input.canManageTeam);
    if (role.id === 'owner') { role.modules = allModules; role.canEdit = true; role.canManageTeam = true; }
    const changedFields = ['name', 'description', 'modules', 'canEdit', 'canManageTeam']
      .filter((field) => JSON.stringify(previous[field]) !== JSON.stringify(role[field]));
    try {
      await stores.writeStore('roles', roles);
      if (changedFields.length) await persistAudit(stores, [auditEvent(actor, 'updated', role.id, changedFields)]);
    } catch { return json({ error: 'Role could not be saved. Try again.' }, 503); }
    return json({ role });
  }

  if (roleMatch && request.method === 'DELETE') {
    const role = roles.find((item) => item.id === roleMatch[1]);
    if (!role) return json({ error: 'Role not found.' }, 404);
    if (role.id === 'owner') return json({ error: 'The owner role cannot be removed.' }, 400);
    if (users.some((user) => user.roleId === role.id)) return json({ error: 'Reassign team members before removing this role.' }, 400);
    const next = roles.filter((item) => item.id !== role.id);
    try {
      await stores.writeStore('roles', next);
      await persistAudit(stores, [auditEvent(actor, 'deleted', role.id, ['role_definition'])]);
    } catch { return json({ error: 'Role could not be deleted. Try again.' }, 503); }
    return json({ ok: true });
  }

  return null;
}
